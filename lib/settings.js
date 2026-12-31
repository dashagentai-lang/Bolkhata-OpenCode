export const SETTINGS_KEY = 'bol-khata-oc:settings';
export const LEGACY_AUTOMATION_KEY = 'bol-khata-oc:automation';
export const DEFAULT_OPENCODE_BASE = 'http://127.0.0.1:8787/v1';

const VALID_AUTOMATION = ['manual', 'semi', 'auto'];
const KNOWN_STT = ['browser', 'groq', 'gemini', 'openai', 'opencode'];
const KNOWN_INTENT = ['off', 'groq', 'gemini', 'openai', 'opencode'];

function storage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function sanitizeKeys(raw) {
  const keys = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return keys;
  for (const [providerId, value] of Object.entries(raw)) {
    const id = cleanString(providerId);
    const key = cleanString(value);
    if (id && key) keys[id] = key;
  }
  return keys;
}

function sanitizeModels(raw) {
  const models = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return models;
  for (const [providerId, value] of Object.entries(raw)) {
    const id = cleanString(providerId);
    if (!id || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    const entry = {};
    const stt = cleanString(value.stt);
    const intent = cleanString(value.intent);
    if (stt) entry.stt = stt;
    if (intent) entry.intent = intent;
    if (Object.keys(entry).length) models[id] = entry;
  }
  return models;
}

export function defaultSettings() {
  return {
    version: 1,
    stt: 'browser',
    intent: 'off',
    automation: 'manual',
    reportPhone: '',
    opencodeBase: '',
    keys: {},
    models: {}
  };
}

function sanitize(input, { legacyAutomation = '' } = {}) {
  const base = defaultSettings();
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};

  const sttRaw = cleanString(source.stt);
  base.stt = KNOWN_STT.includes(sttRaw) ? sttRaw : 'browser';

  const intentRaw = cleanString(source.intent);
  base.intent = KNOWN_INTENT.includes(intentRaw) ? intentRaw : 'off';

  const automationRaw = cleanString(source.automation);
  if (VALID_AUTOMATION.includes(automationRaw)) {
    base.automation = automationRaw;
  } else if (VALID_AUTOMATION.includes(legacyAutomation)) {
    base.automation = legacyAutomation;
  }

  base.reportPhone = cleanString(source.reportPhone);
  base.opencodeBase = cleanString(source.opencodeBase);
  base.keys = sanitizeKeys(source.keys);
  base.models = sanitizeModels(source.models);
  base.version = 1;
  return base;
}

export function loadSettings() {
  const store = storage();
  let parsed = null;
  let hasStored = false;
  if (store) {
    try {
      const raw = store.getItem(SETTINGS_KEY);
      if (raw) {
        parsed = JSON.parse(raw);
        hasStored = true;
      }
    } catch {
      parsed = null;
    }
  }

  let legacyAutomation = '';
  if (store) {
    try {
      legacyAutomation = store.getItem(LEGACY_AUTOMATION_KEY) || '';
    } catch {
      legacyAutomation = '';
    }
  }

  if (!hasStored || !parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return sanitize(null, { legacyAutomation });
  }
  return sanitize(parsed, { legacyAutomation });
}

export function saveSettings(settings) {
  const next = sanitize(settings);
  const store = storage();
  if (store) {
    try {
      store.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable — caller keeps the in-memory object */
    }
  }
  return next;
}

export function getKey(settings, providerId) {
  if (!settings || !providerId) return '';
  const keys = settings.keys;
  if (!keys || typeof keys !== 'object') return '';
  return cleanString(keys[providerId]);
}

export function getModel(settings, provider, capability) {
  const providerId = typeof provider === 'string' ? provider : provider?.id;
  if (!providerId || !capability) return '';
  const custom = settings?.models?.[providerId]?.[capability];
  if (typeof custom === 'string' && custom.trim()) return custom.trim();
  if (provider && typeof provider === 'object') {
    const fallback = provider.models?.[capability];
    if (typeof fallback === 'string' && fallback.trim()) return fallback.trim();
  }
  return '';
}

export function maskKey(key) {
  const raw = cleanString(key);
  if (!raw) return '';
  const last4 = raw.slice(-4);
  if (raw.startsWith('gsk_')) return `gsk_…${last4}`;
  if (raw.startsWith('sk-')) return `sk-…${last4}`;
  if (raw.startsWith('AIza')) return `AIza…${last4}`;
  if (raw.length <= 4) return '…';
  if (raw.length <= 8) return `…${last4}`;
  return `${raw.slice(0, 3)}…${last4}`;
}
