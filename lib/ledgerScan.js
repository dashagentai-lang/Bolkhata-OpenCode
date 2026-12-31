export const SCAN_PROMPT = [
  'You are reading a photo of a handwritten Indian kirana (grocery shop) udhaar khata ledger page.',
  'Extract ONLY the visible ledger rows that record a customer credit (udhaar) or payment (jama).',
  'Skip page headers, column titles, dates that are not part of a row, page numbers, grand totals and subtotals.',
  'Names may be written in Hindi, English or Hinglish; keep the name as written, clean minor smudges but do not translate.',
  'For each row return: name (string), kind ("credit" for udhaar/udhar/udhaar, "payment" for jama/payment/paid), amount (positive number in rupees, digits only), date (DD-MM-YYYY if visible, otherwise YYYY-MM-DD or empty string), and items (array of short item names if written, otherwise []).',
  'Amounts may include ₹, Rs, commas or paise; convert them to plain positive numbers and ignore currency symbols.',
  'Dates may be written as DD-MM-YYYY, DD/MM/YYYY or YYYY-MM-DD. If a row has no date, leave date as an empty string.',
  'Do not invent rows, names, amounts, items or dates that are not clearly visible. If a row is unreadable, skip it.',
  'Return ONLY strict JSON in this exact shape: {"entries":[{"name":"Ramesh","kind":"credit","amount":500,"date":"05-01-2026","items":["chini"]}]}',
  'If no ledger rows are readable, return {"entries":[]}. Do not include markdown fences, commentary or extra keys.'
].join(' ');

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function cleanAmount(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? roundMoney(value) : null;
  }
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const cleaned = raw
    .replace(/[₹]/g, '')
    .replace(/(?:rs\.?|inr|rupees?|rupaye)(?![a-z])/gi, '')
    .replace(/,/g, '')
    .trim();
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const numeric = Number(cleaned);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return roundMoney(numeric);
}

function mapKind(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (['credit', 'udhaar', 'udhar', 'udhaari', 'udhaare', 'lena', 'उधार', 'उधर', 'उधारी'].includes(raw)) {
    return 'credit';
  }
  if (['payment', 'jama', 'jamaa', 'jam', 'paid', 'pay', 'received', 'bhugtan', 'जमा', 'भुगतान'].includes(raw)) {
    return 'payment';
  }
  return null;
}

function normalizeItems(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return value.split(/[,;·|]/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function parseScanDate(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  let year;
  let month;
  let day;
  let match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(raw);
  if (match) {
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  } else {
    match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(raw);
    if (!match) return null;
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

/** Normalize scanned rows into import-ready entries; invalid rows are dropped. */
export function normalizeScanEntries(rows, now = Date.now()) {
  const list = Array.isArray(rows) ? rows : [];
  const current = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const out = [];

  for (const row of list) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const name = String(row.name ?? row.customer_name ?? row.customer ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name) continue;
    const amount = cleanAmount(row.amount);
    if (amount === null) continue;
    const kind = mapKind(row.kind ?? row.type);
    if (!kind) continue;
    const items = normalizeItems(row.items);
    let at = parseScanDate(row.date ?? row.at);
    if (at === null || at > current) at = current;
    out.push({ name, kind, amount, items, at });
  }
  return out;
}

function extractJsonValue(text) {
  if (text && typeof text === 'object') return text;
  const raw = String(text ?? '').trim();
  if (!raw) return null;

  const candidates = [];
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1].trim());
  candidates.push(raw);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      /* try next strategy */
    }
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      try {
        const parsed = JSON.parse(candidate.slice(objStart, objEnd + 1));
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        /* try array below */
      }
    }
    const arrStart = candidate.indexOf('[');
    const arrEnd = candidate.lastIndexOf(']');
    if (arrStart >= 0 && arrEnd > arrStart) {
      try {
        const parsed = JSON.parse(candidate.slice(arrStart, arrEnd + 1));
        if (Array.isArray(parsed)) return parsed;
      } catch {
        /* try next candidate */
      }
    }
  }
  return null;
}

/** Parse a tolerant vision-model response into normalized scan entries. */
export function parseScanResponse(text, now = Date.now()) {
  const parsed = extractJsonValue(text);
  if (parsed === null) return { ok: false, error: 'bad_response' };
  let rows;
  if (Array.isArray(parsed)) {
    rows = parsed;
  } else if (Array.isArray(parsed.entries)) {
    rows = parsed.entries;
  } else {
    return { ok: false, error: 'bad_response' };
  }
  return { ok: true, entries: normalizeScanEntries(rows, now) };
}

const VISION_ORDER = ['gemini', 'openai', 'opencode'];
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const OPENAI_BASE = 'https://api.openai.com/v1';
const OPENCODE_DEFAULT = 'http://127.0.0.1:8787/v1';

function settingsKey(settings, id) {
  const keys = settings?.keys;
  if (!keys || typeof keys !== 'object') return '';
  return String(keys[id] ?? '').trim();
}

function keyedVisionProviders(settings = {}) {
  const chosen = [];
  const intent = String(settings?.intent ?? '').trim();
  if (VISION_ORDER.includes(intent) && settingsKey(settings, intent)) chosen.push(intent);
  for (const id of VISION_ORDER) {
    if (chosen.includes(id)) continue;
    if (settingsKey(settings, id)) chosen.push(id);
  }
  return chosen;
}

