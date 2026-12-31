import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeText,
  tokenize,
  parseNumberWords,
  parseAmount,
  findAmount,
  contentTokens,
  CREDIT_WORDS,
  PAYMENT_WORDS,
  STOP_WORDS
} from '../../lib/intent/normalize.js';
import {
  matchCustomers,
  pickCustomer,
  resolveTurn,
  sanitizeAiCommand,
  AI_ALLOWED_INTENTS,
  HINTS
} from '../../lib/intent/resolve.js';

const roster = [
  { id: 'ramesh', name: 'Ramesh Kumar', aliases: ['Ramesh', 'Ramesh bhaiya'], note: 'kirana regular', balance: 1200, lastActivityAt: 5 },
  { id: 'sunil', name: 'Sunil', aliases: ['Sunil bhaiya'], note: 'electrician', balance: 300, lastActivityAt: 4 },
  { id: 'sita', name: 'Sita', aliases: ['Sita devi'], note: 'tailor', balance: 0, lastActivityAt: 3 }
];

const hindiRoster = [
  { id: 'h-ramesh', name: 'रमेश', aliases: ['रमेश कुमार'], note: '', balance: 100, lastActivityAt: 2 },
  { id: 'h-sita', name: 'सीता', aliases: [], note: '', balance: 50, lastActivityAt: 1 }
];

const rajuRoster = [
  { id: 'raju-mistri', name: 'Raju Verma', aliases: ['Raju'], note: 'mistri', balance: 500, lastActivityAt: 2 },
  { id: 'raju-electrician', name: 'Raju Gupta', aliases: ['Raju'], note: 'electrician', balance: 200, lastActivityAt: 1 }
];

const longerAliasRoster = [
  { id: 'short-raju', name: 'Raju', aliases: ['Raju'], note: '', balance: 100, lastActivityAt: 1 },
  { id: 'long-raju', name: 'Raju Bhaiya', aliases: ['Raju bhaiya'], note: '', balance: 200, lastActivityAt: 2 }
];

test('normalizeText lowercases, strips punctuation and keeps Devanagari and ₹', () => {
  assert.equal(normalizeText('  RAMESH,   ko ₹350!!  '), 'ramesh ko ₹350');
  assert.equal(normalizeText('रमेश को 500 उधार चीनी।'), 'रमेश को 500 उधार चीनी');
  assert.equal(normalizeText('1,20,000/-'), '120000');
  assert.equal(normalizeText('2.5K'), '2.5k');
  assert.equal(normalizeText(''), '');
  assert.equal(normalizeText(null), '');
});

test('tokenize returns normalized tokens without currency symbols', () => {
  assert.deepEqual(tokenize('Ramesh ko ₹350 udhaar!'), ['ramesh', 'ko', '350', 'udhaar']);
  assert.deepEqual(tokenize('रमेश को ५०० उधार'), ['रमेश', 'को', '५००', 'उधार']);
  assert.deepEqual(tokenize('   '), []);
});

test('parseAmount reads digits, Indian commas, k suffix, Devanagari digits and currency noise', () => {
  assert.equal(parseAmount('500'), 500);
  assert.equal(parseAmount('1,200'), 1200);
  assert.equal(parseAmount('1,20,000'), 120000);
  assert.equal(parseAmount('2.5k'), 2500);
  assert.equal(parseAmount('₹350'), 350);
  assert.equal(parseAmount('Rs. 750 rupaye'), 750);
  assert.equal(parseAmount('रुपये ५००'), 500);
  assert.equal(parseAmount('500 rupaye 50 paise'), 500);
  assert.equal(parseAmount('50 paise'), null);
  assert.equal(parseAmount('koi rakam nahi'), null);
});

test('parseAmount handles Hindi, Hinglish and English number words and multipliers', () => {
  assert.equal(parseAmount('paanch sau'), 500);
  assert.equal(parseAmount('dedh sau'), 150);
  assert.equal(parseAmount('dhai sau'), 250);
  assert.equal(parseAmount('sawa sau'), 125);
  assert.equal(parseAmount('paune do sau'), 175);
  assert.equal(parseAmount('teen sau pachas'), 350);
  assert.equal(parseAmount('pachees sau'), 2500);
  assert.equal(parseAmount('do hazaar paanch sau'), 2500);
  assert.equal(parseAmount('ek sau pachas'), 150);
  assert.equal(parseAmount('sau'), 100);
  assert.equal(parseAmount('no amount here'), null);
  assert.equal(parseNumberWords('paanch sau rupaye'), 500);
  assert.equal(parseNumberWords('do thousand five hundred'), 2500);
});

