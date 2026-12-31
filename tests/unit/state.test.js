import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { __resetMemory, loadLedger } from '../../lib/db/repository.js';
import { setLang } from '../../lib/i18n.js';
import {
  state,
  initState,
  uuid,
  roster,
  findCustomer,
  findCustomerById,
  customerBalance,
  customerTxns,
  totalPending,
  summaryToday,
  createCustomer,
  updateCustomer,
  applyCommand,
  undoLast,
  importEntries,
  setLangPersisted,
  setSortPersisted,
  reminderMessage
} from '../../app/state.js';

beforeEach(async () => {
  __resetMemory();
  state.customers = [];
  state.txns = [];
  state.ready = false;
  state.sort = 'recent';
  state.lang = 'hi';
  setLang('hi');
  await initState();
});

test('uuid returns unique non-empty ids', () => {
  const a = uuid();
  const b = uuid();
  assert.ok(a);
  assert.ok(b);
  assert.notEqual(a, b);
});

test('initState marks state ready with defaults', () => {
  assert.equal(state.ready, true);
  assert.equal(state.lang, 'hi');
  assert.equal(state.sort, 'recent');
  assert.deepEqual(state.customers, []);
  assert.deepEqual(state.txns, []);
});

test('createCustomer validates name, dedupes aliases and finds by alias', async () => {
  await assert.rejects(() => createCustomer({ name: '   ' }));
  const customer = await createCustomer({
    name: 'Ramu',
    aliases: ['ramu bhai', 'Ramu Bhai', '  ', 'raamu'],
    note: 'shop regular',
    phone: '+91 98765 43210'
  });
  assert.equal(customer.name, 'Ramu');
  assert.deepEqual(customer.aliases, ['ramu bhai', 'raamu']);
  assert.equal(customer.phone, '9876543210');
  assert.ok(customer.createdAt > 0);
  assert.equal(findCustomer('  RAMU   BHAI '), customer);
  assert.equal(findCustomer('Ramu'), customer);
  assert.equal(findCustomerById(customer.id), customer);
  assert.equal(findCustomer('nobody'), null);
  const stored = await loadLedger();
  assert.equal(stored.customers.length, 1);
});

test('applyCommand creates customer and posts credit and payment', async () => {
  const first = await applyCommand({
    intent: 'add_credit',
    customer_name: 'Ramu',
    amount: 500,
    items: ['atta', 'chawal'],
    note: 'weekly',
    source: 'voice'
  });
  assert.equal(first.newCustomer, true);
  assert.equal(first.customer.name, 'Ramu');
  assert.equal(first.txn.kind, 'credit');
  assert.equal(first.txn.amount, 500);
  assert.deepEqual(first.txn.items, ['atta', 'chawal']);
  assert.equal(first.txn.source, 'voice');

  const second = await applyCommand({
    intent: 'add_payment',
    customerId: first.customer.id,
    customer_name: 'ignored',
    amount: 200,
    source: 'typed'
  });
  assert.equal(second.newCustomer, false);
  assert.equal(second.customer.id, first.customer.id);
  assert.equal(second.txn.kind, 'payment');

  assert.equal(customerBalance(first.customer.id), 300);
  assert.equal(totalPending(), 300);
  assert.equal(customerTxns(first.customer.id).length, 2);
  assert.equal(customerTxns(first.customer.id)[0].id, second.txn.id);
  assert.equal(roster()[0].balance, 300);
  assert.ok(roster()[0].lastActivityAt > 0);

  const stored = await loadLedger();
  assert.equal(stored.txns.length, 2);
});

test('applyCommand rejects invalid amounts and intents', async () => {
  await assert.rejects(() => applyCommand({ intent: 'add_credit', customer_name: 'Ramu', amount: 0 }));
  await assert.rejects(() => applyCommand({ intent: 'add_credit', customer_name: 'Ramu', amount: -5 }));
  await assert.rejects(() => applyCommand({ intent: 'unknown', customer_name: 'Ramu', amount: 5 }));
  await assert.rejects(() => applyCommand({ intent: 'add_credit', customer_name: '', amount: 5 }));
});

