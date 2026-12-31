import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNT_KEY,
  PBKDF2_ITERATIONS,
  hasAccount,
  getAccount,
  createAccount,
  verifyPassword,
  verifyLogin,
  changePassword,
  removeAccount,
  setVoiceGuard,
  voiceGuardEnabled,
  voiceNeedsPassword,
  resetAuthForTests
} from '../../lib/auth.js';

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
  return { store, map };
}

let previousStorage;
let active;

beforeEach(() => {
  previousStorage = globalThis.localStorage;
  active = installStorage();
});

afterEach(() => {
  if (previousStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = previousStorage;
  active = null;
});

test('createAccount validates username and password and stores a PBKDF2 hash', async () => {
  assert.deepEqual(await createAccount('', 'secret1'), { ok: false, error: 'username_required' });
  assert.deepEqual(await createAccount('a', 'secret1'), { ok: false, error: 'username_required' });
  assert.deepEqual(await createAccount('shop', '123'), { ok: false, error: 'password_short' });
  assert.equal(hasAccount(), false);

  const created = await createAccount('shop', 'secret1');
  assert.equal(created.ok, true);
  assert.deepEqual(created.account, { username: 'shop', voiceGuard: true, createdAt: created.account.createdAt });
  assert.equal(hasAccount(), true);
  assert.deepEqual(getAccount(), created.account);

  const raw = active.map.get(ACCOUNT_KEY);
  const stored = JSON.parse(raw);
  assert.equal(stored.username, 'shop');
  assert.equal(stored.iterations, PBKDF2_ITERATIONS);
  assert.equal(stored.iterations, 120000);
  assert.match(stored.salt, /^[0-9a-f]{32}$/);
  assert.match(stored.hash, /^[0-9a-f]{64}$/);
  assert.equal(stored.voiceGuard, true);
  assert.ok(stored.createdAt > 0);
  assert.equal(raw.includes('secret1'), false);
  assert.equal(stored.password, undefined);
  assert.equal(getAccount().hash, undefined);
  assert.equal(getAccount().salt, undefined);
});

test('duplicate account is rejected', async () => {
  assert.equal((await createAccount('shop', 'secret1')).ok, true);
  assert.deepEqual(await createAccount('shop2', 'secret2'), { ok: false, error: 'already_exists' });
});

test('verifyPassword and verifyLogin check credentials', async () => {
  await createAccount('shop', 'secret1');
  assert.deepEqual(await verifyPassword('secret1'), { ok: true });
  assert.equal((await verifyPassword('wrong1')).ok, false);
  assert.equal((await verifyPassword('wrong1')).error, 'wrong_password');

  const login = await verifyLogin('shop', 'secret1');
  assert.equal(login.ok, true);
  assert.equal(login.account.username, 'shop');
  assert.equal((await verifyLogin('shop', 'wrong1')).ok, false);
  assert.equal((await verifyLogin('other', 'secret1')).ok, false);
  assert.equal((await verifyLogin('SHOP', 'secret1')).ok, true);
  assert.equal((await verifyLogin('shop', 'secret2')).error, 'invalid_credentials');
});

test('secure context requirement is reported when subtle crypto is unavailable', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', {
      value: { getRandomValues: () => new Uint8Array(16) },
      configurable: true
    });
    assert.deepEqual(await createAccount('shop', 'secret1'), { ok: false, error: 'secure_context_required' });
    assert.equal(hasAccount(), false);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else delete globalThis.crypto;
  }
});

test('changePassword requires the current password and replaces verifier', async () => {
  await createAccount('shop', 'secret1');
  const before = JSON.parse(active.map.get(ACCOUNT_KEY));
  assert.deepEqual(await changePassword('secret1', '123'), { ok: false, error: 'password_short' });
  assert.equal((await changePassword('wrong1', 'secret2')).error, 'wrong_password');
  assert.equal((await verifyPassword('secret1')).ok, true);

  const changed = await changePassword('secret1', 'secret2');
  assert.equal(changed.ok, true);
  assert.equal((await verifyPassword('secret1')).ok, false);
  assert.equal((await verifyPassword('secret2')).ok, true);
  assert.equal((await verifyLogin('shop', 'secret2')).ok, true);
  const after = JSON.parse(active.map.get(ACCOUNT_KEY));
  assert.notEqual(after.salt, before.salt);
  assert.notEqual(after.hash, before.hash);
  assert.equal(active.map.get(ACCOUNT_KEY).includes('secret2'), false);
});

test('removeAccount requires password and clears stored account', async () => {
  await createAccount('shop', 'secret1');
  assert.equal((await removeAccount('wrong1')).error, 'wrong_password');
  assert.equal(hasAccount(), true);
  assert.deepEqual(await removeAccount('secret1'), { ok: true });
  assert.equal(hasAccount(), false);
  assert.equal(getAccount(), null);
  assert.equal(active.store.getItem(ACCOUNT_KEY), null);
  assert.deepEqual(await verifyPassword('secret1'), { ok: false, error: 'no_account' });
});

test('voice guard defaults on and toggles', async () => {
  assert.equal(voiceGuardEnabled(), false);
  assert.deepEqual(setVoiceGuard(false), { ok: false, error: 'no_account' });
  await createAccount('shop', 'secret1');
  assert.equal(voiceGuardEnabled(), true);
  assert.equal(getAccount().voiceGuard, true);

  const off = setVoiceGuard(false);
  assert.deepEqual(off, { ok: true, voiceGuard: false });
  assert.equal(voiceGuardEnabled(), false);
  assert.equal(getAccount().voiceGuard, false);

  setVoiceGuard(true);
  assert.equal(voiceGuardEnabled(), true);
});

test('voiceNeedsPassword only gates voice credit/payment mutations', () => {
  const auth = { hasAccount: true, voiceGuard: true };
  assert.equal(voiceNeedsPassword({ command: { intent: 'add_credit' } }, auth), true);
  assert.equal(voiceNeedsPassword({ command: { intent: 'add_payment' } }, auth), true);
  assert.equal(voiceNeedsPassword({ command: { intent: 'report' } }, auth), false);
  assert.equal(voiceNeedsPassword({ command: { intent: 'lookup' } }, auth), false);
  assert.equal(voiceNeedsPassword({ command: { intent: 'dues' } }, auth), false);
  assert.equal(voiceNeedsPassword({ command: { intent: 'undo' } }, auth), false);
  assert.equal(voiceNeedsPassword({ command: { intent: 'help' } }, auth), false);
  assert.equal(voiceNeedsPassword({ command: { intent: 'add_credit' } }, { hasAccount: true, voiceGuard: false }), false);
  assert.equal(voiceNeedsPassword({ command: { intent: 'add_credit' } }, { hasAccount: false, voiceGuard: true }), false);
});

test('resetAuthForTests clears the stored account', async () => {
  await createAccount('shop', 'secret1');
  assert.equal(resetAuthForTests(), true);
  assert.equal(hasAccount(), false);
});
