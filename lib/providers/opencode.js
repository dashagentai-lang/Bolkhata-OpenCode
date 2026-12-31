import { ProviderError, requestJson, parseJsonText, blobToBase64 } from './http.js';
import { TRANSCRIBE_INSTRUCTION, intentInstruction } from './prompts.js';

export const OPENCODE_DEFAULT_BASE = 'http://127.0.0.1:8787/v1';
const SESSION_KEY = 'bol-khata-oc:opencode-session';
const MODELS = {
  stt: 'gemini-4-argon',
  intent: 'deepseek-v4.1-flash'
};

let moduleSession = '';

function makeSession() {
  let id = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      id = crypto.randomUUID().replace(/-/g, '');
    }
  } catch {
    id = '';
  }
  if (!id) {
    id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
  return `ses_${id.slice(0, 24)}`;
}

export function opencodeSession() {
  if (moduleSession) return moduleSession;
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(SESSION_KEY);
      if (stored && /^ses_[A-Za-z0-9_-]+$/.test(stored)) {
        moduleSession = stored;
        return moduleSession;
      }
    }
  } catch {
    /* storage unavailable */
  }
  const created = makeSession();
  moduleSession = created;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SESSION_KEY, created);
  } catch {
    /* storage unavailable */
  }
  return moduleSession;
}

export function opencodeBase(input) {
  let explicit = '';
  if (typeof input === 'string') {
    explicit = input;
  } else if (input && typeof input === 'object') {
    if (typeof input.base === 'string') explicit = input.base;
    else if (typeof input.opencodeBase === 'string') explicit = input.opencodeBase;
    else if (input.settings && typeof input.settings.opencodeBase === 'string') explicit = input.settings.opencodeBase;
  }
  const trimmed = String(explicit || '').trim().replace(/\/+$/, '');
  return trimmed || OPENCODE_DEFAULT_BASE;
}

function resolveBase(options = {}) {
  if (typeof options === 'string') return opencodeBase(options);
  if (!options || typeof options !== 'object') return OPENCODE_DEFAULT_BASE;
  const explicit = options.base ?? options.opencodeBase ?? options.settings?.opencodeBase;
  return opencodeBase(explicit ?? '');
}

function headers(key, { json = false } = {}) {
  const out = {
    Accept: 'application/json',
    'x-opencode-session': opencodeSession()
  };
  if (json) out['Content-Type'] = 'application/json';
  const token = String(key ?? '').trim();
  if (token) out.Authorization = `Bearer ${token}`;
  return out;
}

function contentText(message) {
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

function stripQuotes(text) {
  let value = String(text ?? '').trim();
  const pairs = [
    ['"', '"'],
    ["'", "'"],
    ['“', '”'],
    ['‘', '’'],
    ['`', '`']
  ];
  let changed = true;
  while (changed && value.length >= 2) {
    changed = false;
    for (const [open, close] of pairs) {
      if (value.startsWith(open) && value.endsWith(close)) {
        value = value.slice(open.length, value.length - close.length).trim();
        changed = true;
      }
    }
  }
  return value.trim();
}

export const opencode = {
  id: 'opencode',
  label: 'OpenCode Go',
  keyPrefix: '',
  keyUrl: 'https://opencode.ai/console',
  base: OPENCODE_DEFAULT_BASE,
  models: { ...MODELS },
  audioFormat: 'wav',
  capabilities: ['stt', 'intent'],
  sttLabel: 'OpenCode (Gemini 4 Argon audio)',
  intentLabel: 'OpenCode (DeepSeek V4.1 Flash)',
  needsKey: true,
  free: false,
  note: 'Talks to the local OpenCode proxy (npm run opencode-proxy). Spoken replies use browser voice.',

  async test(key, options = {}) {
    const base = resolveBase(options);
    const data = await requestJson(`${base}/models`, {
      method: 'GET',
      headers: headers(key),
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? 15000
    });
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : null;
    if (!list) throw new ProviderError('bad_response', 'OpenCode models list missing');
    return {
      ok: true,
      models: list.map((item) => String(item?.id ?? item?.name ?? '')).filter(Boolean)
    };
  },

  async transcribe(audioBlob, {
    key,
    model,
    prompt,
    language = 'hi',
    signal,
    timeoutMs = 30000,
    base,
    settings
  } = {}) {
    if (!audioBlob) throw new ProviderError('bad_response', 'missing audio');
    const data64 = await blobToBase64(audioBlob);
    const text = prompt || TRANSCRIBE_INSTRUCTION;
    const urlBase = resolveBase({ base, settings: settings || {} });
    const data = await requestJson(`${urlBase}/chat/completions`, {
      method: 'POST',
      headers: headers(key, { json: true }),
      body: JSON.stringify({
        model: model || MODELS.stt,
        temperature: 0,
        max_tokens: 400,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text },
            {
              type: 'input_audio',
              input_audio: { data: data64, format: 'wav' }
            }
          ]
        }]
      }),
      signal,
      timeoutMs
    });
    const textOut = contentText(data?.choices?.[0]?.message);
    if (!String(textOut).trim()) {
      throw new ProviderError('bad_response', 'OpenCode transcription missing');
    }
    return stripQuotes(textOut);
  },

  async parseIntent(transcript, {
    key,
    model,
    names = [],
    signal,
    timeoutMs = 20000,
    base,
    settings
  } = {}) {
    const urlBase = resolveBase({ base, settings: settings || {} });
    const data = await requestJson(`${urlBase}/chat/completions`, {
      method: 'POST',
      headers: headers(key, { json: true }),
      body: JSON.stringify({
        model: model || MODELS.intent,
        reasoning_effort: 'low',
        max_tokens: 1200,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: intentInstruction(names) },
          { role: 'user', content: String(transcript ?? '') }
        ]
      }),
      signal,
      timeoutMs
    });
    const text = contentText(data?.choices?.[0]?.message);
    if (!String(text).trim()) throw new ProviderError('bad_response', 'OpenCode intent content missing');
    return parseJsonText(text);
  }
};

export default opencode;
