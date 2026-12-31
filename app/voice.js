import { resolveSttProvider, resolveIntentProvider } from '../lib/providers/index.js';
import { transcriptionPrompt } from '../lib/providers/prompts.js';
import { getKey, getModel } from '../lib/settings.js';
import { browserSttSupport, startBrowserRecognition } from '../lib/speech/recognize.js';
import { recorderSupport, startRecording, toWav } from '../lib/speech/recorder.js';

const MAX_HOLD_MS = 15000;
const MAX_TAP_MS = 12000;
const CLOUD_TIMEOUT_MS = 30000;
const MIN_RECORD_MS = 220;

function safeCall(fn, ...args) {
  if (typeof fn !== 'function') return;
  try {
    fn(...args);
  } catch {
    /* callbacks must never break the controller */
  }
}

export function createVoiceController({
  getSettings = () => ({}),
  getLang = () => 'hi',
  getNames = () => [],
  onTranscript,
  onError,
  onState,
  onLevel,
  onInterim,
  onReady
} = {}) {
  let phase = 'idle';
  let session = 0;
  let modeName = 'hold';
  let currentProvider = null;
  let currentInfo = null;
  let currentKey = '';
  let browserHandle = null;
  let recorderHandle = null;
  let providerAbort = null;
  let maxTimer = null;
  let captureEnded = false;
  let pendingEnd = false;
  let heardSound = false;

  function settingsNow() {
    try {
      return getSettings() || {};
    } catch {
      return {};
    }
  }

  function buildInfo(settings = settingsNow()) {
    const stt = resolveSttProvider(settings);
    const intent = resolveIntentProvider(settings);
    const provider = stt.provider;
    return {
      provider: provider.id,
      engine: provider.id,
      engineLabel: provider.label,
      sttLabel: provider.sttLabel || provider.label,
      label: provider.sttLabel || provider.label,
      fallbackFrom: stt.fallbackFrom ? stt.fallbackFrom.id : null,
      fallbackLabel: stt.fallbackFrom ? stt.fallbackFrom.label : null,
      intentProvider: intent ? intent.id : null,
      intentLabel: intent ? (intent.intentLabel || intent.label) : null
    };
  }

  function clearMaxTimer() {
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
  }

  function resetRefs() {
    clearMaxTimer();
    browserHandle = null;
    recorderHandle = null;
    providerAbort = null;
    currentProvider = null;
    currentInfo = null;
    currentKey = '';
    captureEnded = false;
    pendingEnd = false;
    heardSound = false;
  }

  function emitIdle() {
    safeCall(onState, 'idle', buildInfo(settingsNow()));
  }

  function fail(token, error) {
    if (token !== session) return;
    session += 1;
    resetRefs();
    phase = 'idle';
    const safeError = error && typeof error === 'object'
      ? { code: error.code || 'unknown', detail: error.detail || error.message || '' }
      : { code: 'unknown', detail: String(error || '') };
    safeCall(onError, safeError);
    emitIdle();
  }

  function finishWithTranscript(token, provider, text, sourceInfo) {
    if (token !== session) return;
    session += 1;
    resetRefs();
    phase = 'idle';
    emitIdle();
    safeCall(onTranscript, text, {
      engine: provider.id,
      provider: provider.id,
      label: provider.sttLabel || provider.label,
      mode: sourceInfo?.mode || modeName
    });
  }

  function finishBrowser(token, finalText) {
    if (token !== session || phase !== 'listening') return;
    const provider = currentProvider;
    const localInfo = currentInfo;
    browserHandle = null;
    const text = String(finalText ?? '').trim();
    if (!text) {
      fail(token, { code: 'no-speech' });
      return;
    }
    finishWithTranscript(token, provider, text, localInfo);
  }

  function startBrowserSession(token, settings) {
    const lang = getLang();
    let recordedFinal = '';
    browserHandle = startBrowserRecognition({
      lang,
      onInterim: (text) => {
        if (token !== session) return;
        safeCall(onInterim, text);
      },
      onFinal: (text) => {
        if (token !== session) return;
        recordedFinal = text;
      },
      onError: (error) => {
        if (token !== session) return;
        if (error?.code === 'aborted') {
          if (phase !== 'idle' && token === session) {
            session += 1;
            resetRefs();
            phase = 'idle';
            emitIdle();
          }
          return;
        }
        fail(token, error);
      },
      onEnd: () => {
        if (token !== session) return;
        finishBrowser(token, recordedFinal);
      }
    });
    if (token !== session) return;
    if (phase === 'listening') {
      safeCall(onReady, { ...currentInfo, lang, settings });
      if (pendingEnd) {
        pendingEnd = false;
        end();
      }
    }
  }

  async function startCloudSession(token, settings, provider, key) {
    const recorder = startRecording({
      silenceMs: 1800,
      onLevel: (level) => {
        if (token !== session) return;
        if (level > 0.05) heardSound = true;
        safeCall(onLevel, level);
      },
      onSilence: () => {
        if (token !== session) return;
        if (modeName === 'tap' && heardSound && phase === 'listening' && !captureEnded) {
          end();
        }
      }
    });
    recorderHandle = recorder;
    try {
      await recorder.ready;
    } catch (error) {
      if (token !== session) return;
      throw error;
    }
    if (token !== session || captureEnded) return;
    safeCall(onReady, { ...currentInfo, settings });
    if (pendingEnd) {
      pendingEnd = false;
      end();
    }
  }

  async function finalizeCloud(token, rec, provider, info, key) {
    if (token !== session) return;
    phase = 'processing';
    clearMaxTimer();
    safeCall(onState, 'processing', info);
    try {
      const blob = await rec.stop();
      if (token !== session) return;
      const tiny = rec.durationMs < MIN_RECORD_MS || !blob || blob.size === 0;
      if (tiny) {
        fail(token, { code: 'too-short', detail: 'recording too short' });
        return;
      }
      let audio = blob;
      if (provider.audioFormat === 'wav') {
        try {
          audio = await toWav(blob, 16000);
        } catch (error) {
          if (token !== session) return;
          throw error;
        }
      }
      if (token !== session) return;
      const settings = settingsNow();
      const model = getModel(settings, provider, 'stt');
      const names = (() => {
        try {
          return getNames() || [];
        } catch {
          return [];
        }
      })();
      const prompt = transcriptionPrompt(names);
      providerAbort = new AbortController();
      const text = await provider.transcribe(audio, {
        key,
        model,
        prompt,
        language: getLang(),
        signal: providerAbort.signal,
        timeoutMs: CLOUD_TIMEOUT_MS,
        base: settings.opencodeBase,
        settings
      });
      if (token !== session) return;
      const trimmed = String(text ?? '').trim();
      if (!trimmed) {
        fail(token, { code: 'no-speech' });
        return;
      }
      finishWithTranscript(token, provider, trimmed, info);
    } catch (error) {
      if (token !== session) return;
      if (error?.code === 'aborted' || providerAbort?.signal?.aborted) {
        if (token === session) {
          session += 1;
          resetRefs();
          phase = 'idle';
          emitIdle();
        }
        return;
      }
      fail(token, error);
    }
  }

  async function begin(mode = 'hold') {
    if (phase !== 'idle') return false;
    const settings = settingsNow();
    const resolved = resolveSttProvider(settings);
    const provider = resolved.provider;
    const modeValue = mode === 'tap' ? 'tap' : 'hold';

    if (provider.id === 'browser') {
      const support = browserSttSupport();
      if (!support.available) {
        safeCall(onError, { code: 'unsupported', detail: support.reason || 'unsupported' });
        return false;
      }
    } else if (provider.id !== 'browser' && typeof provider.transcribe === 'function') {
      if (!recorderSupport()) {
        safeCall(onError, { code: 'unsupported', detail: 'recorder' });
        return false;
      }
    }

    const token = ++session;
    const info = { ...buildInfo(settings), mode: modeValue };
    phase = 'listening';
    modeName = modeValue;
    currentProvider = provider;
    currentInfo = info;
    currentKey = resolved.key || getKey(settings, provider.id);
    captureEnded = false;
    pendingEnd = false;
    heardSound = false;

    safeCall(onState, 'listening', info);
    const maxMs = modeValue === 'tap' ? MAX_TAP_MS : MAX_HOLD_MS;
    maxTimer = setTimeout(() => {
      if (token === session && phase === 'listening') end();
    }, maxMs);

    try {
      if (provider.id === 'browser') {
        startBrowserSession(token, settings);
      } else {
        await startCloudSession(token, settings, provider, currentKey);
      }
    } catch (error) {
      if (token !== session) return false;
      fail(token, error);
      return false;
    }
    return token === session;
  }

  function end() {
    if (phase !== 'listening') return;
    const token = session;
    captureEnded = true;
    clearMaxTimer();
    const provider = currentProvider;
    const info = currentInfo;

    if (!provider) {
      fail(token, { code: 'unknown' });
      return;
    }

    if (provider.id === 'browser') {
      if (!browserHandle) {
        pendingEnd = true;
        return;
      }
      const handle = browserHandle;
      try {
        handle.stop();
      } catch {
        finishBrowser(token, '');
      }
      return;
    }

    if (!recorderHandle) {
      pendingEnd = true;
      return;
    }
    const rec = recorderHandle;
    recorderHandle = null;
    finalizeCloud(token, rec, provider, info, currentKey);
  }

  function cancel() {
    if (phase === 'idle') return;
    session += 1;
    const browser = browserHandle;
    const rec = recorderHandle;
    const abort = providerAbort;
    resetRefs();
    phase = 'idle';
    if (browser) {
      try {
        browser.abort();
      } catch {
        /* ignore */
      }
    }
    if (abort) {
      try {
        abort.abort();
      } catch {
        /* ignore */
      }
    }
    if (rec) {
      try {
        rec.cancel();
      } catch {
        /* ignore */
      }
    }
    emitIdle();
  }

  function isAvailable() {
    const resolved = resolveSttProvider(settingsNow());
    if (resolved.provider.id === 'browser') return browserSttSupport().available;
    return recorderSupport();
  }

  function engineInfo() {
    return buildInfo(settingsNow());
  }

  return {
    begin,
    end,
    cancel,
    engineInfo,
    isRecording() {
      return phase === 'listening';
    },
    isAvailable
  };
}
