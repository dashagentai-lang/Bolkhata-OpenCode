import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDateInput,
  defaultBankRange,
  dateText,
  buildBankStatement,
  bankStatementCsv,
  bankStatementHtml
} from '../../lib/bankreport.js';

const day = (y, m, d, h = 10) => new Date(y, m - 1, d, h, 0).getTime();

test('parseDateInput returns local midnight or null for invalid dates', () => {
  assert.equal(parseDateInput('2026-06-01'), new Date(2026, 5, 1).getTime());
  assert.equal(parseDateInput('2024-02-29'), new Date(2024, 1, 29).getTime());
  assert.equal(parseDateInput('2026-02-30'), null);
  assert.equal(parseDateInput('2026-13-01'), null);
  assert.equal(parseDateInput('2026-00-10'), null);
  assert.equal(parseDateInput('2026-6-1'), null);
  assert.equal(parseDateInput('01-06-2026'), null);
  assert.equal(parseDateInput(''), null);
  assert.equal(parseDateInput(null), null);
  assert.equal(parseDateInput(undefined), null);
});

test('defaultBankRange covers first of month through today', () => {
  assert.deepEqual(defaultBankRange(new Date(2026, 11, 31, 12).getTime()), {
    from: '2026-12-01',
    to: '2026-12-31'
  });
  assert.deepEqual(defaultBankRange(new Date(2026, 0, 5, 8).getTime()), {
    from: '2026-01-01',
    to: '2026-01-05'
  });
  assert.deepEqual(defaultBankRange(new Date(2026, 1, 28).getTime()), {
    from: '2026-02-01',
    to: '2026-02-28'
  });
});

test('dateText formats DD-MM-YYYY and tolerates invalid values', () => {
  assert.equal(dateText(new Date(2026, 5, 5, 15).getTime()), '05-06-2026');
  assert.equal(dateText(new Date(2026, 11, 31, 23).getTime()), '31-12-2026');
  assert.equal(dateText('not-a-date'), '');
});

const customers = [
  { id: 'c1', name: 'Ramu' },
  { id: 'c2', name: 'Shyam' },
  { id: 'c3', name: 'Mohan' },
  { id: 'c4', name: 'Sita' }
];

const txns = [
  { id: 't1', customerId: 'c1', kind: 'credit', amount: 500, items: [], note: '', at: day(2026, 5, 20), createdAt: 1 },
  { id: 't2', customerId: 'c2', kind: 'credit', amount: 300, items: [], note: '', at: day(2026, 5, 21), createdAt: 2 },
  { id: 't3', customerId: 'c4', kind: 'payment', amount: 200, items: [], note: '', at: day(2026, 5, 22), createdAt: 3 },
  { id: 't4', customerId: 'c1', kind: 'credit', amount: 200, items: ['atta'], note: 'weekly', at: day(2026, 6, 5), createdAt: 4 },
  { id: 't5', customerId: 'c1', kind: 'payment', amount: 100, items: [], note: '', at: day(2026, 6, 10), createdAt: 5 },
  { id: 't6', customerId: 'c2', kind: 'payment', amount: 300, items: [], note: '', at: day(2026, 6, 15), createdAt: 6 },
  { id: 't7', customerId: 'c3', kind: 'credit', amount: 400, items: ['chini'], note: 'bag', at: day(2026, 6, 20), createdAt: 7 },
  { id: 't8', customerId: 'c3', kind: 'credit', amount: 100, items: [], note: '', at: day(2026, 7, 1), createdAt: 8 }
];

test('buildBankStatement computes opening, movement, rows and closing dues', () => {
  const now = day(2026, 7, 2);
  const data = buildBankStatement({
    customers,
    txns,
    from: '2026-06-01',
    to: '2026-06-30',
    now
  });

  assert.equal(data.from, '2026-06-01');
  assert.equal(data.to, '2026-06-30');
  assert.equal(data.generatedAt, now);
  assert.deepEqual(data.summary, {
    openingOutstanding: 600,
    creditGiven: 600,
    paymentsReceived: 400,
    netMovement: 200,
    closingOutstanding: 800,
    entryCount: 4
  });

  assert.deepEqual(data.rows.map((row) => row.at), [day(2026, 6, 5), day(2026, 6, 10), day(2026, 6, 15), day(2026, 6, 20)]);
  assert.equal(data.rows[0].customer, 'Ramu');
  assert.equal(data.rows[0].kind, 'credit');
  assert.equal(data.rows[0].type, 'Credit given (Udhaar)');
  assert.equal(data.rows[0].dateText, '05-06-2026');
  assert.equal(data.rows[0].amount, 200);
  assert.equal(data.rows[0].items, 'atta · weekly');
  assert.equal(data.rows[1].type, 'Payment received (Jama)');
  assert.equal(data.rows[1].kind, 'payment');
  assert.equal(data.rows[3].customer, 'Mohan');
  assert.equal(data.rows[3].items, 'chini · bag');

  assert.deepEqual(data.dues, [
    { name: 'Ramu', balance: 600 },
    { name: 'Mohan', balance: 400 }
  ]);
});