test('summaryToday uses the local calendar day and totalPending ignores advances', async () => {
  const today = new Date(2026, 11, 31, 12, 0).getTime();
  const yesterday = new Date(2026, 11, 30, 12, 0).getTime();
  await applyCommand({ intent: 'add_credit', customer_name: 'Ramu', amount: 500, at: today });
  await applyCommand({ intent: 'add_payment', customer_name: 'Ramu', amount: 100, at: today });
  await applyCommand({ intent: 'add_credit', customer_name: 'Shyam', amount: 300, at: yesterday });
  await applyCommand({ intent: 'add_payment', customer_name: 'Shyam', amount: 400, at: yesterday });

  assert.deepEqual(summaryToday(today), { credit: 500, payment: 100 });
  assert.equal(totalPending(), 400);
  assert.equal(customerBalance(findCustomer('Shyam').id), -100);
});

test('undoLast removes the newest transaction from state and repository', async () => {
  const older = await applyCommand({
    intent: 'add_credit',
    customer_name: 'Ramu',
    amount: 100,
    at: new Date(2026, 11, 30).getTime()
  });
  const newer = await applyCommand({
    intent: 'add_credit',
    customer_name: 'Ramu',
    amount: 200,
    at: new Date(2026, 11, 31).getTime()
  });
  const removed = await undoLast();
  assert.equal(removed.id, newer.txn.id);
  assert.equal(state.txns.length, 1);
  assert.equal(state.txns[0].id, older.txn.id);
  const stored = await loadLedger();
  assert.equal(stored.txns.length, 1);
  assert.equal(await undoLast(), older.txn);
  assert.equal(await undoLast(), null);
});

test('importEntries matches existing customers, creates new ones and persists', async () => {
  const ramu = await createCustomer({ name: 'Ramu', aliases: ['ramu bhai'] });
  const result = await importEntries([
    { name: 'ramu bhai', kind: 'credit', amount: 250, items: ['cheeni'], at: 1000 },
    { name: 'Shyam', kind: 'credit', amount: 400, at: 2000 },
    { name: 'Shyam', kind: 'payment', amount: 150, at: 3000 },
    { name: 'Bad', kind: 'credit', amount: -1 },
    { name: '', kind: 'payment', amount: 10 }
  ]);
  assert.deepEqual(result, { added: 3, newCustomers: 1 });
  assert.equal(findCustomer('Shyam') !== null, true);
  assert.equal(customerBalance(ramu.id), 250);
  const shyam = findCustomer('Shyam');
  assert.equal(customerBalance(shyam.id), 250);
  const shyamTxns = customerTxns(shyam.id);
  assert.equal(shyamTxns.length, 2);
  assert.equal(shyamTxns.every((txn) => txn.source === 'paper'), true);
});

test('updateCustomer updates fields, normalizes phone and persists', async () => {
  const customer = await createCustomer({ name: 'Ramu' });
  const updated = await updateCustomer(customer.id, {
    name: 'Ramesh',
    aliases: ['ramu', 'Ramu'],
    note: 'new note',
    phone: '09876543210'
  });
  assert.equal(updated.name, 'Ramesh');
  assert.deepEqual(updated.aliases, ['ramu']);
  assert.equal(updated.note, 'new note');
  assert.equal(updated.phone, '9876543210');
  assert.equal(findCustomer('ramu').id, customer.id);
  assert.equal(await updateCustomer('missing', { name: 'X' }), null);
  const stored = await loadLedger();
  assert.equal(stored.customers[0].name, 'Ramesh');
});

test('setLangPersisted and setSortPersisted update in-memory state', () => {
  assert.equal(setLangPersisted('en'), 'en');
  assert.equal(state.lang, 'en');
  assert.equal(setLangPersisted('xx'), 'hi');
  assert.equal(setSortPersisted('largest'), 'largest');
  assert.equal(state.sort, 'largest');
  assert.equal(setSortPersisted('weird'), 'recent');
});

test('reminderMessage includes customer name and formatted due amount', async () => {
  const { customer } = await applyCommand({
    intent: 'add_credit',
    customer_name: 'Ramu',
    amount: 120000
  });
  const hindi = reminderMessage(customer, 'hi');
  assert.match(hindi, /Ramu/);
  assert.match(hindi, /₹1,20,000/);
  const english = reminderMessage(customer, 'en');
  assert.match(english, /Ramu/);
  assert.match(english, /₹1,20,000/);
});
