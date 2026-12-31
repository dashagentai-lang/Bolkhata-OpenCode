import { SETTINGS_KEY, defaultSettings, saveSettings } from './settings.js';

export const OPENCODE_HEALTH_URL = 'http://127.0.0.1:8787/health';
export const OPENCODE_HEALTH_TIMEOUT_MS = 1200;

export function hasSavedSettings() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(SETTINGS_KEY);
    return typeof raw === 'string' && raw.trim().length > 0;
  } catch {
    return false;
  }
}

export async function detectOpencodeProxy({
  url = OPENCODE_HEALTH_URL,
  timeoutMs = OPENCODE_HEALTH_TIMEOUT_MS,
  fetchImpl
} = {}) {
  const fetchFn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return false;

  let timer = null;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        try {
          if (controller) controller.abort();
        } catch {
          /* abort unsupported */
        }
        reject(new Error('timeout'));
      }, timeoutMs);
    });
    const request = Promise.resolve(fetchFn(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller ? controller.signal : undefined
    }));
    const response = await Promise.race([request, timeout]);
    if (!response || !response.ok) return false;
    const data = await Promise.race([response.json(), timeout]);
    return Boolean(data && data.ok === true);
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function maybeAutoSetupOpencode({
  url = OPENCODE_HEALTH_URL,
  timeoutMs = OPENCODE_HEALTH_TIMEOUT_MS,
  fetchImpl,
  reload
} = {}) {
  if (hasSavedSettings()) return { applied: false, reason: 'saved' };
  const healthy = await detectOpencodeProxy({ url, timeoutMs, fetchImpl });
  if (!healthy) return { applied: false, reason: 'proxy' };

  saveSettings({
    ...defaultSettings(),
    stt: 'opencode',
    intent: 'opencode',
    keys: { opencode: 'proxy' }
  });
  if (!hasSavedSettings()) return { applied: false, reason: 'storage' };

  if (typeof reload === 'function') reload();
  else if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload();
  return { applied: true, reason: 'opencode' };
}
