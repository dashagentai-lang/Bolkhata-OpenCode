import { ProviderError, requestJson, parseJsonText } from './http.js';
import { TRANSCRIBE_INSTRUCTION, intentInstruction } from './prompts.js';

function filenameForBlob(blob, fallbackExt = 'webm') {
  const type = String(blob?.type || '').toLowerCase();
  if (type.includes('webm')) return 'audio.webm';
  if (type.includes('wav')) return 'audio.wav';
  if (type.includes('mpeg') || type.includes('mp3')) return 'audio.mp3';
  if (type.includes('mp4') || type.includes('m4a')) return 'audio.m4a';
  if (type.includes('ogg')) return 'audio.ogg';
  return `audio.${fallbackExt}`;
}

function contentText(message) {
  const content = message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('');
  }
  return '';
}

export function createOpenAiCompatible(config = {}) {
  const base = String(config.base || '').replace(/\/+$/, '');
  const id = config.id;
  const label = config.label;
  const models = {
    stt: config.models?.stt || '',
    intent: config.models?.intent || ''
  };
  const capabilities = Array.isArray(config.capabilities) ? config.capabilities.slice() : ['stt', 'intent'];

  async function test(key, options = {}) {
    const token = String(key ?? '').trim();
    if (!token) throw new ProviderError('no_key', `${label} API key is required`);
    const urlBase = String(options.base || base).replace(/\/+$/, '');
    const data = await requestJson(`${urlBase}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      },
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? 15000
    });
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : null;
    if (!list) throw new ProviderError('bad_response', 'models list missing');
    return {
      ok: true,
      models: list.map((item) => String(item?.id ?? item?.name ?? '')).filter(Boolean)
    };
  }

  async function transcribe(audioBlob, {
    key,
    model,
    prompt,
    language = 'hi',
    signal,
    timeoutMs = 30000
  } = {}) {
    const token = String(key ?? '').trim();
    if (!token) throw new ProviderError('no_key', `${label} API key is required`);
    if (!audioBlob) throw new ProviderError('bad_response', 'missing audio');

    const form = new FormData();
    form.append('file', audioBlob, filenameForBlob(audioBlob, config.audioFormat || 'webm'));
    form.append('model', model || models.stt);
    form.append('prompt', prompt || TRANSCRIBE_INSTRUCTION);
    form.append('language', language || 'hi');
    form.append('response_format', 'json');

    const data = await requestJson(`${base}/audio/transcriptions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      },
      body: form,
      signal,
      timeoutMs
    });
    if (typeof data?.text !== 'string') {
      throw new ProviderError('bad_response', 'transcription text missing');
    }
    return data.text.trim();
  }

  async function parseIntent(transcript, {
    key,
    model,
    names = [],
    signal,
    timeoutMs = 20000
  } = {}) {
    const token = String(key ?? '').trim();
    if (!token) throw new ProviderError('no_key', `${label} API key is required`);
    const data = await requestJson(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        model: model || models.intent,
        temperature: 0,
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
    if (!String(text).trim()) throw new ProviderError('bad_response', 'intent content missing');
    return parseJsonText(text);
  }

  return {
    id,
    label,
    keyPrefix: config.keyPrefix || '',
    keyUrl: config.keyUrl || '',
    base,
    models,
    audioFormat: config.audioFormat || 'webm',
    capabilities,
    sttLabel: config.sttLabel || `${label} (${models.stt})`,
    intentLabel: config.intentLabel || `${label} (${models.intent})`,
    needsKey: true,
    free: false,
    note: config.note || '',
    test,
    transcribe,
    parseIntent
  };
}

export const groq = createOpenAiCompatible({
  id: 'groq',
  label: 'Groq',
  keyPrefix: 'gsk_',
  keyUrl: 'https://console.groq.com/keys',
  base: 'https://api.groq.com/openai/v1',
  models: {
    stt: 'whisper-large-v3',
    intent: 'openai/gpt-oss-120b'
  },
  audioFormat: 'webm',
  sttLabel: 'Groq (Whisper Large v3)',
  intentLabel: 'Groq (GPT-OSS 120B)',
  note: 'Fast cloud Whisper speech and JSON intent with your Groq key.'
});

export const openai = createOpenAiCompatible({
  id: 'openai',
  label: 'OpenAI',
  keyPrefix: 'sk-',
  keyUrl: 'https://platform.openai.com/api-keys',
  base: 'https://api.openai.com/v1',
  models: {
    stt: 'gpt-4o-mini-transcribe',
    intent: 'gpt-4o-mini'
  },
  audioFormat: 'webm',
  sttLabel: 'OpenAI (GPT-4o mini transcribe)',
  intentLabel: 'OpenAI (GPT-4o mini)',
  note: 'OpenAI speech transcription and small-model intent parsing.'
});

export const createOpenAiCompatibleProvider = createOpenAiCompatible;
export default createOpenAiCompatible;
