const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus'
];

function mediaRecorderCtor() {
  if (typeof window !== 'undefined' && window.MediaRecorder) return window.MediaRecorder;
  if (typeof globalThis !== 'undefined' && globalThis.MediaRecorder) return globalThis.MediaRecorder;
  return null;
}

function audioContextCtor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function makeError(code, message) {
  const error = new Error(message || code);
  error.code = code;
  return error;
}

export function recorderSupport() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return false;
  }
  return Boolean(mediaRecorderCtor());
}

function pickMime(Ctor) {
  if (!Ctor) return '';
  try {
    if (typeof Ctor.isTypeSupported !== 'function') return '';
    for (const candidate of MIME_CANDIDATES) {
      if (Ctor.isTypeSupported(candidate)) return candidate;
    }
  } catch {
    /* fall through */
  }
  return '';
}

function mapGetUserMediaError(error) {
  const name = error?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return makeError('not-allowed', 'Microphone permission denied');
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return makeError('audio-capture', 'No microphone available');
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return makeError('audio-capture', 'Microphone is busy');
  }
  if (name === 'AbortError') return makeError('aborted', 'Microphone request aborted');
  return makeError('audio-capture', error?.message || 'Could not start microphone');
}

export function startRecording({ onLevel, onSilence, silenceMs = 1600 } = {}) {
  const startedAt = Date.now();
  const Ctor = mediaRecorderCtor();
  let recorder = null;
  let stream = null;
  let mimeType = '';
  const chunks = [];
  let cancelled = false;
  let cleaned = false;
  let stopPromise = null;
  let stopResolve = null;
  let stopReject = null;
  let audioCtx = null;
  let sourceNode = null;
  let analyser = null;
  let levelTimer = null;
  let belowSince = 0;
  let silenceNotified = false;

  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  ready.catch(() => {});

  function cleanupMeter() {
    if (levelTimer) {
      clearInterval(levelTimer);
      levelTimer = null;
    }
    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch {
        /* ignore */
      }
      sourceNode = null;
    }
    analyser = null;
    if (audioCtx) {
      try {
        const closing = audioCtx.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      } catch {
        /* ignore */
      }
      audioCtx = null;
    }
  }

  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    cleanupMeter();
    if (stream) {
      try {
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        /* ignore */
      }
      stream = null;
    }
    if (recorder) {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
        recorder.onstart = null;
      } catch {
        /* ignore */
      }
    }
  }

  function startMeter(input) {
    if (!onLevel && !onSilence) return;
    const AC = audioContextCtor();
    if (!AC) return;
    try {
      audioCtx = new AC();
      sourceNode = audioCtx.createMediaStreamSource(input);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      sourceNode.connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      levelTimer = setInterval(() => {
        if (!analyser) return;
        try {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (let i = 0; i < samples.length; i += 1) {
            const value = (samples[i] - 128) / 128;
            sum += value * value;
          }
          const rms = Math.sqrt(sum / samples.length);
          const level = Math.max(0, Math.min(1, rms * 4));
          if (typeof onLevel === 'function') onLevel(level);
          if (typeof onSilence === 'function') {
            const now = Date.now();
            if (level < 0.025) {
              if (!belowSince) belowSince = now;
              if (!silenceNotified && now - belowSince >= silenceMs) {
                silenceNotified = true;
                onSilence();
              }
            } else {
              belowSince = 0;
              silenceNotified = false;
            }
          }
        } catch {
          /* ignore analyser errors */
        }
      }, 100);
    } catch {
      cleanupMeter();
    }
  }

  async function init() {
    if (!recorderSupport()) {
      throw makeError('unsupported', 'Recording is not supported');
    }
    let media;
    try {
      media = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true
        },
        video: false
      });
    } catch (error) {
      throw mapGetUserMediaError(error);
    }
    if (cancelled) {
      try {
        media.getTracks().forEach((track) => track.stop());
      } catch {
        /* ignore */
      }
      throw makeError('aborted', 'Recording cancelled');
    }
    stream = media;
    startMeter(media);

    const RecCtor = mediaRecorderCtor();
    mimeType = pickMime(RecCtor);
    try {
      recorder = mimeType ? new RecCtor(stream, { mimeType }) : new RecCtor(stream);
    } catch {
      try {
        recorder = new RecCtor(stream);
        mimeType = '';
      } catch {
        cleanup();
        throw makeError('unsupported', 'Could not start recorder');
      }
    }

    recorder.ondataavailable = (event) => {
      if (event?.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = (event) => {
      const error = makeError('recording-failed', event?.error?.message || 'Recorder error');
      if (stopReject) {
        const reject = stopReject;
        stopReject = null;
        stopResolve = null;
        cleanup();
        reject(error);
      }
    };
    recorder.onstop = () => {
      const type = recorder?.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type });
      const resolve = stopResolve;
      stopResolve = null;
      stopReject = null;
      cleanup();
      if (resolve) resolve(blob);
    };
    try {
      recorder.start(250);
    } catch {
      cleanup();
      throw makeError('unsupported', 'Could not start recording');
    }
  }

  ready.then(() => resolveReady(), (error) => {
    cleanup();
    rejectReady(error);
  });
  init().then(
    () => {
      if (!cancelled) resolveReady();
    },
    (error) => rejectReady(error)
  );

  return {
    ready,
    get durationMs() {
      return Date.now() - startedAt;
    },
    get mimeType() {
      return mimeType;
    },
    stop() {
      if (stopPromise) return stopPromise;
      stopPromise = ready.then(() => new Promise((resolve, reject) => {
        if (cancelled) {
          cleanup();
          resolve(new Blob([], { type: mimeType || 'audio/webm' }));
          return;
        }
        if (!recorder || recorder.state === 'inactive') {
          const type = recorder?.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(chunks, { type });
          cleanup();
          resolve(blob);
          return;
        }
        stopResolve = resolve;
        stopReject = reject;
        try {
          recorder.stop();
        } catch (error) {
          stopResolve = null;
          stopReject = null;
          cleanup();
          reject(error);
        }
      })).catch((error) => {
        cleanup();
        throw error;
      });
      return stopPromise;
    },
    cancel() {
      cancelled = true;
      try {
        if (recorder && recorder.state !== 'inactive') {
          recorder.onstop = null;
          recorder.stop();
        }
      } catch {
        /* ignore */
      }
      cleanup();
    }
  };
}

