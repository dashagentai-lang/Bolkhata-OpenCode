import { t } from './i18n.js';
import { formatDate, formatDayMonth, formatRupees, formatTime, formatToday } from './format.js';
import { waLink } from './phone.js';

function toTimestamp(value, fallback = 0) {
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

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function byNewest(a, b) {
  return (toTimestamp(b.at, 0) - toTimestamp(a.at, 0))
    || ((Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
    || String(b.id).localeCompare(String(a.id));
}

export function periodTxns(txns = [], period = 'all', now = Date.now()) {
  const list = Array.isArray(txns) ? txns : [];
  const current = new Date(now);
  const year = current.getFullYear();
  const month = current.getMonth();
  const day = current.getDate();

  let start = null;
  let end = null;

  if (period === 'today') {
    start = new Date(year, month, day).getTime();
    end = new Date(year, month, day + 1).getTime();
  } else if (period === '7d') {
    start = new Date(year, month, day - 6).getTime();
    end = new Date(year, month, day + 1).getTime();
  } else if (period === 'month') {
    start = new Date(year, month, 1).getTime();
    end = new Date(year, month + 1, 1).getTime();
  }

  const filtered = list.filter((txn) => {
    const at = toTimestamp(txn?.at, 0);
    if (start !== null && at < start) return false;
    if (end !== null && at >= end) return false;
    return true;
  });

  return filtered.slice().sort(byNewest);
}

export function totals(txns = []) {
  const list = Array.isArray(txns) ? txns : [];
  let credit = 0;
  let payment = 0;
  for (const txn of list) {
    const amount = Number(txn?.amount) || 0;
    if (txn?.kind === 'credit') credit += amount;
    else if (txn?.kind === 'payment') payment += amount;
  }
  credit = roundMoney(credit);
  payment = roundMoney(payment);
  return {
    credit,
    payment,
    net: roundMoney(credit - payment),
    count: list.length
  };
}

function balanceMap(txns) {
  const map = new Map();
  for (const txn of Array.isArray(txns) ? txns : []) {
    if (!txn || !txn.customerId) continue;
    const amount = Number(txn.amount) || 0;
    const delta = txn.kind === 'payment' ? -amount : amount;
    map.set(txn.customerId, roundMoney((map.get(txn.customerId) || 0) + delta));
  }
  return map;
}

function customerNameMap(customers) {
  const map = new Map();
  for (const customer of Array.isArray(customers) ? customers : []) {
    if (customer && customer.id) map.set(customer.id, customer.name || '—');
  }
  return map;
}

function duesRows(customers, txns) {
  const balances = balanceMap(txns);
  const rows = [];
  for (const customer of Array.isArray(customers) ? customers : []) {
    if (!customer || !customer.id) continue;
    const balance = balances.get(customer.id) || 0;
    rows.push({ customer, balance });
  }
  return rows;
}

export function reportText({ customers = [], txns = [], period = 'today', lang = 'hi', now = Date.now() } = {}) {
  const scoped = periodTxns(txns, period, now);
  const sum = totals(scoped);
  const names = customerNameMap(customers);
  const periodLabel = t(`reports.period.${period}`, lang);
  const lines = [];

  lines.push(`${t('reports.title', lang)} · ${periodLabel}`);
  lines.push(formatToday(now, lang));
  lines.push('');
  lines.push(`${t('reports.totalCredit', lang)}: ${formatRupees(sum.credit)}`);
  lines.push(`${t('reports.totalPayment', lang)}: ${formatRupees(sum.payment)}`);
  lines.push(`${t('reports.net', lang)}: ${formatRupees(sum.net)}`);
  lines.push(`${t('reports.count', lang)}: ${sum.count}`);
  lines.push('');
  lines.push(`${t('reports.entries', lang)}:`);

  if (!scoped.length) {
    lines.push(t('reports.noEntries', lang));
  } else {
    for (const txn of scoped) {
      const name = names.get(txn.customerId) || txn.customerId || '—';
      const kind = txn.kind === 'payment' ? t('ledger.payment', lang) : t('ledger.credit', lang);
      const when = `${formatDayMonth(txn.at, lang)} ${formatTime(txn.at)}`;
      const itemText = Array.isArray(txn.items) && txn.items.length ? ` · ${txn.items.join(', ')}` : '';
      lines.push(`• ${when} · ${name} · ${kind} ${formatRupees(txn.amount)}${itemText}`);
    }
  }

  lines.push('');
  lines.push(`${t('reports.topDues', lang)}:`);
  const top = duesRows(customers, txns)
    .filter((row) => row.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 5);
  if (!top.length) {
    lines.push(t('reports.noDues', lang));
  } else {
    for (const row of top) {
      lines.push(`• ${row.customer.name} — ${formatRupees(row.balance)}`);
    }
  }

  return lines.join('\n');
}

export function duesText({ customers = [], txns = [], lang = 'hi' } = {}) {
  const rows = duesRows(customers, txns);
  const dues = rows.filter((row) => row.balance > 0).sort((a, b) => b.balance - a.balance);
  const advances = rows.filter((row) => row.balance < 0).sort((a, b) => b.balance - a.balance);
  const lines = [`${t('reports.duesList', lang)}`, ''];

  if (dues.length) {
    for (const row of dues) {
      lines.push(`• ${row.customer.name} — ${formatRupees(row.balance)}`);
    }
    const total = dues.reduce((sum, row) => sum + row.balance, 0);
    lines.push('');
    lines.push(`${t('ledger.totalDue', lang)}: ${formatRupees(total)}`);
  } else {
    lines.push(t('reports.noDues', lang));
  }

  if (advances.length) {
    lines.push('');
    lines.push(`${t('ledger.totalAdvance', lang)}:`);
    for (const row of advances) {
      lines.push(`• ${row.customer.name} — ${formatRupees(Math.abs(row.balance))} (${t('ledger.advance', lang)})`);
    }
  }

  return lines.join('\n');
}

function byOldest(a, b) {
  return (toTimestamp(a.at, 0) - toTimestamp(b.at, 0))
    || ((Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))
    || String(a.id).localeCompare(String(b.id));
}

export function statementText(customer, txns = [], lang = 'hi') {
  if (!customer) return '';
  const list = (Array.isArray(txns) ? txns : [])
    .filter((txn) => txn && txn.customerId === customer.id)
    .sort(byOldest);
  const sum = totals(list);
  const closing = roundMoney(sum.credit - sum.payment);
  const lines = [];

  lines.push(`${t('reports.statement', lang)} — ${customer.name}`);
  if (customer.phone) lines.push(`${t('customers.phone', lang)}: ${customer.phone}`);
  lines.push('');

  if (!list.length) {
    lines.push(t('reports.noEntries', lang));
  } else {
    for (const txn of list) {
      const kind = txn.kind === 'payment' ? t('ledger.payment', lang) : t('ledger.credit', lang);
      const extraParts = [];
      if (Array.isArray(txn.items) && txn.items.length) extraParts.push(txn.items.join(', '));
      if (txn.note) extraParts.push(txn.note);
      const extra = extraParts.length ? ` — ${extraParts.join(' · ')}` : '';
      lines.push(`• ${formatDate(txn.at, lang)} · ${kind} ${formatRupees(txn.amount)}${extra}`);
    }
  }

  lines.push('');
  if (closing > 0) {
    lines.push(`${t('reports.closingBalance', lang)}: ${formatRupees(closing)} (${t('ledger.due', lang)})`);
  } else if (closing < 0) {
    lines.push(`${t('reports.closingBalance', lang)}: ${formatRupees(Math.abs(closing))} (${t('ledger.advance', lang)})`);
  } else {
    lines.push(`${t('reports.closingBalance', lang)}: ${formatRupees(0)} (${t('ledger.balanceClear', lang)})`);
  }

  return lines.join('\n');
}

export function whatsappLink(phone, text = '') {
  return waLink(phone, text);
}

export function telegramLink(text = '') {
  return `https://t.me/share/url?url=${encodeURIComponent(String(text ?? ''))}`;
}