test('buildBankStatement handles empty data and single-day ranges', () => {
  const empty = buildBankStatement({ customers: [], txns: [], from: '2026-06-01', to: '2026-06-30' });
  assert.deepEqual(empty.summary, {
    openingOutstanding: 0,
    creditGiven: 0,
    paymentsReceived: 0,
    netMovement: 0,
    closingOutstanding: 0,
    entryCount: 0
  });
  assert.deepEqual(empty.rows, []);
  assert.deepEqual(empty.dues, []);

  const single = buildBankStatement({
    customers,
    txns,
    from: '2026-06-20',
    to: '2026-06-20'
  });
  assert.equal(single.summary.entryCount, 1);
  assert.equal(single.summary.openingOutstanding, 600 + 200 - 100 - 300);
  assert.equal(single.summary.closingOutstanding, single.summary.openingOutstanding + 400);
  assert.equal(single.rows[0].customer, 'Mohan');
});

test('bankStatementCsv has CRLF summary, exact entries header and quoting', () => {
  const trickyCustomers = [
    { id: 'c1', name: 'Ramu "Bhai", Sons' },
    { id: 'c2', name: 'रामू' }
  ];
  const trickyTxns = [
    {
      id: 't1',
      customerId: 'c1',
      kind: 'credit',
      amount: 1200,
      items: ['atta, chawal', 'tea'],
      note: 'line1\nline2',
      at: day(2026, 6, 5),
      createdAt: 1
    },
    {
      id: 't2',
      customerId: 'c2',
      kind: 'payment',
      amount: 500,
      items: [],
      note: '',
      at: day(2026, 6, 6),
      createdAt: 2
    }
  ];
  const data = buildBankStatement({
    customers: trickyCustomers,
    txns: trickyTxns,
    from: '2026-06-01',
    to: '2026-06-30',
    now: day(2026, 6, 30)
  });
  const csv = bankStatementCsv(data, { now: day(2026, 6, 30) });

  assert.ok(csv.startsWith('Bol Khata — Bank Cashflow Statement\r\n'));
  assert.ok(csv.includes('Date,Customer,Type,Items / note,Amount (INR)\r\n'));
  assert.ok(csv.includes('Opening outstanding,₹0\r\n'));
  assert.ok(csv.includes('Credit given (Udhaar),"₹1,200"\r\n'));
  assert.ok(csv.includes('Payments received (Jama),₹500\r\n'));
  assert.ok(csv.includes('Closing outstanding,₹700\r\n'));
  assert.ok(csv.includes('"Ramu ""Bhai"", Sons"'));
  assert.ok(csv.includes('"atta, chawal · tea · line1\nline2"'));
  assert.ok(csv.includes('रामू'));
  assert.ok(csv.includes('Customer dues (closing)\r\n'));
  assert.ok(csv.includes('Customer,Balance (INR)\r\n'));
  assert.ok(csv.endsWith('\r\n'));
  const crlfLines = csv.split('\r\n').filter(Boolean);
  assert.ok(crlfLines.every((line) => line.length > 0));
});

test('bankStatementHtml is complete, escaped, printable and uses rupee formatting', () => {
  const evilCustomers = [
    { id: 'c1', name: '<script>alert("x")</script> & Sons' }
  ];
  const evilTxns = [
    {
      id: 't1',
      customerId: 'c1',
      kind: 'credit',
      amount: 1200,
      items: ['<b>atta</b>'],
      note: '"quoted"',
      at: day(2026, 6, 5),
      createdAt: 1
    }
  ];
  const data = buildBankStatement({
    customers: evilCustomers,
    txns: evilTxns,
    from: '2026-06-01',
    to: '2026-06-30',
    now: day(2026, 6, 30)
  });
  const html = bankStatementHtml(data, { now: day(2026, 6, 30) });

  assert.ok(html.startsWith('<!doctype html>'));
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<title>Bol Khata — Credit &amp; Cashflow Statement<\/title>/);
  assert.match(html, /Bol Khata/);
  assert.match(html, /Credit &amp; Cashflow Statement/);
  assert.match(html, /Period: 01-06-2026 to 30-06-2026/);
  assert.match(html, /Generated: 30-06-2026/);
  assert.match(html, /@media print/);
  assert.match(html, /size: A4/);
  assert.match(html, /₹1,200/);
  assert.match(html, /Prepared from the shopkeeper's own ledger\. For loan\/verification purposes\./);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Sons'));
  assert.ok(html.includes('&lt;b&gt;atta&lt;/b&gt;'));
  assert.ok(html.includes('&quot;quoted&quot;'));
  assert.ok(!html.includes('<b>atta</b>'));
});
