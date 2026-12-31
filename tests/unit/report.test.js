import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  periodTxns,
  totals,
  reportText,
  duesText,
  statementText,
  whatsappLink,
  telegramLink
} from '../../lib/report.js';

const now = new Date(2026, 11, 31, 12, 0).getTime();
const day = (d, h = 10) => new Date(2026, 11, d, h, 0).getTime();

const customers = [
  { id: 'c1', name: 'Ramu', aliases: [], note: '', phone: '9876543210' },
  { id: 'c2', name: 'Shyam', aliases: [], note: '', phone: '' },
  { id: 'c3', name: 'Mohan', aliases: [], note: '', phone: '' }
];

const txns = [
  { id: 't1', customerId: 'c1', kind: 'credit', amount: 500, items: ['atta'], note: '', at: day(31), source: 'typed', createdAt: day(31) },
  { id: 't2', customerId: 'c1', kind: 'payment', amount: 200, items: [], note: '', at: day(30), source: 'typed', createdAt: day(30) },
  { id: 't3', customerId: 'c2', kind: 'credit', amount: 300, items: [], note: '', at: day(1), source: 'typed', createdAt: day(1) },
  { id: 't4', customerId: 'c3', kind: 'payment', amount: 400, items: [], note: '', at: new Date(2026, 10, 30).getTime(), source: 'typed', createdAt: new Date(2026, 10, 30).getTime() }
];

test('periodTxns filters local calendar periods and sorts newest first', () => {
  assert.deepEqual(periodTxns(txns, 'today', now).map((txn) => txn.id), ['t1']);
  assert.deepEqual(periodTxns(txns, '7d', now).map((txn) => txn.id), ['t1', 't2']);
  assert.deepEqual(periodTxns(txns, 'month', now).map((txn) => txn.id), ['t1', 't2', 't3']);
  assert.deepEqual(periodTxns(txns, 'all', now).map((txn) => txn.id), ['t1', 't2', 't3', 't4']);
});

test('totals sums credit, payment, net and count', () => {
  assert.deepEqual(totals(periodTxns(txns, 'month', now)), {
    credit: 800,
    payment: 200,
    net: 600,
    count: 3
  });
  assert.deepEqual(totals([]), { credit: 0, payment: 0, net: 0, count: 0 });
});

test('reportText includes period totals, entries and top dues', () => {
  const text = reportText({ customers, txns, period: 'month', lang: 'en', now });
  assert.match(text, /Reports/);
  assert.match(text, /This month/);
  assert.match(text, /Total credit: ₹800/);
  assert.match(text, /Total payments: ₹200/);
  assert.match(text, /Net: ₹600/);
  assert.match(text, /Ramu/);
  assert.match(text, /Shyam/);
  assert.match(text, /Top dues/);
  assert.match(text, /Ramu — ₹300/);
  assert.match(text, /Shyam — ₹300/);
});

test('reportText works in Hindi', () => {
  const text = reportText({ customers, txns, period: 'today', lang: 'hi', now });
  assert.match(text, /रिपोर्ट · आज/);
  assert.match(text, /कुल उधार: ₹500/);
  assert.match(text, /Ramu/);
});

test('duesText lists dues and clearly marks advances', () => {
  const text = duesText({ customers, txns, lang: 'en' });
  assert.match(text, /Dues list/);
  assert.match(text, /Ramu — ₹300/);
  assert.match(text, /Shyam — ₹300/);
  assert.match(text, /Mohan — ₹400 \(Advance\)/);
  assert.match(text, /Total to collect: ₹600/);
});

test('duesText reports no dues when settled', () => {
  const text = duesText({ customers: [customers[1]], txns: [], lang: 'en' });
  assert.match(text, /No dues pending/);
});

test('statementText lists entries with closing balance', () => {
  const text = statementText(customers[0], txns, 'en');
  assert.match(text, /Statement — Ramu/);
  assert.match(text, /Payment ₹200/);
  assert.match(text, /Credit ₹500/);
  assert.match(text, /Closing balance: ₹300 \(Due\)/);
});

test('statementText handles advance closing balance', () => {
  const text = statementText(customers[2], txns, 'en');
  assert.match(text, /Closing balance: ₹400 \(Advance\)/);
});

test('whatsappLink and telegramLink encode text', () => {
  const wa = whatsappLink('+91 98765 43210', 'Hello Ramu');
  assert.equal(wa, `https://wa.me/919876543210?text=${encodeURIComponent('Hello Ramu')}`);
  assert.equal(whatsappLink('', 'x'), '');
  const tg = telegramLink('रिपोर्ट');
  assert.equal(tg, `https://t.me/share/url?url=${encodeURIComponent('रिपोर्ट')}`);
});
