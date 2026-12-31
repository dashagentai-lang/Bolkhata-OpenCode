import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProviderError } from '../../lib/providers/http.js';
import { opencode, opencodeBase, OPENCODE_DEFAULT_BASE, opencodeSession } from '../../lib/providers/opencode.js';
import { createOpenAiCompatible, groq, openai } from '../../lib/providers/openai-compatible.js';
import gemini from '../../lib/providers/gemini.js';
import { TRANSCRIBE_INSTRUCTION } from '../../lib/providers/prompts.js';

const GROQ_KEY = ['gsk', 'test-key-3456'].join('_');
const OPENAI_KEY = ['sk', 'test-key-1234'].join('-');
const GEMINI_KEY = ['AIza', 'TestKey1234567890'].join('');

function withMockFetch(handler, fn) {
  const previous = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = previous;
    });
}

function okResponse(payload) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });
}

test('opencodeBase resolves override, settings and default', () => {
  assert.equal(OPENCODE_DEFAULT_BASE, 'http://127.0.0.1:8787/v1');
  assert.equal(opencodeBase(''), OPENCODE_DEFAULT_BASE);
  assert.equal(opencodeBase({ opencodeBase: '' }), OPENCODE_DEFAULT_BASE);
  assert.equal(opencodeBase('http://127.0.0.1:9000/v1/'), 'http://127.0.0.1:9000/v1');
  assert.equal(opencodeBase({ opencodeBase: 'http://localhost:8787/v1' }), 'http://localhost:8787/v1');
  assert.equal(opencodeBase({ base: 'http://example.test/v1///' }), 'http://example.test/v1');
});

test('opencode test uses proxy base, stable session header and optional auth', async () => {
  const calls = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init });
    return okResponse({ data: [{ id: 'gemini-4-argon' }, { id: 'deepseek-v4.1-flash' }] });
  }, async () => {
    const first = await opencode.test('proxy-token');
    assert.deepEqual(first, { ok: true, models: ['gemini-4-argon', 'deepseek-v4.1-flash'] });
    const second = await opencode.test('', { base: 'http://127.0.0.1:9999/v1/' });
    assert.equal(second.ok, true);
  });

  assert.equal(calls[0].url, `${OPENCODE_DEFAULT_BASE}/models`);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer proxy-token');
  assert.match(calls[0].init.headers['x-opencode-session'], /^ses_/);
  assert.equal(calls[0].init.headers['x-opencode-session'], opencodeSession());
  assert.equal(calls[1].url, 'http://127.0.0.1:9999/v1/models');
  assert.equal('Authorization' in calls[1].init.headers, false);
  assert.equal(calls[1].init.headers['x-opencode-session'], calls[0].init.headers['x-opencode-session']);
});

test('opencode transcribe sends input_audio chat body and strips surrounding quotes', async () => {
  const calls = [];
  const audio = new Blob(['abc'], { type: 'audio/wav' });
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    return okResponse({ choices: [{ message: { content: '"Sita ko 75 udhaar"\n' } }] });
  }, async () => {
    const text = await opencode.transcribe(audio, {
      key: 'proxy-token',
      prompt: 'Transcribe shop speech',
      base: 'http://127.0.0.1:8787/v1',
      language: 'hi'
    });
    assert.equal(text, 'Sita ko 75 udhaar');
  });

  assert.equal(calls[0].url, 'http://127.0.0.1:8787/v1/chat/completions');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.match(calls[0].init.headers['x-opencode-session'], /^ses_/);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer proxy-token');
  const body = calls[0].body;
  assert.equal(body.model, 'gemini-4-argon');
  assert.equal(body.temperature, 0);
  assert.equal(body.max_tokens, 400);
  assert.equal(body.messages[0].role, 'user');
  const [textPart, audioPart] = body.messages[0].content;
  assert.equal(textPart.type, 'text');
  assert.match(textPart.text, /Transcribe shop speech/);
  assert.equal(audioPart.type, 'input_audio');
  assert.equal(audioPart.input_audio.format, 'wav');
  assert.equal(audioPart.input_audio.data, Buffer.from('abc').toString('base64'));
});

test('opencode transcribe throws bad_response when content is missing', async () => {
  const audio = new Blob(['abc'], { type: 'audio/wav' });
  await withMockFetch(async () => okResponse({ choices: [{ message: {} }] }), async () => {
    await assert.rejects(
      () => opencode.transcribe(audio, { key: 'proxy-token' }),
      (error) => error instanceof ProviderError && error.code === 'bad_response'
    );
  });
});

