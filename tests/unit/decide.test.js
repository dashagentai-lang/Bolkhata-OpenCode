import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideAdd, normalizeAutomation, isProblemHint, MODES } from '../../app/decide.js';

test('normalizeAutomation falls back to manual', () => {
  assert.deepEqual([...MODES], ['manual', 'semi', 'auto']);
  assert.equal(normalizeAutomation('auto'), 'auto');
  assert.equal(normalizeAutomation('semi'), 'semi');
  assert.equal(normalizeAutomation('weird'), 'manual');
  assert.equal(normalizeAutomation(null), 'manual');
});

test('manual always confirms existing entries', () => {
  const result = decideAdd({ mode: 'manual', intent: 'add_credit', amount: 50 });
  assert.deepEqual(result, { action: 'confirm', reason: 'manual' });
  const pay = decideAdd({ mode: 'manual', intent: 'add_payment', amount: 50 });
  assert.equal(pay.action, 'confirm');
});

test('new customers always need explicit confirmation in every mode', () => {
  for (const mode of MODES) {
    for (const intent of ['add_credit', 'add_payment']) {
      const result = decideAdd({ mode, intent, amount: 50, isNewCustomer: true });
      assert.equal(result.action, 'confirm');
      assert.equal(result.reason, 'new_customer');
    }
  }
});

test('semi auto-saves small credit and any payment, confirms high-value credit', () => {
  assert.equal(decideAdd({ mode: 'semi', intent: 'add_credit', amount: 999 }).action, 'auto');
  assert.equal(decideAdd({ mode: 'semi', intent: 'add_credit', amount: 1000 }).action, 'confirm');
  assert.equal(decideAdd({ mode: 'semi', intent: 'add_credit', amount: 1000 }).reason, 'high_value');
  assert.equal(decideAdd({ mode: 'semi', intent: 'add_payment', amount: 5000 }).action, 'auto');
});

test('auto saves existing customers but hints and ambiguity force confirmation', () => {
  assert.equal(decideAdd({ mode: 'auto', intent: 'add_credit', amount: 5000 }).action, 'auto');
  assert.equal(decideAdd({ mode: 'auto', intent: 'add_payment', amount: 5000 }).action, 'auto');
  assert.equal(decideAdd({ mode: 'auto', intent: 'add_credit', amount: 100, hint: 'ambiguous_customer' }).action, 'confirm');
  assert.equal(decideAdd({ mode: 'auto', intent: 'add_credit', amount: 100, ambiguous: true }).action, 'confirm');
  assert.equal(decideAdd({ mode: 'auto', intent: 'add_credit', amount: 0 }).action, 'reject');
});

test('problem hints are classified', () => {
  for (const hint of ['missing_amount', 'invalid_amount', 'no_customer', 'no_such_customer', 'empty', 'unknown']) {
    assert.equal(isProblemHint(hint), true, hint);
  }
  assert.equal(isProblemHint('new_customer'), false);
  assert.equal(isProblemHint(undefined), false);
});
