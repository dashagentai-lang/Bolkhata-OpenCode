import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTINGS_KEY,
  LEGACY_AUTOMATION_KEY,
  defaultSettings,
  loadSettings,
  saveSettings,
  getKey,
  getModel,
  maskKey
} from '../../lib/settings.js';

function installStorage() {
  const map = new Map();
  const store = {
    getItem(key) {
      return map.has(String(key)) ? map.get(String(key)) : null;
    },
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    removeItem(key) {
      map.delete(String(key));
    },
    clear() {
      map.clear();
    }
  };
  globalThis.localStorage = store;
  return store;
}

let previousStorage;

beforeEach(() => {
  previousStorage = globalThis.localStorage;
  installStorage();
});

afterEach(() => {
  if (previousStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousStorage;
});

test('defaultSettings returns the documented shape with fresh nested objects', () => {
  const a = defaultSettings();
  assert.deepEqual(a, {
    version: 1,
    stt: 'browser',
    intent: 'off',
    automation: 'manual',
    reportPhone: '',
    opencodeBase: '',
    keys: {},
    models: {}
  });
  a.keys.groq = 'x';
  a.models.groq = { stt: 'm' };
  const b = defaultSettings();
  assert.deepEqual(b.keys, {});
  assert.deepEqual(b.models, {});
});

test('loadSettings tolerates missing and corrupt stored data', () => {
  assert.deepEqual(loadSettings(), defaultSettings());
  localStorage.setItem(SETTINGS_KEY, '{not json');
  assert.deepEqual(loadSettings(), defaultSettings());
  localStorage.setItem(SETTINGS_KEY, JSON.stringify([1, 2, 3]));
  assert.deepEqual(loadSettings(), defaultSettings());
});

test('loadSettings migrates legacy automation key when settings are absent', () => {
  localStorage.setItem(LEGACY_AUTOMATION_KEY, 'auto');
  const settings = loadSettings();
  assert.equal(settings.automation, 'auto');
  assert.equal(settings.stt, 'browser');
  assert.equal(settings.intent, 'off');
});

test('stored settings win over legacy automation but invalid fields fall back safely', () => {
  localStorage.setItem(LEGACY_AUTOMATION_KEY, 'auto');
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({
    version: 1,
    stt: 'weird',
    intent: 'nope',
    automation: 'semi',
    reportPhone: 12345,
    opencodeBase: '  http://127.0.0.1:9000/v1  ',
    keys: { groq: '  token  ', empty: '   ', bad: 42 },
    models: { groq: { stt: ' custom-stt ', intent: 7 }, bad: 'x' }
  }));
  const settings = loadSettings();
  assert.equal(settings.stt, 'browser');
  assert.equal(settings.intent, 'off');
  assert.equal(settings.automation, 'semi');
  assert.equal(settings.reportPhone, '');
  assert.equal(settings.opencodeBase, 'http://127.0.0.1:9000/v1');
  assert.deepEqual(settings.keys, { groq: 'token' });
  assert.deepEqual(settings.models, { groq: { stt: 'custom-stt' } });
});

test('saveSettings normalizes, persists and round-trips', () => {
  const saved = saveSettings({
    stt: 'opencode',
    intent: 'gemini',
    automation: 'auto',
    reportPhone: '+91 98765 43210',
    opencodeBase: 'http://localhost:8787/v1',
    keys: { opencode: 'proxy-token' },
    models: { opencode: { stt: 'custom-audio', intent: 'custom-text' } }
  });
  assert.equal(saved.version, 1);
  assert.equal(saved.stt, 'opencode');
  assert.equal(saved.intent, 'gemini');
  const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY));
  assert.deepEqual(raw, saved);
  assert.deepEqual(loadSettings(), saved);
});

test('getKey and getModel read stored overrides and provider defaults', () => {
  const settings = {
    keys: { groq: 'saved-key' },
    models: { groq: { stt: 'my-stt' } }
  };
  assert.equal(getKey(settings, 'groq'), 'saved-key');
  assert.equal(getKey(settings, 'openai'), '');
  assert.equal(getKey(null, 'groq'), '');
  const provider = { id: 'groq', models: { stt: 'whisper-large-v3', intent: 'openai/gpt-oss-120b' } };
  assert.equal(getModel(settings, provider, 'stt'), 'my-stt');
  assert.equal(getModel(settings, provider, 'intent'), 'openai/gpt-oss-120b');
  assert.equal(getModel(settings, 'groq', 'intent'), '');
  assert.equal(getModel(settings, { id: 'gemini', models: { stt: 'gemini-x' } }, 'stt'), 'gemini-x');
});

test('maskKey hides most of the key while keeping provider hint and last four characters', () => {
  const groqKey = ['gsk', 'abcdefgh3456'].join('_');
  const openaiKey = ['sk', 'abcdefgh1234'].join('-');
  const geminiKey = ['AIza', 'SyABCDEFGH3456'].join('');
  assert.equal(maskKey(groqKey), 'gsk_…3456');
  assert.equal(maskKey(openaiKey), 'sk-…1234');
  assert.equal(maskKey(geminiKey), 'AIza…3456');
  assert.equal(maskKey('abcdefgh9999'), 'abc…9999');
  assert.equal(maskKey('short'), '…hort');
  assert.equal(maskKey('abc'), '…');
  assert.equal(maskKey(''), '');
  assert.equal(maskKey(null), '');
});