test('opencode parseIntent uses DeepSeek model, JSON mode and system instruction with names', async () => {
  const calls = [];
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init, body: JSON.parse(init.body) });
    return okResponse({
      choices: [{ message: { content: '```json\n{"intent":"add_credit","customer_name":"Sita","amount":75}\n```' } }]
    });
  }, async () => {
    const parsed = await opencode.parseIntent('Sita ko 75 udhaar', {
      key: 'proxy-token',
      names: ['Sita devi', 'Ramesh'],
      timeoutMs: 6000,
      base: 'http://127.0.0.1:8787/v1'
    });
    assert.deepEqual(parsed, { intent: 'add_credit', customer_name: 'Sita', amount: 75 });
  });

  const { url, body } = calls[0];
  assert.equal(url, 'http://127.0.0.1:8787/v1/chat/completions');
  assert.equal(body.model, 'deepseek-v4.1-flash');
  assert.equal(body.reasoning_effort, 'low');
  assert.equal(body.max_tokens, 1200);
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.equal(body.messages[0].role, 'system');
  assert.match(body.messages[0].content, /Sita devi/);
  assert.match(body.messages[0].content, /add_credit/);
  assert.equal(body.messages[1].role, 'user');
  assert.equal(body.messages[1].content, 'Sita ko 75 udhaar');
});

test('opencode parseIntent throws bad_response when content is missing', async () => {
  await withMockFetch(async () => okResponse({ choices: [{}] }), async () => {
    await assert.rejects(
      () => opencode.parseIntent('hello', { key: 'proxy-token' }),
      (error) => error.code === 'bad_response'
    );
  });
});

test('Groq and OpenAI provider configs expose expected ids, models and prefixes', () => {
  assert.equal(groq.id, 'groq');
  assert.equal(groq.label, 'Groq');
  assert.equal(groq.keyPrefix, 'gsk_');
  assert.equal(groq.keyUrl, 'https://console.groq.com/keys');
  assert.equal(groq.base, 'https://api.groq.com/openai/v1');
  assert.deepEqual(groq.models, { stt: 'whisper-large-v3', intent: 'openai/gpt-oss-120b' });
  assert.equal(groq.audioFormat, 'webm');
  assert.deepEqual(groq.capabilities, ['stt', 'intent']);
  assert.equal(groq.needsKey, true);

  assert.equal(openai.id, 'openai');
  assert.equal(openai.label, 'OpenAI');
  assert.equal(openai.keyPrefix, 'sk-');
  assert.equal(openai.base, 'https://api.openai.com/v1');
  assert.deepEqual(openai.models, { stt: 'gpt-4o-mini-transcribe', intent: 'gpt-4o-mini' });
  assert.equal(openai.audioFormat, 'webm');

  const custom = createOpenAiCompatible({
    id: 'custom',
    label: 'Custom',
    base: 'https://example.test/v1',
    models: { stt: 'stt-model', intent: 'intent-model' }
  });
  assert.equal(custom.id, 'custom');
  assert.deepEqual(custom.capabilities, ['stt', 'intent']);
});

test('openai-compatible test, transcribe and parseIntent call expected endpoints', async () => {
  const calls = [];
  const audio = new Blob(['xyz'], { type: 'audio/webm' });
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/models')) return okResponse({ data: [{ id: 'whisper-large-v3' }] });
    if (String(url).endsWith('/audio/transcriptions')) return okResponse({ text: ' Ramesh ko 500 udhaar ' });
    return okResponse({ choices: [{ message: { content: '{"intent":"dues"}' } }] });
  }, async () => {
    const tested = await groq.test(GROQ_KEY);
    assert.deepEqual(tested, { ok: true, models: ['whisper-large-v3'] });
    const transcript = await groq.transcribe(audio, {
      key: GROQ_KEY,
      prompt: 'Shop prompt',
      language: 'hi'
    });
    assert.equal(transcript, 'Ramesh ko 500 udhaar');
    const intent = await groq.parseIntent('Ramesh ko 500 udhaar', {
      key: GROQ_KEY,
      names: ['Ramesh']
    });
    assert.deepEqual(intent, { intent: 'dues' });
  });

  const testCall = calls[0];
  assert.equal(testCall.url, 'https://api.groq.com/openai/v1/models');
  assert.equal(testCall.init.headers.Authorization, `Bearer ${GROQ_KEY}`);

  const transcribeCall = calls[1];
  assert.equal(transcribeCall.url, 'https://api.groq.com/openai/v1/audio/transcriptions');
  assert.equal(transcribeCall.init.method, 'POST');
  assert.equal(transcribeCall.init.headers.Authorization, `Bearer ${GROQ_KEY}`);
  assert.equal(transcribeCall.init.headers['Content-Type'], undefined);
  assert.ok(transcribeCall.init.body instanceof FormData);
  const form = transcribeCall.init.body;
  assert.equal(form.get('model'), 'whisper-large-v3');
  assert.equal(form.get('prompt'), 'Shop prompt');
  assert.equal(form.get('language'), 'hi');
  assert.equal(form.get('response_format'), 'json');
  const file = form.get('file');
  assert.equal(file.name, 'audio.webm');

  const intentCall = calls[2];
  assert.equal(intentCall.url, 'https://api.groq.com/openai/v1/chat/completions');
  const body = JSON.parse(intentCall.init.body);
  assert.equal(body.model, 'openai/gpt-oss-120b');
  assert.equal(body.temperature, 0);
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.equal(body.messages[0].role, 'system');
  assert.match(body.messages[0].content, /Ramesh/);
  assert.equal(body.messages[1].content, 'Ramesh ko 500 udhaar');
});

