import { test } from 'node:test';
import assert from 'node:assert/strict';
import { utf8ToBase64, bridgeSaveText, downloadTextFile } from '../../app/downloads.js';

test('utf8ToBase64 encodes unicode and ASCII as UTF-8 base64', () => {
  assert.equal(utf8ToBase64('hello'), 'aGVsbG8=');
  assert.equal(utf8ToBase64('रामू ₹500'), Buffer.from('रामू ₹500', 'utf8').toString('base64'));
  assert.equal(utf8ToBase64(''), '');
});

test('bridgeSaveText calls AndroidBridge.saveText with base64 content', () => {
  const calls = [];
  const bridge = { saveText(name, mime, base64) { calls.push([name, mime, base64]); } };
  assert.equal(bridgeSaveText('report.csv', 'text/csv', 'a,b\n1,2', bridge), true);
  assert.deepEqual(calls, [['report.csv', 'text/csv', utf8ToBase64('a,b\n1,2')]]);
});

test('bridgeSaveText returns false without bridge or when bridge throws', () => {
  assert.equal(bridgeSaveText('x.txt', 'text/plain', 'x', null), false);
  const broken = { saveText() { throw new Error('nope'); } };
  assert.equal(bridgeSaveText('x.txt', 'text/plain', 'x', broken), false);
});

test('downloadTextFile prefers native bridge and skips browser fallback', () => {
  let fallbackCalls = 0;
  const calls = [];
  const bridge = { saveText(name, mime, base64) { calls.push([name, mime, base64]); } };
  const mode = downloadTextFile('hello', 'a.txt', 'text/plain', {
    bridge,
    fallback: () => { fallbackCalls += 1; return true; }
  });
  assert.equal(mode, 'bridge');
  assert.equal(fallbackCalls, 0);
  assert.deepEqual(calls, [['a.txt', 'text/plain', utf8ToBase64('hello')]]);
});

test('downloadTextFile falls back to browser download when bridge is absent', () => {
  const calls = [];
  const mode = downloadTextFile('data', 'bank.csv', 'text/csv;charset=utf-8', {
    bridge: null,
    fallback: (text, name, mime) => { calls.push([text, name, mime]); return true; }
  });
  assert.equal(mode, 'blob');
  assert.deepEqual(calls, [['data', 'bank.csv', 'text/csv;charset=utf-8']]);
});

test('downloadTextFile reports none when both bridge and fallback fail', () => {
  const brokenBridge = { saveText() { throw new Error('fail'); } };
  const mode = downloadTextFile('data', 'x.txt', 'text/plain', {
    bridge: brokenBridge,
    fallback: () => false
  });
  assert.equal(mode, 'none');
});