function writeAscii(view, offset, text) {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function encodeWav(samples, sampleRate = 16000) {
  const input = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
  const rate = Math.max(1, Math.round(Number(sampleRate) || 16000));
  const dataLength = input.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < input.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, input[i]));
    const value = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    view.setInt16(offset, value, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function resampleLinear(samples, fromRate, toRate = 16000) {
  const input = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
  const from = Number(fromRate);
  const to = Number(toRate);
  if (!input.length) return new Float32Array(0);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to <= 0 || from === to) {
    return input.slice();
  }
  const ratio = from / to;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const srcPos = i * ratio;
    const i0 = Math.floor(srcPos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = srcPos - i0;
    const a = input[Math.min(i0, input.length - 1)];
    const b = input[i1];
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export async function toWav(blob, sampleRate = 16000) {
  if (!blob) throw makeError('bad_response', 'Missing audio blob');
  const AC = audioContextCtor();
  if (!AC) throw makeError('unsupported', 'Audio decoding is not supported');
  let ctx = null;
  try {
    ctx = new AC();
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channels = Math.max(1, decoded.numberOfChannels || 1);
    const length = decoded.length || 0;
    const mono = new Float32Array(length);
    for (let channel = 0; channel < channels; channel += 1) {
      const data = decoded.getChannelData(channel);
      for (let i = 0; i < length; i += 1) mono[i] += data[i] / channels;
    }
    const resampled = resampleLinear(mono, decoded.sampleRate || sampleRate, sampleRate);
    return encodeWav(resampled, sampleRate);
  } catch (error) {
    if (error && error.code) throw error;
    throw makeError('audio-decode', error?.message || 'Could not decode audio');
  } finally {
    if (ctx) {
      try {
        const closing = ctx.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      } catch {
        /* ignore */
      }
    }
  }
}
