export const ACCOUNT_KEY = 'bol-khata-oc:account';
export const PBKDF2_ITERATIONS = 120000;

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function secureCrypto() {
  const cryptoObj = globalThis.crypto;
  if (
    !cryptoObj
    || !cryptoObj.subtle
    || typeof cryptoObj.subtle.importKey !== 'function'
    || typeof cryptoObj.subtle.deriveBits !== 'function'
    || typeof cryptoObj.getRandomValues !== 'function'
  ) {
    return null;
  }
  return cryptoObj;
}

function bytesToHex(bytes) {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

function hexToBytes(hex) {
  const clean = String(hex ?? '');
  if (!/^[0-9a-f]+$/i.test(clean) || clean.length % 2 !== 0) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

async function deriveHash(password, saltHex, iterations) {
  const cryptoObj = secureCrypto();
  if (!cryptoObj) return null;
  const salt = hexToBytes(saltHex);
  if (!salt) return null;
  try {
    const encoder = new TextEncoder();
    const material = await cryptoObj.subtle.importKey(
      'raw',
      encoder.encode(String(password ?? '')),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const bits = await cryptoObj.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt,
        iterations: Number(iterations) || PBKDF2_ITERATIONS,
        hash: 'SHA-256'
      },
      material,
      256
    );
    return bytesToHex(new Uint8Array(bits));
  } catch {
    return null;
  }
}

function readStored() {
  const store = storage();
  if (!store) return null;
  let raw;
  try {
    raw = store.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (typeof parsed.username !== 'string' || !parsed.username.trim()) return null;
    if (typeof parsed.salt !== 'string' || !parsed.salt) return null;
    if (typeof parsed.hash !== 'string' || !parsed.hash) return null;
    return parsed;
  } catch {
    return null;
  }
}

function publicAccount(account) {
  if (!account) return null;
  return {
    username: account.username,
    voiceGuard: account.voiceGuard !== false,
    createdAt: Number(account.createdAt) || 0
  };
}

export function hasAccount() {
  return Boolean(readStored());
}

export function getAccount() {
  return publicAccount(readStored());
}

function writeAccount(account) {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(ACCOUNT_KEY, JSON.stringify(account));
    return true;
  } catch {
    return false;
  }
}

export async function createAccount(username, password) {
  const cleanName = String(username ?? '').trim();
  if (cleanName.length < 2) return { ok: false, error: 'username_required' };
  const pass = String(password ?? '');
  if (pass.length < 6) return { ok: false, error: 'password_short' };
  if (readStored()) return { ok: false, error: 'already_exists' };
  const cryptoObj = secureCrypto();
  if (!cryptoObj) return { ok: false, error: 'secure_context_required' };
  if (!storage()) return { ok: false, error: 'storage' };

  const saltBytes = new Uint8Array(16);
  try {
    cryptoObj.getRandomValues(saltBytes);
  } catch {
    return { ok: false, error: 'secure_context_required' };
  }
  const salt = bytesToHex(saltBytes);
  const hash = await deriveHash(pass, salt, PBKDF2_ITERATIONS);
  if (!hash) return { ok: false, error: 'secure_context_required' };

  const account = {
    username: cleanName,
    salt,
    hash,
    iterations: PBKDF2_ITERATIONS,
    voiceGuard: true,
    createdAt: Date.now()
  };
  if (!writeAccount(account)) return { ok: false, error: 'storage' };
  return { ok: true, account: publicAccount(account) };
}

export async function verifyPassword(password) {
  const account = readStored();
  if (!account) return { ok: false, error: 'no_account' };
  if (!secureCrypto()) return { ok: false, error: 'secure_context_required' };
  const hash = await deriveHash(password, account.salt, account.iterations);
  if (!hash) return { ok: false, error: 'secure_context_required' };
  if (!constantTimeEqual(hash, account.hash)) {
    return { ok: false, error: 'wrong_password' };
  }
  return { ok: true };
}

export async function verifyLogin(username, password) {
  const account = readStored();
  if (!account) return { ok: false, error: 'no_account' };
  const cleanName = String(username ?? '').trim().toLowerCase();
  if (!cleanName || cleanName !== account.username.toLowerCase()) {
    return { ok: false, error: 'invalid_credentials' };
  }
  const result = await verifyPassword(password);
  if (!result.ok) {
    if (result.error === 'wrong_password') return { ok: false, error: 'invalid_credentials' };
    return result;
  }
  return { ok: true, account: publicAccount(account) };
}

export async function changePassword(currentPassword, newPassword) {
  const account = readStored();
  if (!account) return { ok: false, error: 'no_account' };
  const next = String(newPassword ?? '');
  if (next.length < 6) return { ok: false, error: 'password_short' };
  const verified = await verifyPassword(currentPassword);
  if (!verified.ok) {
    if (verified.error === 'wrong_password') return { ok: false, error: 'wrong_password' };
    return verified;
  }
  const cryptoObj = secureCrypto();
  if (!cryptoObj) return { ok: false, error: 'secure_context_required' };
  const saltBytes = new Uint8Array(16);
  try {
    cryptoObj.getRandomValues(saltBytes);
  } catch {
    return { ok: false, error: 'secure_context_required' };
  }
  const salt = bytesToHex(saltBytes);
  const hash = await deriveHash(next, salt, PBKDF2_ITERATIONS);
  if (!hash) return { ok: false, error: 'secure_context_required' };
  const updated = {
    ...account,
    salt,
    hash,
    iterations: PBKDF2_ITERATIONS
  };
  if (!writeAccount(updated)) return { ok: false, error: 'storage' };
  return { ok: true, account: publicAccount(updated) };
}

export async function removeAccount(password) {
  const account = readStored();
  if (!account) return { ok: false, error: 'no_account' };
  const verified = await verifyPassword(password);
  if (!verified.ok) {
    if (verified.error === 'wrong_password') return { ok: false, error: 'wrong_password' };
    return verified;
  }
  const store = storage();
  if (!store) return { ok: false, error: 'storage' };
  try {
    store.removeItem(ACCOUNT_KEY);
  } catch {
    return { ok: false, error: 'storage' };
  }
  return { ok: true };
}

export function setVoiceGuard(enabled) {
  const account = readStored();
  if (!account) return { ok: false, error: 'no_account' };
  const updated = { ...account, voiceGuard: Boolean(enabled) };
  if (!writeAccount(updated)) return { ok: false, error: 'storage' };
  return { ok: true, voiceGuard: updated.voiceGuard };
}

export function voiceGuardEnabled() {
  const account = readStored();
  if (!account) return false;
  return account.voiceGuard !== false;
}

export function voiceNeedsPassword(result, authState = {}) {
  if (!authState || !authState.hasAccount || !authState.voiceGuard) return false;
  const intent = result?.command?.intent ?? result?.intent;
  return intent === 'add_credit' || intent === 'add_payment';
}

export function resetAuthForTests() {
  const store = storage();
  if (!store) return false;
  try {
    store.removeItem(ACCOUNT_KEY);
    return true;
  } catch {
    return false;
  }
}
