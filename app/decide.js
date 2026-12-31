export const MODES = Object.freeze(['manual', 'semi', 'auto']);

export const PROBLEM_HINTS = Object.freeze([
  'missing_amount',
  'invalid_amount',
  'no_customer',
  'no_such_customer',
  'empty',
  'unknown'
]);

export function normalizeAutomation(value) {
  const next = String(value ?? '').trim().toLowerCase();
  return MODES.includes(next) ? next : 'manual';
}

export function isProblemHint(hint) {
  return typeof hint === 'string' && PROBLEM_HINTS.includes(hint);
}

export function decideAdd({
  mode = 'manual',
  intent = 'add_credit',
  amount = 0,
  isNewCustomer = false,
  hint = null,
  ambiguous = false
} = {}) {
  const safeMode = normalizeAutomation(mode);
  const value = Number(amount);
  const kind = intent === 'add_payment' ? 'payment' : 'credit';

  if (isNewCustomer) return { action: 'confirm', reason: 'new_customer' };
  if (ambiguous) return { action: 'confirm', reason: 'ambiguous_customer' };
  if (hint) return { action: 'confirm', reason: 'hint' };
  if (!Number.isFinite(value) || value <= 0) return { action: 'reject', reason: 'invalid_amount' };

  if (safeMode === 'manual') return { action: 'confirm', reason: 'manual' };

  if (safeMode === 'semi') {
    if (kind === 'payment') return { action: 'auto', reason: 'semi_payment' };
    if (value < 1000) return { action: 'auto', reason: 'semi_credit' };
    return { action: 'confirm', reason: 'high_value' };
  }

  if (safeMode === 'auto') return { action: 'auto', reason: 'auto' };

  return { action: 'confirm', reason: 'manual' };
}

export function describeAutomation(mode) {
  return normalizeAutomation(mode);
}
