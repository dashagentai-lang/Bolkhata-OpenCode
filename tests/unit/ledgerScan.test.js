import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SCAN_PROMPT,
  normalizeScanEntries,
  parseScanResponse,
  scanLedgerImage
} from '../../lib/ledgerScan.js';

const IMAGE = 'data:image/png;base64,AAAA';
const now = new Date(2026, 5, 15, 12, 0).getTime();

function okResponse(payload) {
  return {
    ok: true,
    status: 200,
    async text() {
      return typeof payload === 'string' ? payload : JSON.stringify(payload);
    }
  };
}

function errResponse(status, body = '') {
  return {
    ok: false,
    status,
    async text() {
      return body;
    }
  };
}

test('SCAN_PROMPT describes ledger extraction and strict JSON', () => {
  assert.match(SCAN_PROMPT, /handwritten/i);
  assert.match(SCAN_PROMPT, /kirana/i);
  assert.match(SCAN_PROMPT, /entries/);
  assert.match(SCAN_PROMPT, /credit/);
  assert.match(SCAN_PROMPT, /payment/);
  assert.match(SCAN_PROMPT, /Do not invent/i);
  assert.match(SCAN_PROMPT, /DD-MM-YYYY/);
  assert.match(SCAN_PROMPT, /YYYY-MM-DD/);
});

test('normalizeScanEntries cleans names, amounts, kinds, items and dates', () => {
  const entries = normalizeScanEntries([
    {
      name: '  Ramesh   Kumar ',
      kind: 'Udhaar',
      amount: '₹1,200.50',
      date: '10-06-2026',
      items: 'chini, atta'
    },
    { name: 'Sita', kind: 'Jama', amount: 'Rs. 500', date: '11/06/2026', items: ['tel'] },
    { name: 'Mohan', kind: 'paid', amount: 75, date: '2026-06-12' },
    { name: 'Future', kind: 'credit', amount: 100, date: '20-06-2026' },
    { name: 'No Date', kind: 'credit', amount: 40 },
    { name: 'Bad Date', kind: 'payment', amount: 60, date: '31-02-2026' },
    { name: '', kind: 'credit', amount: 100 },
    { name: 'Zero', kind: 'credit', amount: 0 },
    { name: 'Negative', kind: 'payment', amount: -5 },
    { name: 'BadKind', kind: 'unknown', amount: 100 },
    { name: 'Junk', amount: 'abc' },
    null
  ], now);

  assert.equal(entries.length, 6);
  assert.deepEqual(entries[0], {
    name: 'Ramesh Kumar',
    kind: 'credit',
    amount: 1200.5,
    items: ['chini', 'atta'],
    at: new Date(2026, 5, 10).getTime()
  });
  assert.equal(entries[1].name, 'Sita');
  assert.equal(entries[1].kind, 'payment');
  assert.equal(entries[1].amount, 500);
  assert.deepEqual(entries[1].items, ['tel']);
  assert.equal(entries[1].at, new Date(2026, 5, 11).getTime());
  assert.equal(entries[2].kind, 'payment');
  assert.equal(entries[2].at, new Date(2026, 5, 12).getTime());
  assert.equal(entries[3].at, now);
  assert.equal(entries[4].at, now);
  assert.equal(entries[5].at, now);
  assert.deepEqual(entries[2].items, []);
});

test('parseScanResponse handles fenced objects, bare arrays and bad payloads', () => {
  const objectText = '```json\n{"entries":[{"name":"Ramu","kind":"credit","amount":500,"date":"10-06-2026","items":["atta"]}]}\n```';
  const parsedObject = parseScanResponse(objectText, now);
  assert.equal(parsedObject.ok, true);
  assert.equal(parsedObject.entries.length, 1);
  assert.equal(parsedObject.entries[0].name, 'Ramu');
  assert.equal(parsedObject.entries[0].amount, 500);
  assert.equal(parsedObject.entries[0].at, new Date(2026, 5, 10).getTime());

  const bareArray = parseScanResponse('[{"name":"Sita","kind":"payment","amount":200}]', now);
  assert.equal(bareArray.ok, true);
  assert.equal(bareArray.entries.length, 1);
  assert.equal(bareArray.entries[0].kind, 'payment');
  assert.equal(bareArray.entries[0].at, now);

  assert.deepEqual(parseScanResponse('not json at all', now), { ok: false, error: 'bad_response' });
  assert.deepEqual(parseScanResponse('{"foo":[]}', now), { ok: false, error: 'bad_response' });
  assert.deepEqual(parseScanResponse('', now), { ok: false, error: 'bad_response' });
});

test('scanLedgerImage returns no_vision_key without any provider key', async () => {
  let called = false;
  const result = await scanLedgerImage(IMAGE, {
    settings: { keys: {} },
    now,
    fetchImpl: async () => {
      called = true;
      return okResponse({});
    }
  });
  assert.deepEqual(result, { ok: false, error: 'no_vision_key' });
  assert.equal(called, false);
});