test('parseAmount supports digit and word combinations', () => {
  assert.equal(parseAmount('2 hazaar 500'), 2500);
  assert.equal(parseAmount('2 sau 50'), 250);
  assert.equal(parseAmount('3 lakh'), 300000);
  assert.equal(parseAmount('paanch sau 50'), 550);
  assert.equal(parseAmount('do sau'), 200);
});

test('parseAmount prefers strong amount over quantity numbers', () => {
  assert.equal(parseAmount('Ramesh ko do kilo chini udhaar 350 rupaye'), 350);
  assert.equal(parseAmount('Sita ko ek tel aur chini udhaar dedh sau'), 150);
});

test('findAmount reports offsets and raw text', () => {
  const found = findAmount('Ramesh ko ₹350 udhaar');
  assert.equal(found.amount, 350);
  assert.equal(found.raw, '₹350');
  assert.equal('Ramesh ko ₹350 udhaar'.slice(found.start, found.end), '₹350');
  assert.equal(findAmount('hello'), null);
});

test('contentTokens removes stop words and currency noise', () => {
  assert.deepEqual(contentTokens('Ramesh ko 500 rupaye udhaar chini'), ['ramesh', '500', 'udhaar', 'chini']);
  assert.equal(CREDIT_WORDS.has('udhaar'), true);
  assert.equal(PAYMENT_WORDS.has('jama'), true);
  assert.equal(STOP_WORDS.has('ko'), true);
  assert.equal(STOP_WORDS.has('रुपये'), true);
});

test('matchCustomers matches names, partial names, aliases and notes', () => {
  const matches = matchCustomers(tokenize('Ramesh Kumar ko 500 udhaar'), roster);
  assert.equal(matches[0].id, 'ramesh');
  assert.equal(matches[0].matchedBy, 'name');

  const alias = matchCustomers(tokenize('Ramesh ko 500'), roster);
  assert.equal(alias[0].id, 'ramesh');
  assert.equal(alias[0].matchedBy, 'alias');

  const note = matchCustomers(tokenize('electrician ko 100'), roster);
  assert.equal(note[0].id, 'sunil');
  assert.equal(note[0].matchedBy, 'note');

  const partial = matchCustomers(tokenize('Ramesh'), roster);
  assert.equal(partial[0].id, 'ramesh');
});

test('phonetic matching tolerates aa/ee/oo, v/w, z/j and doubled letters', () => {
  const localRoster = [
    { id: 'a', name: 'Ramesh', aliases: ['Raamesh'], note: '', balance: 0 },
    { id: 'b', name: 'Vijay', aliases: ['Wijay'], note: '', balance: 0 },
    { id: 'c', name: 'Sita', aliases: ['Seeta'], note: '', balance: 0 }
  ];
  assert.equal(resolveTurn('Raamesh ko 100 udhaar', localRoster).customerId, 'a');
  assert.equal(resolveTurn('Wijay ko 100 udhaar', localRoster).customerId, 'b');
  assert.equal(resolveTurn('Seeta ko 100 udhaar', localRoster).customerId, 'c');
});

test('resolveTurn add_credit with matched customer, amount and items', () => {
  const result = resolveTurn('Ramesh ko 500 udhaar chini', roster);
  assert.equal(result.command.intent, 'add_credit');
  assert.equal(result.customerId, 'ramesh');
  assert.equal(result.command.customerId, 'ramesh');
  assert.equal(result.command.customer_name, 'Ramesh Kumar');
  assert.equal(result.command.amount, 500);
  assert.deepEqual(result.command.items, ['chini']);
  assert.equal(result.matchedBy, 'alias');
  assert.equal(result.hint, undefined);
});

test('resolveTurn add_credit strips quantity and currency noise from items', () => {
  const result = resolveTurn('Ramesh ko do kilo chini udhaar 350 rupaye', roster);
  assert.equal(result.command.intent, 'add_credit');
  assert.equal(result.command.amount, 350);
  assert.deepEqual(result.command.items, ['chini']);
  assert.equal(result.customerId, 'ramesh');
});

test('resolveTurn add_credit keeps multiple items in order', () => {
  const result = resolveTurn('Sita ko ek tel aur chini udhaar dedh sau', roster);
  assert.equal(result.command.intent, 'add_credit');
  assert.equal(result.customerId, 'sita');
  assert.equal(result.command.amount, 150);
  assert.deepEqual(result.command.items, ['tel', 'chini']);
});

