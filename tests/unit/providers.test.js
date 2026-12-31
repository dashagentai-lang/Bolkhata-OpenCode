import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ProviderError,
  requestJson,
  parseJsonText,
  blobToBase64
} from '../../lib/providers/http.js';
import { defaultSettings } from '../../lib/settings.js';
import {
  PROVIDERS,
  getProvider,
  providersWith,
  cloudProviders,
  resolveSttProvider,
  resolveIntentProvider,
  intentProviderChain
} from '../../lib/providers/index.js';

const GROQ_KEY = ['gsk', 'test-key-3456'].join('_');
const OPENAI_KEY = ['sk', 'test-key-1234'].join('-');

function withMockFetch(handler, fn) {
  const previous = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      globalThis.fetch = previous;
    });
}

test('parseJsonText reads plain, fenced and prose-wrapped JSON', () => {
  assert.deepEqual(parseJsonText('{"intent":"dues"}'), { intent: 'dues' });
  assert.deepEqual(parseJsonText('```json\n{"intent":"help"}\n```'), { intent: 'help' });
  assert.deepEqual(parseJsonText('Sure! ```json\n{"a":1,"b":[2,3]}\n``` done'), { a: 1, b: [2, 3] });
  assert.deepEqual(parseJsonText('prefix {"intent":"undo"} suffix'), { intent: 'undo' });
  assert.deepEqual(parseJsonText({ already: true }), { already: true });
  assert.throws(() => parseJsonText('not json'), (error) => error instanceof ProviderError && error.code === 'bad_response');
  assert.throws(() => parseJsonText(''), (error) => error.code === 'bad_response');
});

test('requestJson parses successful JSON and maps HTTP failures to ProviderError codes', async () => {
  await withMockFetch(async () => new Response(JSON.stringify({ ok: 1 }), { status: 200 }), async () => {
    assert.deepEqual(await requestJson('https://example.test/ok'), { ok: 1 });
  });

  const cases = [
    [401, 'bad_key'],
    [403, 'bad_key'],
    [429, 'quota'],
    [404, 'model_missing'],
    [500, 'server'],
    [503, 'server'],
    [400, 'bad_response']
  ];
  for (const [status, code] of cases) {
    await withMockFetch(async () => new Response('failure body', { status }), async () => {
      await assert.rejects(
        () => requestJson('https://example.test/fail'),
        (error) => error instanceof ProviderError && error.code === code
      );
    });
  }
});

test('requestJson maps network failures and timeouts', async () => {
  await withMockFetch(async () => {
    throw new TypeError('Failed to fetch');
  }, async () => {
    await assert.rejects(() => requestJson('https://example.test/offline'), (error) => error.code === 'network');
  });

  await withMockFetch((url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    });
  }), async () => {
    await assert.rejects(
      () => requestJson('https://example.test/slow', { timeoutMs: 15 }),
      (error) => error.code === 'timeout'
    );
  });
});

test('blobToBase64 encodes bytes without needing FileReader in Node', async () => {
  const blob = new Blob(['abc'], { type: 'audio/wav' });
  assert.equal(await blobToBase64(blob), Buffer.from('abc').toString('base64'));
  await assert.rejects(() => blobToBase64(null), (error) => error.code === 'bad_response');
});

test('provider registry exposes browser, cloud providers and capabilities', () => {
  assert.deepEqual(PROVIDERS.map((provider) => provider.id), ['browser', 'groq', 'gemini', 'openai', 'opencode']);
  assert.equal(getProvider('gemini').label, 'Google Gemini');
  assert.equal(getProvider('missing'), null);
  assert.deepEqual(providersWith('stt').map((provider) => provider.id), ['browser', 'groq', 'gemini', 'openai', 'opencode']);
  assert.deepEqual(providersWith('intent').map((provider) => provider.id), ['groq', 'gemini', 'openai', 'opencode']);
  assert.deepEqual(cloudProviders().map((provider) => provider.id), ['groq', 'gemini', 'openai', 'opencode']);
  const browser = getProvider('browser');
  assert.equal(browser.needsKey, false);
  assert.equal(browser.free, true);
  assert.deepEqual(browser.capabilities, ['stt']);

  const opencode = getProvider('opencode');
  assert.equal(opencode.sttLabel, 'OpenCode (Gemini 4 Argon audio)');
  assert.equal(opencode.intentLabel, 'OpenCode (DeepSeek V4.1 Flash)');
  assert.equal(opencode.audioFormat, 'wav');
  assert.equal(opencode.models.stt, 'gemini-4-argon');
  assert.equal(opencode.models.intent, 'deepseek-v4.1-flash');
});

test('resolveSttProvider falls back to browser when a cloud key is missing', () => {
  const defaults = defaultSettings();
  const initial = resolveSttProvider(defaults);
  assert.equal(initial.provider.id, 'browser');
  assert.equal(initial.fallbackFrom, null);

  const missing = resolveSttProvider({ ...defaults, stt: 'groq' });
  assert.equal(missing.provider.id, 'browser');
  assert.equal(missing.fallbackFrom.id, 'groq');
  assert.equal(missing.key, '');

  const withKey = resolveSttProvider({ ...defaults, stt: 'groq', keys: { groq: GROQ_KEY } });
  assert.equal(withKey.provider.id, 'groq');
  assert.equal(withKey.key, GROQ_KEY);
  assert.equal(withKey.fallbackFrom, null);

  const unknown = resolveSttProvider({ ...defaults, stt: 'unknown' });
  assert.equal(unknown.provider.id, 'browser');
});

test('resolveIntentProvider returns null when off or keyless and provider when keyed', () => {
  const defaults = defaultSettings();
  assert.equal(resolveIntentProvider(defaults), null);
  assert.equal(resolveIntentProvider({ ...defaults, intent: 'off' }), null);
  assert.equal(resolveIntentProvider({ ...defaults, intent: 'openai' }), null);
  const provider = resolveIntentProvider({ ...defaults, intent: 'openai', keys: { openai: OPENAI_KEY } });
  assert.equal(provider.id, 'openai');
});

test('intentProviderChain puts the chosen provider first and adds keyed fallbacks only', () => {
  const defaults = defaultSettings();
  assert.deepEqual(intentProviderChain(defaults), []);

  const settings = {
    ...defaults,
    intent: 'openai',
    keys: { groq: GROQ_KEY, openai: OPENAI_KEY }
  };
  assert.deepEqual(intentProviderChain(settings).map((provider) => provider.id), ['openai', 'groq']);

  const fallbackOnly = { ...defaults, intent: 'openai', keys: { gemini: 'AIza' + 'test-key-1234' } };
  assert.deepEqual(intentProviderChain(fallbackOnly).map((provider) => provider.id), ['gemini']);
});
