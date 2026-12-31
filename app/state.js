import {
  loadLedger,
  putCustomer,
  putTxn,
  deleteTxn as deleteTxnRecord
} from '../lib/db/repository.js';
import { LANGS, DEFAULT_LANG, setLang } from '../lib/i18n.js';
import { formatRupees } from '../lib/format.js';
import { normalizePhone } from '../lib/phone.js';
import { defaultSettings, loadSettings, saveSettings } from '../lib/settings.js';

const LANG_KEY = 'bol-khata-oc:lang';
const SORT_KEY = 'bol-khata-oc:sort';
const AUTOMATION_KEY = 'bol-khata-oc:automation';
const VALID_SORTS = ['recent', 'newest', 'oldest', 'largest', 'name', 'balance'];
const VALID_SOURCES = ['typed', 'voice', 'paper', 'import'];
const AUTOMATION_MODES = ['manual', 'semi', 'auto'];

export const state = {
  customers: [],
  txns: [],
  lang: DEFAULT_LANG,
  sort: 'recent',
  automation: 'manual',
  settings: defaultSettings(),
  ready: false
};

let idCounter = 0;
let lastCreatedStamp = 0;

function nextCreatedAt() {
  const now = Date.now();
  lastCreatedStamp = now > lastCreatedStamp ? now : lastCreatedStamp + 1;
  return lastCreatedStamp;
}

export function uuid() {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    try {
      return cryptoObj.randomUUID();
    } catch {
      /* fall back below */
    }
  }
  idCounter += 1;
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `tk-${stamp}-${idCounter.toString(36)}-${rand}`;
}

function storageGet(key) {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable — keep value for this session */
  }
}