test('resolveTurn add_credit works with Devanagari text and matched Hindi roster', () => {
  const result = resolveTurn('रमेश को 500 उधार चीनी', hindiRoster);
  assert.equal(result.command.intent, 'add_credit');
  assert.equal(result.customerId, 'h-ramesh');
  assert.equal(result.command.customer_name, 'रमेश');
  assert.equal(result.command.amount, 500);
  assert.deepEqual(result.command.items, ['चीनी']);
  assert.equal(result.matchedBy, 'name');
});

test('resolveTurn new customer keeps spoken name and hints new_customer', () => {
  const result = resolveTurn('Mohan ko 200 udhaar chini', roster);
  assert.equal(result.command.intent, 'add_credit');
  assert.equal(result.customerId, null);
  assert.equal(result.command.customerId, null);
  assert.equal(result.command.customer_name, 'Mohan');
  assert.equal(result.command.amount, 200);
  assert.deepEqual(result.command.items, ['chini']);
  assert.equal(result.hint, 'new_customer');
});

test('resolveTurn defaults to add_credit for customer plus amount without payment verb', () => {
  const result = resolveTurn('Ramesh ko 400', roster);
  assert.equal(result.command.intent, 'add_credit');
  assert.equal(result.customerId, 'ramesh');
  assert.equal(result.command.amount, 400);
});

test('resolveTurn add_payment examples', () => {
  const a = resolveTurn('Ramesh se 200 jama', roster);
  assert.equal(a.command.intent, 'add_payment');
  assert.equal(a.customerId, 'ramesh');
  assert.equal(a.command.amount, 200);
  assert.deepEqual(a.command.items, []);

  const b = resolveTurn('Ramesh ne 200 diya', roster);
  assert.equal(b.command.intent, 'add_payment');
  assert.equal(b.customerId, 'ramesh');
  assert.equal(b.command.amount, 200);

  const c = resolveTurn('Ramesh ko 200 jama kiya', roster);
  assert.equal(c.command.intent, 'add_payment');
  assert.equal(c.customerId, 'ramesh');
  assert.equal(c.command.amount, 200);

  const d = resolveTurn('रमेश से 200 जमा', hindiRoster);
  assert.equal(d.command.intent, 'add_payment');
  assert.equal(d.customerId, 'h-ramesh');
  assert.equal(d.command.amount, 200);

  const e = resolveTurn('Ramesh se 200 mila', roster);
  assert.equal(e.command.intent, 'add_payment');
  assert.equal(e.command.amount, 200);
});

test('resolveTurn udhaar diya stays credit while diya alone is payment', () => {
  const credit = resolveTurn('Ramesh ko 500 udhaar diya', roster);
  assert.equal(credit.command.intent, 'add_credit');
  const payment = resolveTurn('Ramesh ne 500 diya', roster);
  assert.equal(payment.command.intent, 'add_payment');
});

test('resolveTurn lookup examples', () => {
  for (const phrase of ['Ramesh kitna baaki hai', 'Ramesh ka balance', 'kitna udhaar hai Ramesh par']) {
    const result = resolveTurn(phrase, roster);
    assert.equal(result.command.intent, 'lookup', phrase);
    assert.equal(result.customerId, 'ramesh', phrase);
    assert.equal(result.command.customer_name, 'Ramesh Kumar', phrase);
    assert.equal(result.hint, undefined, phrase);
  }
  const hindi = resolveTurn('रमेश का हिसाब', hindiRoster);
  assert.equal(hindi.command.intent, 'lookup');
  assert.equal(hindi.customerId, 'h-ramesh');
});

test('resolveTurn lookup reports no_such_customer and no_customer', () => {
  const missing = resolveTurn('Mohan ka balance', roster);
  assert.equal(missing.command.intent, 'lookup');
  assert.equal(missing.customerId, null);
  assert.equal(missing.command.customer_name, 'Mohan');
  assert.equal(missing.hint, 'no_such_customer');

  const none = resolveTurn('kitna baaki hai', roster);
  assert.equal(none.command.intent, 'lookup');
  assert.equal(none.hint, 'no_customer');
});