test('scanLedgerImage calls Gemini with inline data, JSON mode and x-goog-api-key header', async () => {
  const calls = [];
  const result = await scanLedgerImage(IMAGE, {
    settings: { keys: { gemini: 'gem-test-key' } },
    now,
    names: ['Ramesh'],
    fetchImpl: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return okResponse({
        candidates: [{
          content: {
            parts: [{ text: '{"entries":[{"name":"Ramesh","kind":"udhaar","amount":500,"date":"10-06-2026","items":["chini"]}]}' }]
          }
        }]
      });
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.provider, 'gemini');
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].kind, 'credit');
  assert.equal(result.entries[0].amount, 500);

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /generativelanguage\.googleapis\.com\/v1beta\/models\/.+:generateContent$/);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['x-goog-api-key'], 'gem-test-key');
  assert.equal(calls[0].body.generationConfig.responseMimeType, 'application/json');
  assert.equal(calls[0].body.contents[0].parts[0].inline_data.mime_type, 'image/png');
  assert.equal(calls[0].body.contents[0].parts[0].inline_data.data, 'AAAA');
  assert.match(calls[0].body.contents[0].parts[1].text, /handwritten/);
  assert.match(calls[0].body.contents[0].parts[1].text, /Ramesh/);
});

test('scanLedgerImage calls OpenAI with gpt-4o-mini, Bearer and image_url', async () => {
  const calls = [];
  const result = await scanLedgerImage(IMAGE, {
    settings: { keys: { openai: 'test-openai-key' } },
    now,
    fetchImpl: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return okResponse({
        choices: [{ message: { content: '{"entries":[{"name":"Sita","kind":"payment","amount":150}]}' } }]
      });
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, 'openai');
  assert.equal(result.entries[0].kind, 'payment');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-openai-key');
  assert.equal(calls[0].body.model, 'gpt-4o-mini');
  const content = calls[0].body.messages[0].content;
  assert.equal(content[0].type, 'text');
  assert.equal(content[1].type, 'image_url');
  assert.equal(content[1].image_url.url, IMAGE);
});

test('scanLedgerImage calls OpenCode proxy with session header and deepseek model', async () => {
  const calls = [];
  const result = await scanLedgerImage(IMAGE, {
    settings: {
      keys: { opencode: 'proxy-token' },
      opencodeBase: 'http://127.0.0.1:9999/v1/'
    },
    now,
    fetchImpl: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) });
      return okResponse({
        choices: [{ message: { content: '{"entries":[{"name":"Mohan","kind":"credit","amount":80}]}' } }]
      });
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, 'opencode');
  assert.equal(calls[0].url, 'http://127.0.0.1:9999/v1/chat/completions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer proxy-token');
  assert.match(calls[0].init.headers['x-opencode-session'], /^ses_/);
  assert.equal(calls[0].body.model, 'deepseek-v4.1-flash');
  assert.equal(calls[0].body.max_tokens, 1800);
  const content = calls[0].body.messages[0].content;
  assert.equal(content[0].type, 'text');
  assert.equal(content[1].type, 'image_url');
  assert.equal(content[1].image_url.url, IMAGE);
});

test('scanLedgerImage tries the settings.intent vision provider first', async () => {
  const order = [];
  const result = await scanLedgerImage(IMAGE, {
    settings: {
      intent: 'openai',
      keys: { gemini: 'gem-test-key', openai: 'test-openai-key', opencode: 'proxy-token' }
    },
    now,
    fetchImpl: async (url) => {
      if (url.includes('googleapis')) order.push('gemini');
      else if (url.includes('openai.com')) order.push('openai');
      else order.push('opencode');
      return okResponse({
        choices: [{ message: { content: '{"entries":[]}' } }]
      });
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, 'openai');
  assert.deepEqual(order, ['openai']);
});

test('scanLedgerImage falls back to the next provider on bad_response', async () => {
  const order = [];
  const result = await scanLedgerImage(IMAGE, {
    settings: { keys: { gemini: 'gem-test-key', openai: 'test-openai-key' } },
    now,
    fetchImpl: async (url) => {
      if (url.includes('googleapis')) {
        order.push('gemini');
        return okResponse({ candidates: [{ content: { parts: [{ text: 'not json' }] } }] });
      }
      order.push('openai');
      return okResponse({
        choices: [{ message: { content: '```json\n[{"name":"Ramu","kind":"credit","amount":300}]\n```' } }]
      });
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.provider, 'openai');
  assert.equal(result.entries[0].name, 'Ramu');
  assert.deepEqual(order, ['gemini', 'openai']);
});

test('scanLedgerImage maps non-OK provider errors', async () => {
  const badKey = await scanLedgerImage(IMAGE, {
    settings: { keys: { gemini: 'gem-test-key', openai: 'test-openai-key' } },
    now,
    fetchImpl: async () => errResponse(401, 'bad key')
  });
  assert.equal(badKey.ok, false);
  assert.equal(badKey.error, 'bad_key');
  assert.equal(badKey.provider, 'gemini');

  const quota = await scanLedgerImage(IMAGE, {
    settings: { keys: { openai: 'test-openai-key' } },
    now,
    fetchImpl: async () => errResponse(429, 'slow down')
  });
  assert.equal(quota.error, 'quota');
  assert.equal(quota.provider, 'openai');

  const server = await scanLedgerImage(IMAGE, {
    settings: { keys: { openai: 'test-openai-key' } },
    now,
    fetchImpl: async () => errResponse(503, 'down')
  });
  assert.equal(server.error, 'server');

  const bad = await scanLedgerImage(IMAGE, {
    settings: { keys: { openai: 'test-openai-key' } },
    now,
    fetchImpl: async () => okResponse({ choices: [{ message: { content: '' } }] })
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'bad_response');
  assert.equal(bad.provider, 'openai');
});

test('scanLedgerImage times out and reports timeout', async () => {
  const result = await scanLedgerImage(IMAGE, {
    settings: { keys: { openai: 'test-openai-key' } },
    now,
    timeoutMs: 15,
    fetchImpl: async (url, init) => new Promise((resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        reject(error);
      });
    })
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'timeout');
  assert.equal(result.provider, 'openai');
});
