import { escapeHtml, formatRupees } from './format.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(value) {
  return String(value).padStart(2, '0');
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Parse a YYYY-MM-DD input into a local-midnight timestamp, or null when invalid. */
export function parseDateInput(value) {
  const raw = String(value ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year
    || date.getMonth() !== month - 1
    || date.getDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

function formatDateInput(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Current month range: first day of the month through today, as YYYY-MM-DD strings. */
export function defaultBankRange(now = Date.now()) {
  const date = now instanceof Date ? now : new Date(now);
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  const first = new Date(safe.getFullYear(), safe.getMonth(), 1);
  const today = new Date(safe.getFullYear(), safe.getMonth(), safe.getDate());
  return {
    from: formatDateInput(first),
    to: formatDateInput(today)
  };
}

/** Format a timestamp as DD-MM-YYYY (local time). */
export function dateText(ts) {
  const date = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getDate())}-${pad2(date.getMonth() + 1)}-${date.getFullYear()}`;
}

function toTimestamp(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : 0;
  }
  if (typeof value === 'string' && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return numeric;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function rangeStart(value) {
  if (typeof value === 'string') {
    const parsed = parseDateInput(value);
    if (parsed !== null) return parsed;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  return null;
}

function rangeEndExclusive(value) {
  if (typeof value === 'string') {
    const parsed = parseDateInput(value);
    if (parsed !== null) {
      const date = new Date(parsed);
      return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value + DAY_MS;
  if (value instanceof Date) return value.getTime() + DAY_MS;
  return null;
}

function entryItems(txn) {
  const list = Array.isArray(txn?.items)
    ? txn.items.map((item) => String(item ?? '').trim()).filter(Boolean)
    : [];
  const note = String(txn?.note ?? '').trim();
  return [...list, note].filter(Boolean).join(' · ');
}

function entryType(kind) {
  return kind === 'payment' ? 'Payment received (Jama)' : 'Credit given (Udhaar)';
}

function chronological(a, b) {
  return (a.at - b.at)
    || ((Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))
    || String(a.id ?? '').localeCompare(String(b.id ?? ''));
}

/** Build a bank-friendly cashflow statement for the given local date range. */
export function buildBankStatement({ customers = [], txns = [], from, to, now } = {}) {
  const start = rangeStart(from);
  const end = rangeEndExclusive(to);
  const lower = start === null ? -Infinity : start;
  const upper = end === null ? Infinity : end;
  const generatedAt = Number.isFinite(Number(now)) ? Number(now) : Date.now();

  const names = new Map();
  for (const customer of Array.isArray(customers) ? customers : []) {
    if (customer && customer.id) names.set(customer.id, customer.name || '—');
  }

  const clean = [];
  for (const raw of Array.isArray(txns) ? txns : []) {
    if (!raw || typeof raw !== 'object') continue;
    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const kind = raw.kind === 'payment' ? 'payment' : 'credit';
    const at = toTimestamp(raw.at);
    clean.push({
      id: raw.id,
      customerId: raw.customerId,
      kind,
      amount: roundMoney(amount),
      items: entryItems(raw),
      at,
      createdAt: Number(raw.createdAt) || 0
    });
  }
  clean.sort(chronological);

  let openingOutstanding = 0;
  let creditGiven = 0;
  let paymentsReceived = 0;
  const rows = [];
  const balances = new Map();

  for (const txn of clean) {
    const delta = txn.kind === 'payment' ? -txn.amount : txn.amount;
    if (txn.at < lower) {
      openingOutstanding += delta;
    }
    if (txn.at >= lower && txn.at < upper) {
      if (txn.kind === 'payment') paymentsReceived += txn.amount;
      else creditGiven += txn.amount;
      rows.push({
        at: txn.at,
        dateText: dateText(txn.at),
        customer: names.get(txn.customerId) || txn.customerId || '—',
        type: entryType(txn.kind),
        items: txn.items,
        amount: txn.amount,
        kind: txn.kind
      });
    }
    if (txn.at < upper) {
      balances.set(txn.customerId, roundMoney((balances.get(txn.customerId) || 0) + delta));
    }
  }

  openingOutstanding = roundMoney(openingOutstanding);
  creditGiven = roundMoney(creditGiven);
  paymentsReceived = roundMoney(paymentsReceived);
  const netMovement = roundMoney(creditGiven - paymentsReceived);
  const closingOutstanding = roundMoney(openingOutstanding + netMovement);

  const dues = [];
  for (const [customerId, balance] of balances.entries()) {
    if (balance <= 0) continue;
    dues.push({
      name: names.get(customerId) || customerId || '—',
      balance: roundMoney(balance)
    });
  }
  dues.sort((a, b) => (b.balance - a.balance) || String(a.name).localeCompare(String(b.name)));

  return {
    from: from ?? '',
    to: to ?? '',
    generatedAt,
    summary: {
      openingOutstanding,
      creditGiven,
      paymentsReceived,
      netMovement,
      closingOutstanding,
      entryCount: rows.length
    },
    rows,
    dues
  };
}

function displayDate(value) {
  if (typeof value === 'string') {
    const parsed = parseDateInput(value);
    if (parsed !== null) return dateText(parsed);
  }
  if (typeof value === 'number' && Number.isFinite(value)) return dateText(value);
  if (value instanceof Date) return dateText(value);
  return String(value ?? '');
}

function csvCell(value) {
  const text = String(value ?? '');
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function csvRow(cells) {
  return `${cells.map(csvCell).join(',')}\r\n`;
}

/** Build a CRLF CSV statement with summary, entries and customer dues sections. */
export function bankStatementCsv(data, { now } = {}) {
  const stamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const summary = data?.summary || {};
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const dues = Array.isArray(data?.dues) ? data.dues : [];
  const lines = [];

  lines.push(csvRow(['Bol Khata — Bank Cashflow Statement']));
  lines.push(csvRow(['Period', displayDate(data?.from), displayDate(data?.to)]));
  lines.push(csvRow(['Generated', dateText(stamp)]));
  lines.push(csvRow([]));
  lines.push(csvRow(['Summary']));
  lines.push(csvRow(['Opening outstanding', formatRupees(summary.openingOutstanding)]));
  lines.push(csvRow(['Credit given (Udhaar)', formatRupees(summary.creditGiven)]));
  lines.push(csvRow(['Payments received (Jama)', formatRupees(summary.paymentsReceived)]));
  lines.push(csvRow(['Net movement', formatRupees(summary.netMovement)]));
  lines.push(csvRow(['Closing outstanding', formatRupees(summary.closingOutstanding)]));
  lines.push(csvRow(['Entry count', summary.entryCount ?? rows.length]));
  lines.push(csvRow([]));
  lines.push(csvRow(['Date', 'Customer', 'Type', 'Items / note', 'Amount (INR)']));
  for (const row of rows) {
    lines.push(csvRow([
      row.dateText || dateText(row.at),
      row.customer,
      row.type,
      row.items,
      formatRupees(row.amount)
    ]));
  }
  lines.push(csvRow([]));
  lines.push(csvRow(['Customer dues (closing)']));
  lines.push(csvRow(['Customer', 'Balance (INR)']));
  for (const due of dues) {
    lines.push(csvRow([due.name, formatRupees(due.balance)]));
  }
  return lines.join('');
}

function htmlDate(value) {
  const text = displayDate(value);
  return escapeHtml(text || '—');
}

/** Build a complete A4-friendly printable HTML statement. */
export function bankStatementHtml(data, { now } = {}) {
  const stamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const summary = data?.summary || {};
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const dues = Array.isArray(data?.dues) ? data.dues : [];
  const generated = dateText(data?.generatedAt ?? stamp);

  const rowsHtml = rows.length
    ? rows.map((row) => `
        <tr>
          <td>${escapeHtml(row.dateText || dateText(row.at))}</td>
          <td class="name">${escapeHtml(row.customer)}</td>
          <td><span class="tag ${row.kind === 'payment' ? 'tag--payment' : 'tag--credit'}">${escapeHtml(row.type)}</span></td>
          <td>${escapeHtml(row.items || '—')}</td>
          <td class="num ${row.kind === 'payment' ? 'is-payment' : 'is-credit'}">${escapeHtml(formatRupees(row.amount))}</td>
        </tr>`).join('')
    : `<tr><td colspan="5" class="empty">No entries in this period.</td></tr>`;

  const duesHtml = dues.length
    ? dues.map((due) => `
        <tr>
          <td class="name">${escapeHtml(due.name)}</td>
          <td class="num is-credit">${escapeHtml(formatRupees(due.balance))}</td>
        </tr>`).join('')
    : `<tr><td colspan="2" class="empty">No pending dues at the closing date.</td></tr>`;

  const box = (label, value) => `
    <div class="box">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(formatRupees(value))}</strong>
    </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bol Khata — Credit &amp; Cashflow Statement</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 24px; color: #1f1833; background: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Arial, sans-serif; font-size: 12px; line-height: 1.45; }
    .sheet { max-width: 190mm; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 14px; border-bottom: 3px solid #6d28d9; }
    .brand { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #5b21b6; }
    h1 { margin: 2px 0 4px; font-size: 16px; font-weight: 750; }
    .period { margin: 0; color: #6d6488; font-size: 11px; }
    .stamp { text-align: right; color: #6d6488; font-size: 10.5px; }
    h2 { margin: 20px 0 8px; font-size: 12.5px; text-transform: uppercase; letter-spacing: 0.08em; color: #5b21b6; }
    .summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
    .box { padding: 10px 12px; border: 1px solid #ddd4f5; border-radius: 10px; background: #faf8ff; }
    .box span { display: block; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #6d6488; }
    .box strong { display: block; margin-top: 3px; font-size: 14px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th { text-align: left; padding: 7px 8px; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #6d6488; border-bottom: 1.5px solid #cfc4ee; }
    td { padding: 7px 8px; border-bottom: 1px solid #eee9fa; vertical-align: top; overflow-wrap: anywhere; }
    td.name { font-weight: 650; }
    th.num, td.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; font-weight: 700; }
    td.is-credit { color: #b42318; }
    td.is-payment { color: #047857; }
    tr { page-break-inside: avoid; }
    .tag { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 9.5px; font-weight: 650; }
    .tag--credit { background: #ffe9ea; color: #b42318; }
    .tag--payment { background: #e2f8ee; color: #047857; }
    .empty { color: #6d6488; text-align: center; padding: 12px; }
    .dues { width: min(100%, 90mm); }
    footer { margin-top: 22px; padding-top: 10px; border-top: 1px solid #ddd4f5; color: #6d6488; font-size: 10px; }
    @media print {
      body { padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .sheet { max-width: none; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <header>
      <div>
        <div class="brand">Bol Khata</div>
        <h1>Credit &amp; Cashflow Statement</h1>
        <p class="period">Period: ${htmlDate(data?.from)} to ${htmlDate(data?.to)}</p>
      </div>
      <div class="stamp">Generated: ${escapeHtml(generated || '—')}</div>
    </header>

    <section class="summary" aria-label="Summary">
      ${box('Opening outstanding', summary.openingOutstanding)}
      ${box('Credit given (Udhaar)', summary.creditGiven)}
      ${box('Payments received (Jama)', summary.paymentsReceived)}
      ${box('Net movement', summary.netMovement)}
      ${box('Closing outstanding', summary.closingOutstanding)}
      <div class="box">
        <span>Entries</span>
        <strong>${escapeHtml(String(summary.entryCount ?? rows.length))}</strong>
      </div>
    </section>

    <h2>Entries</h2>
    <table>
      <thead>
        <tr><th>Date</th><th>Customer</th><th>Type</th><th>Items / note</th><th class="num">Amount (INR)</th></tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>

    <h2>Customer dues (closing)</h2>
    <table class="dues">
      <thead><tr><th>Customer</th><th class="num">Balance (INR)</th></tr></thead>
      <tbody>${duesHtml}</tbody>
    </table>

    <footer>Prepared from the shopkeeper's own ledger. For loan/verification purposes.</footer>
  </div>
</body>
</html>`;
}