function normalizeName(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeAliases(aliases) {
  const list = Array.isArray(aliases)
    ? aliases
    : typeof aliases === 'string'
      ? aliases.split(',')
      : [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const trimmed = String(item ?? '').trim();
    if (!trimmed) continue;
    const key = normalizeName(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function roundMoney(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function toTimestamp(value, fallback = Date.now()) {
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

function byNewest(a, b) {
  return (toTimestamp(b.at, 0) - toTimestamp(a.at, 0))
    || ((Number(b.createdAt) || 0) - (Number(a.createdAt) || 0))
    || String(b.id).localeCompare(String(a.id));
}

export async function initState() {
  state.ready = false;
  const { customers, txns } = await loadLedger();
  state.customers = customers.slice();
  state.txns = txns.slice();

  const storedLang = storageGet(LANG_KEY);
  state.lang = LANGS.includes(storedLang) ? storedLang : DEFAULT_LANG;
  setLang(state.lang);

  const storedSort = storageGet(SORT_KEY);
  state.sort = VALID_SORTS.includes(storedSort) ? storedSort : 'recent';

  const settings = loadSettings();
  state.settings = settings;
  state.automation = AUTOMATION_MODES.includes(settings.automation) ? settings.automation : 'manual';
  state.ready = true;
  return state;
}

export function roster() {
  const balances = new Map();
  const lastTxn = new Map();
  for (const txn of state.txns) {
    const amount = Number(txn.amount) || 0;
    const delta = txn.kind === 'payment' ? -amount : amount;
    balances.set(txn.customerId, (balances.get(txn.customerId) || 0) + delta);
    const at = toTimestamp(txn.at, 0);
    const prev = lastTxn.get(txn.customerId) || 0;
    if (at > prev) lastTxn.set(txn.customerId, at);
  }

  return state.customers.map((customer) => {
    const balance = roundMoney(balances.get(customer.id) || 0);
    const activityCandidates = [
      toTimestamp(customer.createdAt, 0),
      toTimestamp(customer.updatedAt, 0),
      lastTxn.get(customer.id) || 0
    ];
    const lastActivityAt = Math.max(...activityCandidates);
    return {
      ...customer,
      balance,
      lastActivityAt: lastActivityAt || null
    };
  });
}

export function findCustomerById(id) {
  if (!id) return null;
  return state.customers.find((customer) => customer.id === id) || null;
}

export function findCustomer(nameOrAlias) {
  const key = normalizeName(nameOrAlias);
  if (!key) return null;
  for (const customer of state.customers) {
    if (normalizeName(customer.name) === key) return customer;
  }
  for (const customer of state.customers) {
    if (Array.isArray(customer.aliases) && customer.aliases.some((alias) => normalizeName(alias) === key)) {
      return customer;
    }
  }
  return null;
}

export function customerBalance(id) {
  let total = 0;
  for (const txn of state.txns) {
    if (txn.customerId !== id) continue;
    const amount = Number(txn.amount) || 0;
    total += txn.kind === 'payment' ? -amount : amount;
  }
  return roundMoney(total);
}

export function customerTxns(id) {
  return state.txns.filter((txn) => txn.customerId === id).sort(byNewest);
}

export function totalPending() {
  let total = 0;
  for (const entry of roster()) {
    if (entry.balance > 0) total += entry.balance;
  }
  return roundMoney(total);
}

export function summaryToday(now = Date.now()) {
  const date = new Date(now);
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
  let credit = 0;
  let payment = 0;
  for (const txn of state.txns) {
    const at = toTimestamp(txn.at, 0);
    if (at < start || at >= end) continue;
    const amount = Number(txn.amount) || 0;
    if (txn.kind === 'credit') credit += amount;
    else if (txn.kind === 'payment') payment += amount;
  }
  return { credit: roundMoney(credit), payment: roundMoney(payment) };
}

export async function createCustomer({ name, aliases, note, phone } = {}) {
  const cleanName = String(name ?? '').trim();
  if (!cleanName) throw new Error('Customer name is required');

  const now = Date.now();
  const customer = {
    id: uuid(),
    name: cleanName,
    aliases: normalizeAliases(aliases),
    note: String(note ?? '').trim(),
    phone: normalizePhone(phone),
    createdAt: now,
    updatedAt: now
  };

  await putCustomer(customer);
  state.customers.push(customer);
  return customer;
}

export async function updateCustomer(id, patch = {}) {
  const existing = findCustomerById(id);
  if (!existing) return null;
  const changes = patch && typeof patch === 'object' ? patch : {};
  const updated = { ...existing, aliases: Array.isArray(existing.aliases) ? existing.aliases.slice() : [] };

  if (Object.prototype.hasOwnProperty.call(changes, 'name')) {
    const nextName = String(changes.name ?? '').trim();
    if (!nextName) throw new Error('Customer name is required');
    updated.name = nextName;
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'aliases')) {
    updated.aliases = normalizeAliases(changes.aliases);
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'note')) {
    updated.note = String(changes.note ?? '').trim();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'phone')) {
    updated.phone = normalizePhone(changes.phone);
  }
  updated.updatedAt = Date.now();

  await putCustomer(updated);
  const index = state.customers.findIndex((customer) => customer.id === id);
  if (index >= 0) state.customers[index] = updated;
  return updated;
}

export async function applyCommand(command) {
  if (!command || typeof command !== 'object') {
    throw new Error('Invalid command');
  }
  const kind = command.intent === 'add_credit'
    ? 'credit'
    : command.intent === 'add_payment'
      ? 'payment'
      : null;
  if (!kind) throw new Error('Unsupported command intent');

  const amount = Number(command.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be a positive number');
  }

  const rawName = command.customer_name ?? command.customerName ?? '';
  let customer = command.customerId ? findCustomerById(command.customerId) : null;
  let newCustomer = false;

  if (!customer) customer = findCustomer(rawName);
  if (!customer) {
    const name = String(rawName ?? '').trim();
    if (!name) throw new Error('Customer name is required');
    customer = await createCustomer({ name });
    newCustomer = true;
  }

  const items = Array.isArray(command.items)
    ? command.items.map((item) => String(item ?? '').trim()).filter(Boolean)
    : [];
  const now = Date.now();
  const source = VALID_SOURCES.includes(command.source) ? command.source : 'typed';
  const txn = {
    id: uuid(),
    customerId: customer.id,
    kind,
    amount: roundMoney(amount),
    items,
    note: String(command.note ?? '').trim(),
    at: toTimestamp(command.at ?? now, now),
    source,
    createdAt: nextCreatedAt()
  };
  if (command.turnId !== undefined && command.turnId !== null && command.turnId !== '') {
    txn.turnId = String(command.turnId);
  }

  await putTxn(txn);
  state.txns.push(txn);
  return { customer, txn, newCustomer };
}

export async function undoLast() {
  if (!state.txns.length) return null;
  const sorted = state.txns.slice().sort(byNewest);
  const removed = sorted[0];
  await deleteTxnRecord(removed.id);
  const index = state.txns.findIndex((txn) => txn.id === removed.id);
  if (index >= 0) state.txns.splice(index, 1);
  return removed;
}

export async function importEntries(entries) {
  if (!Array.isArray(entries)) return { added: 0, newCustomers: 0 };
  let added = 0;
  let newCustomers = 0;
  const now = Date.now();

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const kind = entry.kind === 'credit' ? 'credit' : entry.kind === 'payment' ? 'payment' : null;
    const amount = Number(entry.amount);
    const name = String(entry.name ?? entry.customer_name ?? '').trim();
    if (!kind || !name || !Number.isFinite(amount) || amount <= 0) continue;

    let customer = findCustomer(name);
    if (!customer) {
      customer = await createCustomer({ name, aliases: entry.aliases, note: entry.note, phone: entry.phone });
      newCustomers += 1;
    }

    const items = Array.isArray(entry.items)
      ? entry.items.map((item) => String(item ?? '').trim()).filter(Boolean)
      : [];
    const txn = {
      id: uuid(),
      customerId: customer.id,
      kind,
      amount: roundMoney(amount),
      items,
      note: String(entry.note ?? '').trim(),
      at: toTimestamp(entry.at ?? now, now),
      source: 'paper',
      createdAt: nextCreatedAt()
    };

    await putTxn(txn);
    state.txns.push(txn);
    added += 1;
  }

  return { added, newCustomers };
}

export function setLangPersisted(lang) {
  const next = LANGS.includes(lang) ? lang : DEFAULT_LANG;
  state.lang = next;
  setLang(next);
  storageSet(LANG_KEY, next);
  return next;
}

export function setSortPersisted(sort) {
  const next = VALID_SORTS.includes(sort) ? sort : 'recent';
  state.sort = next;
  storageSet(SORT_KEY, next);
  return next;
}

export function setAutomationPersisted(mode) {
  const next = AUTOMATION_MODES.includes(mode) ? mode : 'manual';
  state.automation = next;
  const current = state.settings && typeof state.settings === 'object' ? state.settings : loadSettings();
  state.settings = saveSettings({ ...current, automation: next });
  return next;
}

export function reminderMessage(customer, lang = state.lang) {
  const l = lang === 'en' ? 'en' : 'hi';
  const name = String(customer?.name ?? '').trim() || (l === 'en' ? 'Customer' : 'ग्राहक');
  let due = 0;
  if (customer && customer.id) {
    due = customerBalance(customer.id);
  } else if (customer && Number.isFinite(Number(customer.balance))) {
    due = roundMoney(Number(customer.balance));
  }

  if (due > 0) {
    return l === 'en'
      ? `Hello ${name},\nYour pending balance is ${formatRupees(due)}. Kindly clear it soon.\nThank you — Bol Khata`
      : `नमस्ते ${name} जी,\nआपका बकाया ${formatRupees(due)} है। कृपया जल्द ही भुगतान कर दें।\nधन्यवाद — बोल खाता`;
  }
  if (due < 0) {
    const advance = formatRupees(Math.abs(due));
    return l === 'en'
      ? `Hello ${name},\nYou have an advance of ${advance} with us.\nThank you — Bol Khata`
      : `नमस्ते ${name} जी,\nआपका ${advance} अग्रिम जमा है।\nधन्यवाद — बोल खाता`;
  }
  return l === 'en'
    ? `Hello ${name},\nYour account is all settled. Thank you!`
    : `नमस्ते ${name} जी,\nआपका हिसाब बराबर है। धन्यवाद!`;
}

export { VALID_SORTS, VALID_SOURCES, AUTOMATION_MODES, AUTOMATION_KEY };
