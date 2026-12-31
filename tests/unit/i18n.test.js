import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANGS,
  DEFAULT_LANG,
  dictionaries,
  setLang,
  getLang,
  t,
  tf,
  has
} from '../../lib/i18n.js';

test('LANGS and default language are exported', () => {
  assert.deepEqual([...LANGS], ['hi', 'en']);
  assert.equal(DEFAULT_LANG, 'hi');
  assert.equal(getLang(), 'hi');
});

test('hi and en dictionaries have identical key sets', () => {
  const hiKeys = Object.keys(dictionaries.hi).sort();
  const enKeys = Object.keys(dictionaries.en).sort();
  assert.deepEqual(hiKeys, enKeys);
  assert.ok(hiKeys.length > 100);
  for (const key of hiKeys) {
    assert.equal(typeof dictionaries.hi[key], 'string', key);
    assert.equal(typeof dictionaries.en[key], 'string', key);
  }
});

test('core vocabulary keys exist', () => {
  const required = [
    'app.title', 'app.tagline',
    'nav.ledger', 'nav.reports', 'nav.type', 'nav.settings',
    'empty.customers.title', 'empty.customers.example',
    'customers.title', 'customers.search',
    'ledger.credit', 'ledger.payment', 'ledger.totalDue', 'ledger.due', 'ledger.advance',
    'buttons.save', 'buttons.create', 'buttons.close', 'buttons.undo', 'buttons.listen',
    'buttons.edit', 'buttons.share', 'buttons.call', 'buttons.delete', 'buttons.cancel',
    'buttons.confirm', 'buttons.retry', 'buttons.settings',
    'sheets.addCustomer.title', 'sheets.confirmDelete.title',
    'reports.period.today', 'reports.period.7d', 'reports.period.month', 'reports.period.all',
    'reports.sendReport', 'reports.duesList', 'reports.entries',
    'reports.sort.newest', 'reports.sort.oldest', 'reports.sort.largest',
    'settings.pages.voiceAi', 'settings.pages.behavior', 'settings.pages.reportsBank',
    'settings.pages.appearance', 'settings.pages.language', 'settings.pages.loginSecurity',
    'settings.pages.backup', 'settings.pages.privacy',
    'providers.openai', 'providers.gemini', 'providers.help',
    'errors.micNotAllowed', 'errors.noSpeech', 'errors.micFailed', 'errors.storage',
    'errors.provider', 'errors.noKey', 'errors.quota', 'errors.timeout',
    'bank.accountHolder', 'bank.upi', 'bank.credit', 'bank.debit',
    'scan.takePhoto', 'scan.choosePhoto', 'scan.reading',
    'auth.title', 'auth.enterPin', 'auth.password', 'auth.unlock'
  ];
  for (const key of required) {
    assert.equal(has(key), true, `missing key: ${key}`);
    assert.ok(t(key, 'hi').length > 0, `empty hi: ${key}`);
    assert.ok(t(key, 'en').length > 0, `empty en: ${key}`);
    assert.notEqual(t(key, 'hi'), key, `untranslated hi: ${key}`);
    assert.notEqual(t(key, 'en'), key, `untranslated en: ${key}`);
  }
});

test('t returns Hindi and English strings with fallback', () => {
  assert.equal(t('nav.ledger', 'hi'), 'खाता');
  assert.equal(t('nav.ledger', 'en'), 'Ledger');
  assert.equal(t('does.not.exist', 'en'), 'does.not.exist');
  assert.equal(has('does.not.exist'), false);
});

test('setLang/getLang switch language and reject unknown values', () => {
  assert.equal(setLang('en'), 'en');
  assert.equal(getLang(), 'en');
  assert.equal(t('nav.reports'), 'Reports');
  assert.equal(setLang('fr'), 'hi');
  assert.equal(getLang(), 'hi');
});

test('tf interpolates named tokens', () => {
  assert.equal(tf('scan.added', { count: 3 }, 'hi'), '3 एंट्रियाँ जोड़ी गईं');
  assert.equal(tf('scan.added', { count: 3 }, 'en'), '3 entries added');
  assert.equal(tf('scan.added', {}, 'en'), '{count} entries added');
  assert.equal(tf('backup.imported', { customers: 2, txns: 5 }, 'en'), 'Restored 2 customers and 5 entries');
});