test('resolveTurn report detects periods with today as default', () => {
  assert.deepEqual(resolveTurn('aaj ka hisaab', roster).command, { intent: 'report', period: 'today' });
  assert.deepEqual(resolveTurn('report dikhao', roster).command, { intent: 'report', period: 'today' });
  assert.deepEqual(resolveTurn('is hafte ka report', roster).command, { intent: 'report', period: '7d' });
  assert.deepEqual(resolveTurn('7 din ka report', roster).command, { intent: 'report', period: '7d' });
  assert.deepEqual(resolveTurn('is mahine ka report', roster).command, { intent: 'report', period: 'month' });
  assert.deepEqual(resolveTurn('all time report', roster).command, { intent: 'report', period: 'all' });
});

test('resolveTurn dues, undo, help, empty and gibberish', () => {
  for (const phrase of ['kis kis se lena hai', 'kaun kaun baaki hai', 'dues list', 'बाकी की लिस्ट']) {
    assert.equal(resolveTurn(phrase, roster).command.intent, 'dues', phrase);
  }
  for (const phrase of ['undo', 'pichhli entry hatao', 'galti ho gayi, wapas karo', 'last entry delete']) {
    assert.equal(resolveTurn(phrase, roster).command.intent, 'undo', phrase);
  }
  for (const phrase of ['help', 'kya bol sakta hoon', 'madad']) {
    assert.equal(resolveTurn(phrase, roster).command.intent, 'help', phrase);
  }
  for (const phrase of ['', '   ']) {
    const result = resolveTurn(phrase, roster);
    assert.equal(result.command.intent, 'unknown');
    assert.equal(result.hint, 'empty');
  }
  const gibberish = resolveTurn('hello bhai kaise ho', roster);
  assert.equal(gibberish.command.intent, 'unknown');
  assert.equal(gibberish.hint, 'unknown');
});

test('resolveTurn refuses two customers in one sentence', () => {
  const result = resolveTurn('Ramesh aur Sunil ko 100 udhaar', roster);
  assert.equal(result.command.intent, 'clarify');
  assert.equal(result.hint, 'two_customers');
  assert.deepEqual(result.candidates.map((c) => c.id).sort(), ['ramesh', 'sunil']);
});

test('resolveTurn missing amount, invalid amount and no customer are explicit', () => {
  const missing = resolveTurn('Ramesh ko udhaar chini', roster);
  assert.equal(missing.command.intent, 'add_credit');
  assert.equal(missing.hint, 'missing_amount');
  assert.equal(missing.command.amount, undefined);
  assert.deepEqual(missing.command.items, ['chini']);

  const invalid = resolveTurn('Ramesh ko 0 udhaar', roster);
  assert.equal(invalid.command.intent, 'add_credit');
  assert.equal(invalid.hint, 'invalid_amount');
  assert.equal(invalid.command.amount, undefined);

  const noCustomer = resolveTurn('500 udhaar chini', roster);
  assert.equal(noCustomer.command.intent, 'add_credit');
  assert.equal(noCustomer.hint, 'no_customer');
  assert.equal(noCustomer.command.amount, 500);
  assert.deepEqual(noCustomer.command.items, ['chini']);
});

test('shared nickname is ambiguous without disambiguator', () => {
  const result = resolveTurn('Raju ko 100 udhaar', rajuRoster);
  assert.equal(result.command.intent, 'clarify');
  assert.equal(result.hint, 'ambiguous_customer');
  assert.deepEqual(result.candidates.map((c) => c.id).sort(), ['raju-electrician', 'raju-mistri']);
});

test('note disambiguates shared nickname and matchedBy reports note when note-only', () => {
  const withNote = resolveTurn('Raju mistri ko 100 udhaar', rajuRoster);
  assert.equal(withNote.command.intent, 'add_credit');
  assert.equal(withNote.customerId, 'raju-mistri');
  assert.equal(withNote.command.amount, 100);

  const noteOnly = resolveTurn('mistri ka balance', rajuRoster);
  assert.equal(noteOnly.command.intent, 'lookup');
  assert.equal(noteOnly.customerId, 'raju-mistri');
  assert.equal(noteOnly.matchedBy, 'note');
});

test('longer multi-word alias beats shorter alias when the longer alias is spoken', () => {
  const result = resolveTurn('Raju bhaiya ko 100 udhaar', longerAliasRoster);
  assert.equal(result.command.intent, 'add_credit');
  assert.equal(result.customerId, 'long-raju');
  const short = resolveTurn('Raju ko 100 udhaar', longerAliasRoster);
  assert.equal(short.customerId, 'short-raju');
});

