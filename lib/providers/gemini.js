import { ProviderError, requestJson, parseJsonText, blobToBase64 } from './http.js';
import { TRANSCRIBE_INSTRUCTION, intentInstruction } from './prompts.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODELS = {
  stt: 'gemini-3.5-flash-lite',
  intent: 'gemini-3.5-flash-lite'
};

function contentText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
}

function modelUrl(model, key, action) {
  return `${BASE}/models/${encodeURIComponent(model)}:${action}?key=${encodeURIComponent(key)}`;
}

const INTENT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    intent: {
      type: 'STRING',
      enum: ['add_credit', 'add_payment', 'lookup', 'report', 'dues', 'undo', 'help', 'unknown']
    },
    customer_name: { type: 'STRING' },
    amount: { type: 'NUMBER' },
    items: { type: 'ARRAY', items: { type: 'STRING' } },
    period: { type: 'STRING', enum: ['today', '7d', 'month', 'all'] }
  },
  required: ['intent']
};

export const gemini = {
  id: 'gemini',
  label: 'Google Gemini',
  keyPrefix: 'AIza',
  keyUrl: 'https://aistudio.google.com/apikey',
  base: BASE,
  models: { ...MODELS },
  audioFormat: 'wav',
  capabilities: ['stt', 'intent'],
  sttLabel: 'Google Gemini (3.5 Flash Lite audio)',
  intentLabel: 'Google Gemini (3.5 Flash Lite)',
  needsKey: true,
  free: false,
  note: 'Gemini audio understanding and JSON intent with a free AI Studio key.',

  async test(key, options = {}) {
    const token = String(key ?? '').trim();
    if (!token) throw new ProviderError('no_key', 'Gemini API key is required');
    const data = await requestJson(`${BASE}/models?key=${encodeURIComponent(token)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? 15000
    });
    const list = Array.isArray(data?.models) ? data.models : null;
    if (!list) throw new ProviderError('bad_response', 'Gemini models list missing');
    return {
      ok: true,
      models: list
        .map((item) => String(item?.name ?? '').replace(/^models\//, ''))
        .filter(Boolean)
    };
  },

  async transcribe(audioBlob, {
    key,
    model,
    prompt,
    language = 'hi',
    signal,
    timeoutMs = 30000
  } = {}) {
    const token = String(key ?? '').trim();
    if (!token) throw new ProviderError('no_key', 'Gemini API key is required');
    if (!audioBlob) throw new ProviderError('bad_response', 'missing audio');
    const data64 = await blobToBase64(audioBlob);
    const mimeType = audioBlob.type && audioBlob.type.includes('wav') ? audioBlob.type : 'audio/wav';
    const textPrompt = prompt || TRANSCRIBE_INSTRUCTION;
    const data = await requestJson(modelUrl(model || MODELS.stt, token, 'generateContent'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { inline_data: { mime_type: mimeType, data: data64 } },
            { text: textPrompt }
          ]
        }],
        generationConfig: { temperature: 0 }
      }),
      signal,
      timeoutMs
    });
    const text = contentText(data).trim();
    if (!text) throw new ProviderError('bad_response', 'Gemini transcription missing');
    return text;
  },

  async parseIntent(transcript, {
    key,
    model,
    names = [],
    signal,
    timeoutMs = 20000
  } = {}) {
    const token = String(key ?? '').trim();
    if (!token) throw new ProviderError('no_key', 'Gemini API key is required');
    const data = await requestJson(modelUrl(model || MODELS.intent, token, 'generateContent'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: intentInstruction(names) }] },
        contents: [{
          role: 'user',
          parts: [{ text: String(transcript ?? '') }]
        }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: INTENT_SCHEMA
        }
      }),
      signal,
      timeoutMs
    });
    const text = contentText(data);
    if (!String(text).trim()) throw new ProviderError('bad_response', 'Gemini intent content missing');
    return parseJsonText(text);
  }
};

export default gemini;
