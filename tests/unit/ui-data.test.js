import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  customerMatchesQuery,
  filterCustomers,
  sortCustomers,
  latestTxnMap,
  customerRowModel,
  customerInitial,
  sortEntries,
  runningBalances
} from '../../app/ui-data.js';

const customers = [
  { id: 'a', name: 'Ramesh', aliases: ['ramu', 'chhotu'], note: 'mistri', phone: '9876543210', balance: 500, lastActivityAt: 1000 },
  { id: 'b', name: 'Sunil', aliases: [], note: 'shop', phone: '9123456789', balance: -100, lastActivityAt: 3000 },
  { id: 'c', name: 'Anil', aliases: ['gamma'], note: '', phone: '', balance: 0, lastActivityAt: 2000 }
];

test('customerMatchesQuery searches name, alias, note and phone', () => {
  assert.equal(customerMatchesQuery(customers[0], 'ram'), true);
  assert.equal(customerMatchesQuery(customers[0], 'CHHOTU'), true);
  assert.equal(customerMatchesQuery(customers[0], 'mistri'), true);
  assert.equal(customerMatchesQuery(customers[0], '98765 43210'), true);
  assert.equal(customerMatchesQuery(customers[0], '9876543210'), true);
  assert.equal(customerMatchesQuery(customers[0], 'sunil'), false);
  assert.equal(customerMatchesQuery(customers[0], ''), true);
});

test('filterCustomers returns all when query is empty and matches subset otherwise', () => {
  assert.equal(filterCustomers(customers, '  ').length, 3);
  assert.deepEqual(filterCustomers(customers, 'anil').map((c) => c.id), ['c']);
  assert.equal(filterCustomers(customers, 'zzz').length, 0);
});

test('sortCustomers supports recent, name and balance', () => {
  assert.deepEqual(sortCustomers(customers, 'recent').map((c) => c.id), ['b', 'c', 'a']);
  assert.deepEqual(sortCustomers(customers, 'name').map((c) => c.id), ['c', 'a', 'b']);
  assert.deepEqual(sortCustomers(customers, 'balance').map((c) => c.id), ['a', 'c', 'b']);
  assert.deepEqual(sortCustomers(customers, 'weird').map((c) => c.id), ['b', 'c', 'a']);
});

test('latestTxnMap picks the newest transaction per customer', () => {
  const map = latestTxnMap([
    { id: 't1', customerId: 'a', at: 100, items: ['old'] },
    { id: 't2', customerId: 'a', at: 300, items: ['new'] },
    { id: 't3', customerId: 'b', at: 200 }
  ]);
  assert.equal(map.get('a').id, 't2');
  assert.equal(map.get('b').id, 't3');
});

test('customerRowModel formats due, advance and clear rows', () => {
  const latest = { items: ['chini', 'chawal'] };
  const due = customerRowModel(customers[0], latest, { now: 5000, lang: 'en' });
  assert.equal(due.initial, 'R');
  assert.equal(due.amountText, '₹500');
  assert.equal(due.amountClass, 'is-due');
  assert.equal(due.label, 'Due');
  assert.ok(due.subtitle.includes('chini, chawal'));

  const advance = customerRowModel(customers[1], null, { now: 5000, lang: 'hi' });
  assert.equal(advance.amountText, '₹100');
  assert.equal(advance.amountClass, 'is-advance');
  assert.equal(advance.label, 'अग्रिम');
  assert.ok(advance.subtitle.includes('+91 91234 56789'));

  const clear = customerRowModel(customers[2], null, { now: 5000, lang: 'en' });
  assert.equal(clear.amountText, '₹0');
  assert.equal(clear.amountClass, 'is-clear');
  assert.equal(clear.label, 'All settled');
  assert.equal(customerInitial('  '), '?');
});

test('sortEntries and runningBalances work on transaction lists', () => {
  const txns = [
    { id: 'x', at: 100, createdAt: 1, kind: 'credit', amount: 500 },
    { id: 'y', at: 300, createdAt: 2, kind: 'payment', amount: 200 },
    { id: 'z', at: 200, createdAt: 3, kind: 'credit', amount: 100 }
  ];
  assert.deepEqual(sortEntries(txns, 'newest').map((t) => t.id), ['y', 'z', 'x']);
  assert.deepEqual(sortEntries(txns, 'oldest').map((t) => t.id), ['x', 'z', 'y']);
  assert.deepEqual(sortEntries(txns, 'largest').map((t) => t.id), ['x', 'y', 'z']);

  const balances = runningBalances(txns);
  assert.equal(balances.x, 500);
  assert.equal(balances.z, 600);
  assert.equal(balances.y, 400);
});