test('pickCustomer returns matched, ambiguous and none shapes', () => {
  const one = pickCustomer(matchCustomers(tokenize('Ramesh ko 500'), roster));
  assert.equal(one.status, 'matched');
  assert.equal(one.customer.id, 'ramesh');
  const none = pickCustomer([]);
  assert.equal(none.status, 'none');
  assert.equal(none.customer, null);
  const ambiguous = pickCustomer(matchCustomers(tokenize('Raju ko 100'), rajuRoster));
  assert.equal(ambiguous.status, 'ambiguous');
  assert.equal(ambiguous.hint, 'ambiguous_customer');
});

test('sanitizeAiCommand accepts valid commands and resolves unique customers', () => {
  const credit = sanitizeAiCommand({
    intent: 'add_credit',
    customer_name: 'Ramesh',
    amount: 350,
    items: ['chini', 'tel']
  }, roster);
  assert.equal(credit.ok, true);
  assert.equal(credit.command.intent, 'add_credit');
  assert.equal(credit.command.customerId, 'ramesh');
  assert.equal(credit.command.customer_name, 'Ramesh Kumar');
  assert.equal(credit.command.amount, 350);
  assert.deepEqual(credit.command.items, ['chini', 'tel']);

  const payment = sanitizeAiCommand({
    intent: 'add_payment',
    customer_name: 'Sunil bhaiya',
    amount: 200
  }, roster);
  assert.equal(payment.ok, true);
  assert.equal(payment.command.customerId, 'sunil');
  assert.equal(payment.command.amount, 200);

  const report = sanitizeAiCommand({ intent: 'report', period: 'month' }, roster);
  assert.deepEqual(report, { ok: true, command: { intent: 'report', period: 'month' } });

  const reportDefault = sanitizeAiCommand({ intent: 'report' }, roster);
  assert.equal(reportDefault.command.period, 'today');

  const dues = sanitizeAiCommand({ intent: 'dues' }, roster);
  assert.deepEqual(dues, { ok: true, command: { intent: 'dues' } });
});

test('sanitizeAiCommand rejects invalid intents, amounts, items, periods and ambiguity', () => {
  assert.equal(sanitizeAiCommand(null, roster).ok, false);
  assert.equal(sanitizeAiCommand({ intent: 'delete_everything' }, roster).ok, false);

  for (const amount of [0, -5, 1000001, NaN, Infinity, '500', null]) {
    const result = sanitizeAiCommand({ intent: 'add_credit', customer_name: 'Ramesh', amount }, roster);
    assert.equal(result.ok, false, String(amount));
    assert.equal(result.hint, 'invalid_amount');
  }

  const noCustomer = sanitizeAiCommand({ intent: 'add_credit', amount: 500 }, roster);
  assert.equal(noCustomer.ok, false);
  assert.equal(noCustomer.hint, 'no_customer');

  const badItems = sanitizeAiCommand({
    intent: 'add_credit',
    customer_name: 'Ramesh',
    amount: 500,
    items: 'chini'
  }, roster);
  assert.equal(badItems.ok, false);
  assert.equal(badItems.hint, 'invalid_items');

  const longItem = sanitizeAiCommand({
    intent: 'add_credit',
    customer_name: 'Ramesh',
    amount: 500,
    items: ['x'.repeat(60)]
  }, roster);
  assert.equal(longItem.ok, false);

  const badPeriod = sanitizeAiCommand({ intent: 'report', period: 'year' }, roster);
  assert.equal(badPeriod.ok, false);
  assert.equal(badPeriod.hint, 'invalid_period');

  const ambiguous = sanitizeAiCommand({
    intent: 'add_credit',
    customer_name: 'Raju',
    amount: 100
  }, rajuRoster);
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.hint, 'ambiguous_customer');

  const newCustomer = sanitizeAiCommand({
    intent: 'add_credit',
    customer_name: 'Mohan',
    amount: 100
  }, roster);
  assert.equal(newCustomer.ok, true);
  assert.equal(newCustomer.command.customerId, null);
  assert.equal(newCustomer.command.customer_name, 'Mohan');
  assert.equal(newCustomer.command.items.length, 0);
});

test('AI_ALLOWED_INTENTS and HINTS expose safety metadata', () => {
  assert.equal(AI_ALLOWED_INTENTS.includes('add_credit'), true);
  assert.equal(AI_ALLOWED_INTENTS.includes('delete'), false);
  assert.equal(typeof HINTS.ambiguous_customer, 'string');
  assert.equal(typeof HINTS.missing_amount, 'string');
});