function parseDataUrl(dataUrl) {
  const raw = String(dataUrl ?? '');
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(raw);
  if (!match) return null;
  return { mime: match[1], data: match[2] };
}

function opencodeBaseValue(settings) {
  const raw = String(settings?.opencodeBase ?? '').trim().replace(/\/+$/, '');
  return raw || OPENCODE_DEFAULT;
}

function makeSession() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `ses_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
    }
  } catch {
    /* ignore */
  }
  return `ses_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function providerSession() {
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem('bol-khata-oc:opencode-session');
      if (stored && /^ses_[A-Za-z0-9_-]+$/.test(stored)) return stored;
    }
  } catch {
    /* ignore */
  }
  return makeSession();
}

function contentFromParts(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

function geminiText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
}

function errorForStatus(status, detail) {
  const clean = String(detail ?? '').slice(0, 300);
  if (status === 401 || status === 403) return { code: 'bad_key', detail: clean || `HTTP ${status}` };
  if (status === 429) return { code: 'quota', detail: clean || 'rate limited' };
  if (status >= 500) return { code: 'server', detail: clean || `HTTP ${status}` };
  return { code: 'bad_response', detail: clean || `HTTP ${status}` };
}

async function callProvider(id, { dataUrl, prompt, settings, fetchImpl, signal }) {
  const key = settingsKey(settings, id);
  const image = parseDataUrl(dataUrl);
  if (!image) {
    const error = new Error('bad_response: invalid image data');
    error.code = 'bad_response';
    throw error;
  }

  let url;
  let headers;
  let body;
  if (id === 'gemini') {
    const model = String(settings?.models?.gemini?.vision || 'gemini-2.5-flash').trim() || 'gemini-2.5-flash';
    url = `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-goog-api-key': key
    };
    body = JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { inline_data: { mime_type: image.mime, data: image.data } },
          { text: prompt }
        ]
      }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json'
      }
    });
  } else if (id === 'openai') {
    url = `${OPENAI_BASE}/chat/completions`;
    headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${key}`
    };
    body = JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0,
      max_tokens: 1800,
      response_format: { type: 'json_object' },
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      }]
    });
  } else {
    url = `${opencodeBaseValue(settings)}/chat/completions`;
    headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'x-opencode-session': providerSession(),
      Authorization: `Bearer ${key}`
    };
    body = JSON.stringify({
      model: 'deepseek-v4.1-flash',
      max_tokens: 1800,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: dataUrl } }
        ]
      }]
    });
  }

  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers, body, signal });
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeout = new Error('timeout');
      timeout.code = 'timeout';
      throw timeout;
    }
    const net = new Error(error?.message || 'network request failed');
    net.code = 'network';
    throw net;
  }

  let text = '';
  try {
    text = await response.text();
  } catch {
    text = '';
  }

  if (!response.ok) {
    const mapped = errorForStatus(response.status, text);
    const error = new Error(`${mapped.code}: ${mapped.detail}`);
    error.code = mapped.code;
    error.detail = mapped.detail;
    throw error;
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    const error = new Error('bad_response: response was not valid JSON');
    error.code = 'bad_response';
    throw error;
  }

  let content = '';
  if (id === 'gemini') content = geminiText(payload);
  else content = contentFromParts(payload?.choices?.[0]?.message?.content);

  if (!String(content).trim()) {
    const error = new Error('bad_response: empty scan response');
    error.code = 'bad_response';
    throw error;
  }
  return content;
}

/** Read ledger entries from a photo data URL using the first available vision provider. */
export async function scanLedgerImage(dataUrl, {
  settings = {},
  now = Date.now(),
  fetchImpl,
  timeoutMs = 45000,
  names = []
} = {}) {
  const providers = keyedVisionProviders(settings);
  if (!providers.length) return { ok: false, error: 'no_vision_key' };
  const impl = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  if (typeof impl !== 'function') return { ok: false, error: 'network' };

  const known = Array.isArray(names) ? names.map((name) => String(name ?? '').trim()).filter(Boolean) : [];
  const prompt = known.length
    ? `${SCAN_PROMPT} Known customer names (use these spellings when likely): ${known.slice(0, 80).join(', ')}.`
    : SCAN_PROMPT;

  let lastBad = null;
  for (const id of providers) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timedOut = false;
    let timer = null;
    if (controller && Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        try {
          controller.abort();
        } catch {
          /* ignore */
        }
      }, timeoutMs);
    }
    try {
      const content = await callProvider(id, {
        dataUrl,
        prompt,
        settings,
        fetchImpl: impl,
        signal: controller?.signal
      });
      if (timedOut) {
        return { ok: false, error: 'timeout', provider: id };
      }
      const parsed = parseScanResponse(content, now);
      if (!parsed.ok) {
        lastBad = { provider: id, detail: 'bad_response' };
        continue;
      }
      return { ok: true, entries: parsed.entries, provider: id };
    } catch (error) {
      const code = timedOut ? 'timeout' : (error?.code || 'bad_response');
      if (code === 'bad_response') {
        lastBad = { provider: id, detail: error?.message || 'bad_response' };
        continue;
      }
      return {
        ok: false,
        error: code,
        provider: id,
        ...(error?.detail ? { detail: error.detail } : {})
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (lastBad) {
    return { ok: false, error: 'bad_response', provider: lastBad.provider, detail: lastBad.detail };
  }
  return { ok: false, error: 'bad_response' };
}
