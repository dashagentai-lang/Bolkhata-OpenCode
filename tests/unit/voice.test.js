import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav, resampleLinear, recorderSupport } from '../../lib/speech/recorder.js';
import { browserSttSupport, startBrowserRecognition } from '../../lib/speech/recognize.js';
import { speak, cancelSpeech, initVoices } from '../../lib/speech/speak.js';
import { createVoiceController } from '../../app/voice.js';
import { defaultSettings } from '../../lib/settings.js';

const GROQ_KEY = ['gsk', 'test-key-3456'].join('_');

test('encodeWav writes a 16-bit mono PCM WAV header and samples', async () => {
  const wav = encodeWav(new Float32Array([0, 0.5, -0.5, 1, -1]), 16000);
  assert.equal(wav.type, 'audio/wav');
  const buffer = await wav.arrayBuffer();
  const view = new DataView(buffer);
  const ascii = (start, length) => {
    let out = '';
    for (let i = 0; i < length; i += 1) out += String.fromCharCode(view.getUint8(start + i));
    return out;
  };
  assert.equal(ascii(0, 4), 'RIFF');
  assert.equal(ascii(8, 4), 'WAVE');
  assert.equal(ascii(12, 4), 'fmt ');
  assert.equal(ascii(36, 4), 'data');
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint32(28, true), 32000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 10);
  assert.equal(buffer.byteLength, 54);
  assert.equal(view.getInt16(44, true), 0);
  assert.ok(view.getInt16(46, true) > 16000);
  assert.ok(view.getInt16(48, true) < -16000);
  assert.equal(view.getInt16(50, true), 32767);
  assert.equal(view.getInt16(52, true), -32768);
});

test('resampleLinear converts length and interpolates linearly', () => {
  const input = new Float32Array([0, 1, 0, -1]);
  const same = resampleLinear(input, 16000, 16000);
  assert.deepEqual([...same], [0, 1, 0, -1]);
  assert.notEqual(same, input);

  const up = resampleLinear(input, 8000, 16000);
  assert.equal(up.length, 8);
  assert.equal(up[0], 0);
  assert.ok(Math.abs(up[1] - 0.5) < 1e-6);
  assert.ok(Math.abs(up[2] - 1) < 1e-6);

  const down = resampleLinear(new Float32Array([0, 1, 2, 3]), 16000, 8000);
  assert.equal(down.length, 2);
  assert.equal(down[0], 0);
  assert.equal(down[1], 2);
});

test('recorderSupport is false in Node and browser speech helpers degrade safely', async () => {
  assert.equal(recorderSupport(), false);
  assert.deepEqual(browserSttSupport(), { available: false, reason: 'unsupported' });
  assert.deepEqual(initVoices(), []);
  cancelSpeech();
  assert.equal(await speak('hello'), false);

  let error = null;
  let ended = false;
  const handle = startBrowserRecognition({
    onError: (err) => { error = err; },
    onEnd: () => { ended = true; }
  });
  assert.equal(error.code, 'unsupported');
  assert.equal(ended, true);
  handle.stop();
  handle.abort();
});

test('voice controller reports resolved engines and fallback information', () => {
  let settings = { ...defaultSettings(), stt: 'groq' };
  const controller = createVoiceController({ getSettings: () => settings });
  let info = controller.engineInfo();
  assert.equal(info.provider, 'browser');
  assert.equal(info.fallbackFrom, 'groq');
  assert.equal(info.intentProvider, null);

  settings = {
    ...defaultSettings(),
    stt: 'groq',
    intent: 'gemini',
    keys: { groq: GROQ_KEY, gemini: ['AIza', 'test-key-1234'].join('') }
  };
  info = controller.engineInfo();
  assert.equal(info.provider, 'groq');
  assert.equal(info.fallbackFrom, null);
  assert.equal(info.sttLabel, 'Groq (Whisper Large v3)');
  assert.equal(info.intentProvider, 'gemini');
  assert.equal(info.intentLabel, 'Google Gemini (3.5 Flash Lite)');
});

test('voice controller refuses begin when browser speech is unsupported in Node', async () => {
  const errors = [];
  const states = [];
  const controller = createVoiceController({
    getSettings: () => defaultSettings(),
    onError: (error) => errors.push(error),
    onState: (state) => states.push(state)
  });
  assert.equal(controller.isAvailable(), false);
  assert.equal(controller.isRecording(), false);
  const started = await controller.begin('hold');
  assert.equal(started, false);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].code, 'unsupported');
  assert.equal(controller.isRecording(), false);
  controller.cancel();
  controller.end();
  assert.deepEqual(states, []);
});
