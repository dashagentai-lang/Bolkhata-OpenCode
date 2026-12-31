import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS_KEY, loadSettings } from '../../lib/settings.js';
import {
  OPENCODE_HEALTH_URL,
  hasSavedSettings,
  detectOpencodeProxy,
  maybeAutoSetupOpencode
} from '../../lib/autosetup.js';

function installStorage() {
  const map = new Map();
  globalThis.localStorage = {
    getItem(key) { return map.has(String(key)) ? map.get(String(key)) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    clear() { map.clear(); }
  };
  return map;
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

test('hasSavedSettings detects absent and present settings', () => {
  assert.equal(hasSavedSettings(), false);
  localStorage.setItem(SETTINGS_KEY, '{}');
  assert.equal(hasSavedSettings(), true);
});

test('detectOpencodeProxy requires {ok:true} from the health endpoint', async () => {
  let seenUrl = '';
  const okFetch = async (url) => {
    seenUrl = url;
    return { ok: true, json: async () => ({ ok: true }) };
  };
  assert.equal(await detectOpencodeProxy({ fetchImpl: okFetch }), true);
  assert.equal(seenUrl, OPENCODE_HEALTH_URL);

  const notOk = async () => ({ ok: true, json: async () => ({ ok: false }) });
  assert.equal(await detectOpencodeProxy({ fetchImpl: notOk }), false);

  const badStatus = async () => ({ ok: false, json: async () => ({ ok: true }) });
  assert.equal(await detectOpencodeProxy({ fetchImpl: badStatus }), false);

  const throws = async () => { throw new Error('refused'); };
  assert.equal(await detectOpencodeProxy({ fetchImpl: throws }), false);
});

test('detectOpencodeProxy times out a hanging health request', async () => {
  const hanging = () => new Promise(() => {});
  assert.equal(await detectOpencodeProxy({ fetchImpl: hanging, timeoutMs: 15 }), false);
});

test('fresh profile with healthy proxy saves OpenCode defaults and reloads once', async () => {
  let reloads = 0;
  const result = await maybeAutoSetupOpencode({
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true }) }),
    reload: () => { reloads += 1; }
  });
  assert.deepEqual(result, { applied: true, reason: 'opencode' });
  assert.equal(reloads, 1);
  const saved = loadSettings();
  assert.equal(saved.stt, 'opencode');
  assert.equal(saved.intent, 'opencode');
  assert.deepEqual(saved.keys, { opencode: 'proxy' });
  assert.equal(saved.opencodeBase, '');
  assert.equal(saved.automation, 'manual');
  assert.equal(hasSavedSettings(), true);
});

test('fresh profile without proxy keeps free defaults and does not reload', async () => {
  let reloads = 0;
  const result = await maybeAutoSetupOpencode({
    fetchImpl: async () => { throw new Error('offline'); },
    reload: () => { reloads += 1; }
  });
  assert.deepEqual(result, { applied: false, reason: 'proxy' });
  assert.equal(reloads, 0);
  assert.equal(hasSavedSettings(), false);
  assert.equal(loadSettings().stt, 'browser');
});

test('saved settings are never overwritten by auto setup', async () => {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify({ stt: 'gemini', intent: 'gemini', keys: { gemini: 'x' } }));
  let called = false;
  let reloads = 0;
  const result = await maybeAutoSetupOpencode({
    fetchImpl: async () => { called = true; return { ok: true, json: async () => ({ ok: true }) }; },
    reload: () => { reloads += 1; }
  });
  assert.deepEqual(result, { applied: false, reason: 'saved' });
  assert.equal(called, false);
  assert.equal(reloads, 0);
  assert.equal(loadSettings().stt, 'gemini');
});

test('does not reload in a loop when settings cannot be persisted', async () => {
  localStorage.setItem = () => { throw new Error('quota'); };
  let reloads = 0;
  const result = await maybeAutoSetupOpencode({
    fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true }) }),
    reload: () => { reloads += 1; }
  });
  assert.deepEqual(result, { applied: false, reason: 'storage' });
  assert.equal(reloads, 0);
});
