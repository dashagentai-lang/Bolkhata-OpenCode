import { formatRelativeDay, formatRupees } from '../lib/format.js';
import { formatPhone, normalizePhone } from '../lib/phone.js';
import { t } from '../lib/i18n.js';

function timestamp(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : fallback;
  }
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeText(value) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function customerMatchesQuery(customer, query) {
  const q = normalizeText(query);
  if (!q) return true;
  if (!customer || typeof customer !== 'object') return false;

  const fields = [
    customer.name,
    customer.note,
    ...(Array.isArray(customer.aliases) ? customer.aliases : [])
  ];
  for (const field of fields) {
    if (normalizeText(field).includes(q)) return true;
  }

  const phoneQuery = normalizePhone(query);
  if (phoneQuery) {
    const phone = normalizePhone(customer.phone);
    if (phone && phone.includes(phoneQuery)) return true;
  }

  const rawPhoneQuery = String(query ?? '').replace(/\D/g, '');
  if (rawPhoneQuery && String(customer.phone ?? '').includes(rawPhoneQuery)) return true;

  return false;
}

export function filterCustomers(customers = [], query = '') {
  const list = Array.isArray(customers) ? customers : [];
  if (!String(query ?? '').trim()) return list.slice();
  return list.filter((customer) => customerMatchesQuery(customer, query));
}

function compareName(a, b) {
  return String(a?.name ?? '').localeCompare(String(b?.name ?? ''), 'en', { sensitivity: 'base' })
    || String(a?.id ?? '').localeCompare(String(b?.id ?? ''));
}

function activityOf(customer) {
  return timestamp(customer?.lastActivityAt, 0) || timestamp(customer?.createdAt, 0);
}

export function sortCustomers(customers = [], sort = 'recent') {
  const list = Array.isArray(customers) ? customers.slice() : [];
  if (sort === 'name') return list.sort(compareName);
  if (sort === 'balance') {
    return list.sort((a, b) => {
      const diff = (Number(b?.balance) || 0) - (Number(a?.balance) || 0);
      return diff || compareName(a, b);
    });
  }
  return list.sort((a, b) => {
    const diff = activityOf(b) - activityOf(a);
    return diff || compareName(a, b);
  });
}

export function latestTxnMap(txns = []) {
  const map = new Map();
  const list = Array.isArray(txns) ? txns : [];
  for (const txn of list) {
    if (!txn || !txn.customerId) continue;
    const at = timestamp(txn.at, 0);
    const prev = map.get(txn.customerId);
    const prevAt = prev ? timestamp(prev.at, 0) : -1;
    if (!prev || at > prevAt || (at === prevAt && (Number(txn.createdAt) || 0) > (Number(prev.createdAt) || 0))) {
      map.set(txn.customerId, txn);
    }
  }
  return map;
}

export function customerInitial(name) {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) return '?';
  const first = Array.from(trimmed)[0];
  return first ? first.toUpperCase() : '?';
}

export function customerRowModel(entry, latestTxn = null, { now = Date.now(), lang = 'hi' } = {}) {
  const balance = Number(entry?.balance) || 0;
  const when = entry?.lastActivityAt ? formatRelativeDay(entry.lastActivityAt, lang, now) : '';
  let detail = '';
  if (latestTxn) {
    const items = Array.isArray(latestTxn.items) ? latestTxn.items.filter(Boolean) : [];
    if (items.length) detail = items.join(', ');
    else if (latestTxn.note) detail = latestTxn.note;
  }
  if (!detail && entry?.phone) detail = formatPhone(entry.phone);
  if (!detail && entry?.note) detail = entry.note;
  const subtitle = [when, detail].filter(Boolean).join(' · ');

  let amountText = formatRupees(0);
  let amountClass = 'is-clear';
  let label = t('ledger.balanceClear', lang);
  if (balance > 0) {
    amountText = formatRupees(balance);
    amountClass = 'is-due';
    label = t('ledger.due', lang);
  } else if (balance < 0) {
    amountText = formatRupees(Math.abs(balance));
    amountClass = 'is-advance';
    label = t('ledger.advance', lang);
  }

  return {
    initial: customerInitial(entry?.name),
    name: String(entry?.name ?? ''),
    subtitle,
    amountText,
    amountClass,
    label,
    balance
  };
}

export function sortEntries(txns = [], sort = 'newest') {
  const list = Array.isArray(txns) ? txns.slice() : [];
  const newest = (a, b) => (timestamp(b?.at, 0) - timestamp(a?.at, 0))
    || ((Number(b?.createdAt) || 0) - (Number(a?.createdAt) || 0))
    || String(b?.id ?? '').localeCompare(String(a?.id ?? ''));
  if (sort === 'oldest') {
    return list.sort((a, b) => (timestamp(a?.at, 0) - timestamp(b?.at, 0))
      || ((Number(a?.createdAt) || 0) - (Number(b?.createdAt) || 0))
      || String(a?.id ?? '').localeCompare(String(b?.id ?? '')));
  }
  if (sort === 'largest') {
    return list.sort((a, b) => ((Number(b?.amount) || 0) - (Number(a?.amount) || 0)) || newest(a, b));
  }
  return list.sort(newest);
}

export function runningBalances(txns = []) {
  const list = Array.isArray(txns) ? txns.slice() : [];
  list.sort((a, b) => (timestamp(a?.at, 0) - timestamp(b?.at, 0))
    || ((Number(a?.createdAt) || 0) - (Number(b?.createdAt) || 0))
    || String(a?.id ?? '').localeCompare(String(b?.id ?? '')));
  const balances = {};
  let total = 0;
  for (const txn of list) {
    if (!txn || !txn.id) continue;
    const amount = Number(txn.amount) || 0;
    total += txn.kind === 'payment' ? -amount : amount;
    balances[txn.id] = Math.round(total * 100) / 100;
  }
  return balances;
}