test('openai-compatible methods reject missing keys and bad bodies', async () => {
  await assert.rejects(() => groq.test(''), (error) => error.code === 'no_key');
  await assert.rejects(() => groq.transcribe(new Blob(['a']), { key: '' }), (error) => error.code === 'no_key');
  await assert.rejects(() => groq.parseIntent('x', { key: '' }), (error) => error.code === 'no_key');
  await withMockFetch(async () => okResponse({ choices: [{ message: { content: '' } }] }), async () => {
    await assert.rejects(
      () => openai.parseIntent('x', { key: OPENAI_KEY }),
      (error) => error.code === 'bad_response'
    );
  });
});

test('gemini test, transcribe and parseIntent use generateContent with inline audio and JSON schema', async () => {
  const calls = [];
  const audio = new Blob(['abc'], { type: 'audio/wav' });
  await withMockFetch(async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('/models?')) {
      return okResponse({ models: [{ name: 'models/gemini-3.5-flash-lite' }, { name: 'models/gemini-other' }] });
    }
    if (String(url).includes(':generateContent')) {
      if (calls.length === 2) {
        return okResponse({ candidates: [{ content: { parts: [{ text: ' Sita ko 75 udhaar ' }] } }] });
      }
      return okResponse({ candidates: [{ content: { parts: [{ text: '```json\n{"intent":"add_credit","customer_name":"Sita","amount":75}\n```' }] } }] });
    }
    throw new Error(`unexpected url ${url}`);
  }, async () => {
    const tested = await gemini.test(GEMINI_KEY);
    assert.deepEqual(tested, { ok: true, models: ['gemini-3.5-flash-lite', 'gemini-other'] });
    const transcript = await gemini.transcribe(audio, { key: GEMINI_KEY, prompt: 'Shop prompt' });
    assert.equal(transcript, 'Sita ko 75 udhaar');
    const intent = await gemini.parseIntent('Sita ko 75 udhaar', { key: GEMINI_KEY, names: ['Sita'] });
    assert.deepEqual(intent, { intent: 'add_credit', customer_name: 'Sita', amount: 75 });
  });

  assert.equal(calls[0].url, `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(GEMINI_KEY)}`);
  assert.match(calls[1].url, /gemini-3\.5-flash-lite:generateContent\?key=/);
  const transcribeBody = JSON.parse(calls[1].init.body);
  assert.equal(transcribeBody.contents[0].parts[0].inline_data.data, Buffer.from('abc').toString('base64'));
  assert.equal(transcribeBody.contents[0].parts[0].inline_data.mime_type, 'audio/wav');
  assert.equal(transcribeBody.contents[0].parts[1].text, 'Shop prompt');

  const intentBody = JSON.parse(calls[2].init.body);
  assert.match(intentBody.systemInstruction.parts[0].text, /Sita/);
  assert.equal(intentBody.contents[0].parts[0].text, 'Sita ko 75 udhaar');
  assert.equal(intentBody.generationConfig.responseMimeType, 'application/json');
  assert.ok(intentBody.generationConfig.responseSchema);
  assert.deepEqual(intentBody.generationConfig.responseSchema.properties.intent.enum, [
    'add_credit', 'add_payment', 'lookup', 'report', 'dues', 'undo', 'help', 'unknown'
  ]);
});

test('gemini handles missing key, missing audio and missing content errors', async () => {
  await assert.rejects(() => gemini.test(''), (error) => error.code === 'no_key');
  await assert.rejects(() => gemini.transcribe(null, { key: GEMINI_KEY }), (error) => error.code === 'bad_response');
  await withMockFetch(async () => okResponse({ candidates: [] }), async () => {
    await assert.rejects(
      () => gemini.parseIntent('hello', { key: GEMINI_KEY }),
      (error) => error.code === 'bad_response'
    );
  });
});

test('transcription instruction keeps names, numbers and original language', () => {
  assert.match(TRANSCRIBE_INSTRUCTION, /Hindi/);
  assert.match(TRANSCRIBE_INSTRUCTION, /digits/i);
  assert.match(TRANSCRIBE_INSTRUCTION, /Never translate|Never translate|Never translate/i);
});
