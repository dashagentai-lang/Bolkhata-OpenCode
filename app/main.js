import { applyAppearance, watchSystemMode, getStoredTheme, setTheme } from './appearance.js';
import { mountIcons, icon } from './icons.js';
import {
  state,
  initState,
  roster,
  findCustomerById,
  findCustomer,
  customerBalance,
  customerTxns,
  totalPending,
  summaryToday,
  applyCommand,
  undoLast,
  updateCustomer,
  importEntries,
  setLangPersisted,
  setSortPersisted,
  setAutomationPersisted,
  reminderMessage
} from './state.js';
import { t, tf, setLang } from '../lib/i18n.js';
import {
  escapeHtml,
  formatRupees,
  formatRelativeDay,
  formatDate,
  formatTime
} from '../lib/format.js';
import { formatPhone, telLink, waLink } from '../lib/phone.js';
import { resolveTurn, sanitizeAiCommand } from '../lib/intent/resolve.js';
import { periodTxns, totals, reportText } from '../lib/report.js';
import { exportLedger, importLedger } from '../lib/db/repository.js';
import { decideAdd, isProblemHint, normalizeAutomation } from './decide.js';
import { loadSettings, saveSettings, getKey, getModel, maskKey, DEFAULT_OPENCODE_BASE } from '../lib/settings.js';
import {
  cloudProviders,
  getProvider,
  resolveSttProvider,
  resolveIntentProvider,
  intentProviderChain
} from '../lib/providers/index.js';
import {
  buildBankStatement,
  bankStatementCsv,
  bankStatementHtml,
  defaultBankRange,
  parseDateInput,
  dateText
} from '../lib/bankreport.js';
import { scanLedgerImage } from '../lib/ledgerScan.js';
import {
  hasAccount,
  getAccount,
  createAccount,
  verifyLogin,
  verifyPassword,
  changePassword,
  removeAccount,
  setVoiceGuard,
  voiceGuardEnabled,
  voiceNeedsPassword
} from '../lib/auth.js';
import { createVoiceController } from './voice.js';
import { speak as speakText, cancelSpeech, initVoices } from '../lib/speech/speak.js';
import {
  filterCustomers,
  sortCustomers,
  latestTxnMap,
  customerRowModel,
  customerInitial,
  sortEntries,
  runningBalances
} from './ui-data.js';

const SCREEN_IDS = {
  home: 'screen-home',
  reports: 'screen-reports',
  customer: 'screen-customer',
  settings: 'screen-settings'
};

const REPORT_PERIODS = ['today', '7d', 'month', 'all'];
const REPORT_SORTS = ['newest', 'oldest', 'largest'];
const AUTOMATION_LIST = ['manual', 'semi', 'auto'];
const THEMES = ['auto', 'light', 'dark'];

const ui = {
  route: { screen: 'home', id: null, period: 'today', page: 'root' },
  view: null,
  typingOpen: false,
  busy: false,
  query: '',
  reportSort: 'newest',
  bankFrom: '',
  bankTo: '',
  scanBusy: false,
  voiceState: 'idle',
  voiceInfo: null,
  voiceInterim: '',
  voiceLastHeard: '',
  voiceLevel: 0,
  voiceTypingFallback: false,
  voiceModeOverride: null,
  voiceFallbackNotified: '',
  providerTesting: '',
  providerTest: {},
  locked: false
};

let voiceController = null;
let micPointerActive = false;
let micPointerStart = 0;
let micSuppressClickUntil = 0;
let micTapActive = false;
let micKeyActive = false;

let noticeTimer = null;
let lastFocus = null;
let lastTypingFocus = null;
let renderQueued = false;

const esc = escapeHtml;

function tr(key, vars) {
  return tf(key, vars, state.lang);
}

function otherLang() {
  return state.lang === 'hi' ? 'en' : 'hi';
}

function bi(key, vars) {
  const primary = tf(key, vars, state.lang);
  const secondary = tf(key, vars, otherLang());
  return `${esc(primary)}<span class="copy-en">${esc(secondary)}</span>`;
}

function pairLabel(key) {
  return `${t(key, state.lang)} / ${t(key, otherLang())}`;
}

function ic(name, extra = '') {
  const cls = extra ? `icon ${extra}` : 'icon';
  return `<span class="${cls}" aria-hidden="true">${icon(name)}</span>`;
}

function currentSettings() {
  if (state.settings && typeof state.settings === 'object') return state.settings;
  const loaded = loadSettings();
  state.settings = loaded;
  return loaded;
}

function persistSettings(mutator = () => {}) {
  const base = currentSettings();
  const next = {
    ...base,
    keys: { ...(base.keys || {}) },
    models: Object.fromEntries(
      Object.entries(base.models || {}).map(([id, value]) => [id, { ...(value || {}) }])
    )
  };
  mutator(next);
  state.settings = saveSettings(next);
  state.automation = normalizeAutomation(state.settings.automation);
  ui.voiceFallbackNotified = '';
  return state.settings;
}

function providerDisplayName(provider, lang = state.lang) {
  if (!provider) return t('status.ai.off', lang);
  if (provider.id === 'browser') return t('providers.browser', lang);
  if (provider.id === 'groq') return t('providers.groq', lang);
  if (provider.id === 'gemini') return t('providers.geminiLabel', lang);
  if (provider.id === 'openai') return t('providers.openaiLabel', lang);
  if (provider.id === 'opencode') return t('providers.opencode', lang);
  return provider.label || provider.id;
}

function voiceModeOf(settings) {
  const stt = settings?.stt || 'browser';
  const intent = settings?.intent || 'off';
  if (stt === 'browser' && intent === 'off') return 'free';
  if (stt !== 'browser' && stt === intent) {
    const provider = getProvider(stt);
    if (provider && provider.capabilities.includes('intent')) return 'smart';
  }
  return 'custom';
}

function voiceNames() {
  const out = [];
  for (const customer of state.customers) {
    if (customer?.name) out.push(customer.name);
    if (Array.isArray(customer?.aliases)) out.push(...customer.aliases);
  }
  return out.filter(Boolean);
}

function providerErrorMessage(error) {
  const code = error?.code || '';
  switch (code) {
    case 'no_key': return tr('errors.noKey');
    case 'bad_key': return tr('errors.badKey');
    case 'quota': return tr('errors.quota');
    case 'timeout': return tr('errors.timeout');
    case 'network': return tr('errors.network');
    case 'model_missing': return tr('errors.modelMissing');
    case 'server': return tr('errors.server');
    case 'bad_response': return tr('errors.badResponse');
    default: return tr('errors.provider');
  }
}

function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollTop() {
  if (typeof window === 'undefined') return;
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

/* ---------- notice ---------- */

export function showNotice(message, duration = 4000) {
  const notice = document.getElementById('notice');
  if (!notice) return;
  notice.textContent = message;
  notice.hidden = false;
  notice.style.animation = 'none';
  void notice.offsetWidth;
  notice.style.animation = '';
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    notice.hidden = true;
  }, duration);
}

/* ---------- router / render scheduler ---------- */

export function getCurrentScreen() {
  return ui.route.screen;
}

function navigate(screen, extra = {}) {
  if (!SCREEN_IDS[screen]) return false;
  const page = extra.page === 'voice' || extra.page === 'security' ? extra.page : 'root';
  ui.route = {
    screen,
    id: extra.id ?? null,
    period: REPORT_PERIODS.includes(extra.period) ? extra.period : (ui.route.period || 'today'),
    page
  };
  ui.voiceModeOverride = null;
  closeTyping({ restoreFocus: false });
  closeSheet({ restoreFocus: false });
  renderAll();
  scrollTop();
  return true;
}

function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  Promise.resolve().then(() => {
    renderQueued = false;
    renderAll();
  });
}

function renderAll() {
  renderChrome();
  renderShell();
  renderCustomersList();
  renderReports();
  renderCustomer();
  renderSettings();
  updateMicUi();
}

function renderChrome() {
  const back = document.getElementById('back');
  if (back) back.hidden = ui.route.screen === 'home';

  const activeNav = ui.route.screen === 'reports'
    ? 'reports'
    : ui.route.screen === 'settings'
      ? 'settings'
      : 'home';

  document.querySelectorAll('.dock [data-nav]').forEach((item) => {
    const nav = item.dataset.nav;
    if (nav === 'mic' || nav === 'type') return;
    const active = nav === activeNav;
    item.classList.toggle('is-active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });

  document.querySelectorAll('.screen').forEach((screen) => {
    const active = screen.dataset.screen === ui.route.screen;
    screen.hidden = !active;
    screen.classList.toggle('is-active', active);
  });
}

function renderShell() {
  const entries = roster();
  const total = totalPending();
  const owe = entries.filter((entry) => entry.balance > 0).length;
  const today = summaryToday();

  const totalEl = document.getElementById('total');
  if (totalEl) totalEl.textContent = formatRupees(total);

  const customerCountEl = document.getElementById('customerCount');
  if (customerCountEl) customerCountEl.textContent = String(entries.length);

  const oweCountEl = document.getElementById('oweCount');
  if (oweCountEl) oweCountEl.textContent = String(owe);

  const badgeEl = document.getElementById('customerBadge');
  if (badgeEl) badgeEl.textContent = String(entries.length);

  const creditEl = document.getElementById('todayCredit');
  if (creditEl) creditEl.textContent = formatRupees(today.credit);

  const receivedEl = document.getElementById('todayReceived');
  if (receivedEl) receivedEl.textContent = formatRupees(today.payment);

  const settings = currentSettings();
  const mode = normalizeAutomation(state.automation);
  const sttResolved = resolveSttProvider(settings);
  const intentResolved = resolveIntentProvider(settings);
  const voiceHi = providerDisplayName(sttResolved.provider, 'hi');
  const voiceEn = providerDisplayName(sttResolved.provider, 'en');
  const aiHi = intentResolved ? providerDisplayName(intentResolved, 'hi') : t('status.ai.off', 'hi');
  const aiEn = intentResolved ? providerDisplayName(intentResolved, 'en') : t('status.ai.off', 'en');
  const statusTextEl = document.getElementById('statusText');
  if (statusTextEl) {
    statusTextEl.textContent = `${t('status.voice', 'hi')}: ${voiceHi} · ${t('status.ai', 'hi')}: ${aiHi} · ${t(`status.mode.${mode}`, 'hi')}`;
  }
  const statusTextEnEl = document.getElementById('statusTextEn');
  if (statusTextEnEl) {
    statusTextEnEl.textContent = `${t('status.voice', 'en')}: ${voiceEn} · ${t('status.ai', 'en')}: ${aiEn} · ${t(`status.mode.${mode}`, 'en')}`;
  }
}

/* ---------- home customers ---------- */

function renderCustomersList() {
  const sortRoot = document.getElementById('customerSort');
  if (sortRoot) {
    const sorts = [
      ['recent', 'customers.sortRecent'],
      ['name', 'customers.sortName'],
      ['balance', 'customers.sortBalance']
    ];
    sortRoot.innerHTML = sorts.map(([value, key]) => {
      const active = state.sort === value;
      return `<button class="chip${active ? ' is-active' : ''}" type="button" data-sort="${value}" aria-pressed="${active}">${esc(t(key, state.lang))}</button>`;
    }).join('');
    sortRoot.setAttribute('aria-label', pairLabel('reports.sort'));
  }

  const root = document.getElementById('customers');
  if (!root) return;

  const all = roster();
  const visible = sortCustomers(filterCustomers(all, ui.query), state.sort);
  const badgeEl = document.getElementById('customerBadge');
  if (badgeEl) badgeEl.textContent = String(all.length);

  if (!all.length) {
    root.innerHTML = `
      <div class="empty-state">
        <span class="empty-state__art" aria-hidden="true">${ic('wallet')}</span>
        <h3>${esc(t('empty.customers.title', state.lang))}<span>${esc(t('empty.customers.title', otherLang()))}</span></h3>
        <p>${esc(t('empty.customers.body', state.lang))}<span class="copy-en">${esc(t('empty.customers.body', otherLang()))}</span></p>
        <p class="empty-state__example">${esc(t('empty.customers.example', state.lang))}<span>${esc(t('empty.customers.example', otherLang()))}</span></p>
      </div>`;
    return;
  }

  if (!visible.length) {
    root.innerHTML = `
      <div class="empty-state">
        <span class="empty-state__art" aria-hidden="true">${ic('search')}</span>
        <h3>${esc(t('customers.noResults', state.lang))}<span>${esc(t('customers.noResults', otherLang()))}</span></h3>
        <p>${esc(t('customers.noResultsBody', state.lang))}<span class="copy-en">${esc(t('customers.noResultsBody', otherLang()))}</span></p>
        <button class="btn btn--sm" type="button" data-action="clear-search">${esc(tr('customers.clearSearch'))}</button>
      </div>`;
    return;
  }

  const latest = latestTxnMap(state.txns);
  const now = Date.now();
  root.innerHTML = visible.map((entry) => {
    const model = customerRowModel(entry, latest.get(entry.id) || null, { now, lang: state.lang });
    return `
      <button class="customer-row" type="button" data-customer-id="${esc(entry.id)}">
        <span class="avatar" aria-hidden="true">${esc(model.initial)}</span>
        <span class="customer-row__main">
          <span class="customer-row__name">${esc(model.name)}</span>
          <span class="customer-row__meta">${esc(model.subtitle || pairLabel('customers.label'))}</span>
        </span>
        <span class="customer-row__side">
          <span class="customer-row__amount ${model.amountClass}">${esc(model.amountText)}</span>
          <span class="customer-row__label">${esc(model.label)}</span>
        </span>
        <span class="customer-row__chevron" aria-hidden="true">${ic('chevron')}</span>
      </button>`;
  }).join('');
}

/* ---------- reports ---------- */

function renderReports() {
  const root = document.getElementById('screen-reports');
  if (!root) return;

  const period = REPORT_PERIODS.includes(ui.route.period) ? ui.route.period : 'today';
  const scoped = periodTxns(state.txns, period);
  const sum = totals(scoped);
  const sort = REPORT_SORTS.includes(ui.reportSort) ? ui.reportSort : 'newest';
  const sorted = sortEntries(scoped, sort);
  const customerMap = new Map(state.customers.map((customer) => [customer.id, customer]));

  const periodButtons = REPORT_PERIODS.map((value) => {
    const active = value === period;
    return `<button type="button" data-report-period="${value}" aria-pressed="${active}" class="${active ? 'is-active' : ''}">${esc(t(`reports.period.${value}`, state.lang))}</button>`;
  }).join('');

  const sortButtons = REPORT_SORTS.map((value) => {
    const active = value === sort;
    return `<button class="chip${active ? ' is-active' : ''}" type="button" data-report-sort="${value}" aria-pressed="${active}">${esc(t(`reports.sort.${value}`, state.lang))}</button>`;
  }).join('');

  const entriesHtml = sorted.length
    ? sorted.map((txn) => {
      const customer = customerMap.get(txn.customerId);
      const name = customer?.name || '—';
      const items = Array.isArray(txn.items) && txn.items.length ? txn.items.join(', ') : '';
      const detail = [items, txn.note].filter(Boolean).join(' · ');
      const when = `${formatRelativeDay(txn.at, state.lang)} · ${formatTime(txn.at)}`;
      const isPayment = txn.kind === 'payment';
      const sign = isPayment ? '−' : '+';
      return `
        <button class="entry-row" type="button"${customer ? ` data-customer-id="${esc(customer.id)}"` : ''}>
          <span class="entry-row__main">
            <span class="entry-row__name">${esc(name)}</span>
            <span class="entry-row__meta">${esc(detail || when)}</span>
            ${detail ? `<span class="entry-row__when">${esc(when)}</span>` : ''}
          </span>
          <span class="entry-row__amount ${isPayment ? 'is-payment' : 'is-credit'}">${sign}${esc(formatRupees(txn.amount))}</span>
        </button>`;
    }).join('')
    : `<div class="empty-state">
        <span class="empty-state__art" aria-hidden="true">${ic('chart')}</span>
        <h3>${esc(t('reports.noEntries', state.lang))}<span>${esc(t('reports.noEntries', otherLang()))}</span></h3>
        <p>${esc(t('reports.periodLabel', state.lang))}: ${esc(t(`reports.period.${period}`, state.lang))}</p>
      </div>`;

  root.innerHTML = `
    <div class="screen-intro">
      <p class="eyebrow">${esc(t('reports.title', state.lang))} <span>${esc(t('reports.title', otherLang()))}</span></p>
      <h2>${esc(t('reports.subtitle', state.lang))}</h2>
      <p class="screen-intro__sub">${esc(t('reports.subtitle', otherLang()))}</p>
    </div>

    <div class="segmented segmented--block" role="group" aria-label="${esc(pairLabel('reports.periodLabel'))}">
      ${periodButtons}
    </div>

    <article class="report-hero">
      <p class="report-hero__label">${bi('reports.netCredit')}</p>
      <p class="report-hero__amount">${esc(formatRupees(sum.net))}</p>
      <div class="report-hero__stats">
        <div>
          <span>${esc(tr('reports.totalCredit'))}</span>
          <strong class="text-danger">${esc(formatRupees(sum.credit))}</strong>
        </div>
        <div>
          <span>${esc(tr('reports.totalPayment'))}</span>
          <strong class="text-success">${esc(formatRupees(sum.payment))}</strong>
        </div>
        <div>
          <span>${esc(tr('reports.count'))}</span>
          <strong>${sum.count}</strong>
        </div>
      </div>
    </article>

    <div class="btn-row report-actions">
      <button class="btn btn--main" type="button" data-action="send-report">${ic('share')}<span>${esc(tr('reports.sendReport'))}</span></button>
      <button class="btn" type="button" data-action="show-dues">${ic('wallet')}<span>${esc(tr('reports.duesList'))}</span></button>
      <button class="btn" type="button" data-action="listen-report">${ic('mic')}<span>${esc(tr('buttons.listen'))}</span></button>
    </div>

    <section class="section">
      <div class="section-head">
        <h2>${esc(t('reports.entries', state.lang))} <span>${esc(t('reports.entries', otherLang()))}</span></h2>
        <span class="badge badge--neutral">${sum.count}</span>
      </div>
      <div class="chips" role="group" aria-label="${esc(pairLabel('reports.sort'))}">${sortButtons}</div>
      <div class="entry-list">${entriesHtml}</div>
    </section>

    ${renderBankPanel()}
    ${renderScanPanel()}`;
}

function currentBankRange() {
  const defaults = defaultBankRange();
  const from = ui.bankFrom || defaults.from;
  const to = ui.bankTo || defaults.to;
  return { from, to };
}

function bankRangeValid(from, to) {
  const fromTs = parseDateInput(from);
  const toTs = parseDateInput(to);
  return fromTs !== null && toTs !== null && fromTs <= toTs;
}

function renderBankPanel() {
  const { from, to } = currentBankRange();
  const valid = bankRangeValid(from, to);
  let preview = '';
  if (valid) {
    const data = buildBankStatement({
      customers: state.customers,
      txns: state.txns,
      from,
      to
    });
    const summary = data.summary;
    const stat = (labelKey, value, cls = '') => `
      <div class="bank-stat">
        <span>${esc(tr(labelKey))}</span>
        <strong class="${cls}">${esc(value)}</strong>
      </div>`;
    preview = `
      <div class="bank-preview">
        ${stat('bank.opening', formatRupees(summary.openingOutstanding))}
        ${stat('bank.creditGiven', formatRupees(summary.creditGiven), 'text-danger')}
        ${stat('bank.paymentsReceived', formatRupees(summary.paymentsReceived), 'text-success')}
        ${stat('bank.netMovement', formatRupees(summary.netMovement))}
        ${stat('bank.closing', formatRupees(summary.closingOutstanding))}
        ${stat('bank.entryCount', String(summary.entryCount))}
      </div>`;
  } else {
    preview = `<p class="inline-error" role="alert">${bi('bank.invalidRange')}</p>`;
  }

  return `
    <section class="section bank-panel" aria-labelledby="bankPanelTitle">
      <div class="section-head">
        <h2 id="bankPanelTitle">${esc(t('bank.panelTitle', state.lang))} <span>${esc(t('bank.panelTitle', otherLang()))}</span></h2>
        <span class="badge badge--info">${esc(tr('reports.milestone6'))}</span>
      </div>
      <p class="bank-panel__intro">${bi('bank.panelSubtitle')}</p>
      <div class="bank-range" role="group" aria-label="${esc(pairLabel('bank.rangeLabel'))}">
        <label class="field-stack">
          <span class="field-label">${esc(tr('bank.from'))}</span>
          <input class="input" type="date" data-bank-from value="${esc(from)}" aria-label="${esc(pairLabel('bank.from'))}">
        </label>
        <label class="field-stack">
          <span class="field-label">${esc(tr('bank.to'))}</span>
          <input class="input" type="date" data-bank-to value="${esc(to)}" aria-label="${esc(pairLabel('bank.to'))}">
        </label>
      </div>
      ${preview}
      <div class="btn-row bank-actions">
        <button class="btn btn--main" type="button" data-action="bank-csv">${ic('download')}<span>${esc(tr('bank.csvButton'))}</span></button>
        <button class="btn" type="button" data-action="bank-print">${ic('printer')}<span>${esc(tr('bank.printButton'))}</span></button>
      </div>
      <p class="sheet-note">${esc(tr('bank.periodNote'))}</p>
    </section>`;
}

function renderScanPanel() {
  return `
    <section class="section scan-panel" aria-labelledby="scanPanelTitle">
      <div class="section-head">
        <h2 id="scanPanelTitle">${esc(t('reports.comingScan', state.lang))} <span>${esc(t('reports.comingScan', otherLang()))}</span></h2>
        <span class="badge badge--info">${esc(tr('reports.milestone6'))}</span>
      </div>
      <article class="coming-card scan-card">
        <div class="coming-card__head">
          <span class="setting-row__icon" aria-hidden="true">${ic('camera')}</span>
          <span class="badge badge--neutral">${esc(tr('scan.takePhoto'))}</span>
        </div>
        <h3>${bi('reports.comingScan')}</h3>
        <p>${bi('reports.comingScanBody')}</p>
        <p class="sheet-note">${bi('scan.photoHint')}</p>
        <button class="btn btn--main btn--sm btn--block" type="button" data-action="scan-paper">${ic('camera')}<span>${esc(tr('scan.title'))}</span></button>
      </article>
    </section>`;
}

/* ---------- customer detail ---------- */

function txnDetails(txn) {
  const items = Array.isArray(txn.items) && txn.items.length ? txn.items.join(', ') : '';
  return [items, txn.note].filter(Boolean).join(' · ');
}

function renderTxnRow(txn, running = null) {
  const isPayment = txn.kind === 'payment';
  const kind = t(`ledger.${isPayment ? 'payment' : 'credit'}`, state.lang);
  const detail = txnDetails(txn);
  const when = `${formatRelativeDay(txn.at, state.lang)} · ${formatTime(txn.at)}`;
  const sign = isPayment ? '−' : '+';
  return `
    <article class="txn-row ${isPayment ? 'txn-row--payment' : 'txn-row--credit'}">
      <div class="txn-row__main">
        <div class="txn-row__top">
          <strong>${esc(kind)}</strong>
          <span class="txn-row__when">${esc(when)}</span>
        </div>
        ${detail ? `<p class="txn-row__meta">${esc(detail)}</p>` : ''}
        ${running !== null ? `<p class="txn-row__bal">${esc(tr('ledger.balance'))}: ${esc(formatRupees(running))}</p>` : ''}
      </div>
      <div class="txn-row__amount ${isPayment ? 'is-payment' : 'is-credit'}">${sign}${esc(formatRupees(txn.amount))}</div>
    </article>`;
}

function reminderHref(customer) {
  const message = reminderMessage(customer, state.lang);
  if (customer.phone) return waLink(customer.phone, message);
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

function renderCustomer() {
  const root = document.getElementById('screen-customer');
  if (!root) return;
  const customer = findCustomerById(ui.route.id);

  if (!customer) {
    root.innerHTML = `
      <div class="placeholder-panel">
        <span class="placeholder-panel__art" aria-hidden="true">${ic('user')}</span>
        <h2>${esc(t('lookup.notFound', state.lang))} <span>${esc(t('lookup.notFound', otherLang()))}</span></h2>
        <p>${esc(t('lookup.notFoundBody', state.lang))}</p>
        <button class="btn btn--main" type="button" data-action="go-home">${esc(tr('buttons.back'))}</button>
      </div>`;
    return;
  }

  const entry = roster().find((item) => item.id === customer.id) || { ...customer, balance: customerBalance(customer.id) };
  const balance = Number(entry.balance) || 0;
  const txns = customerTxns(customer.id);
  const balances = runningBalances(txns);
  const initial = customerInitial(customer.name);

  let balanceText = formatRupees(0);
  let balanceKind = 'is-clear';
  let balanceUnit = t('ledger.balanceClear', state.lang);
  if (balance > 0) {
    balanceText = formatRupees(balance);
    balanceKind = 'is-due';
    balanceUnit = t('ledger.due', state.lang);
  } else if (balance < 0) {
    balanceText = formatRupees(Math.abs(balance));
    balanceKind = 'is-advance';
    balanceUnit = t('ledger.advance', state.lang);
  }

  const history = txns.length
    ? txns.map((txn) => renderTxnRow(txn, balances[txn.id] ?? null)).join('')
    : `<div class="empty-state">
        <span class="empty-state__art" aria-hidden="true">${ic('file')}</span>
        <h3>${esc(t('empty.customer.title', state.lang))}<span>${esc(t('empty.customer.title', otherLang()))}</span></h3>
        <p>${esc(t('empty.customer.body', state.lang))}<span class="copy-en">${esc(t('empty.customer.body', otherLang()))}</span></p>
      </div>`;

  const phoneRow = customer.phone
    ? `<p class="detail-head__phone">${esc(formatPhone(customer.phone))}</p>`
    : `<p class="detail-head__phone detail-head__phone--empty">${esc(tr('customers.noPhone'))}</p>`;
  const callBtn = customer.phone
    ? `<a class="icon-btn" href="${esc(telLink(customer.phone))}" aria-label="${esc(tr('buttons.call'))}">${ic('phone')}</a>`
    : '';
  const aliases = Array.isArray(customer.aliases) && customer.aliases.length
    ? `<p class="detail-head__meta">${esc(customer.aliases.join(', '))}</p>`
    : '';
  const noteLine = customer.note
    ? `<p class="detail-head__meta">${esc(customer.note)}</p>`
    : '';

  root.innerHTML = `
    <div class="screen-intro">
      <p class="eyebrow">${esc(t('customers.label', state.lang))} <span>${esc(t('customers.label', otherLang()))}</span></p>
    </div>

    <article class="card detail-card">
      <div class="detail-head">
        <span class="avatar avatar--lg" aria-hidden="true">${esc(initial)}</span>
        <div class="detail-head__info">
          <h2>${esc(customer.name)}</h2>
          ${phoneRow}
          ${aliases}
          ${noteLine}
        </div>
        ${callBtn}
      </div>

      <div class="balance-card ${balanceKind}">
        <p class="balance-card__label">${bi('ledger.balance')}</p>
        <p class="balance-card__amount">${esc(balanceText)}</p>
        <p class="balance-card__unit">${esc(balanceUnit)}</p>
      </div>

      <div class="btn-row detail-actions">
        <button class="btn" type="button" data-action="edit-customer">${ic('edit')}<span>${esc(tr('customers.editDetails'))}</span></button>
        <a class="btn" href="${esc(reminderHref(customer))}" target="_blank" rel="noopener">${ic('share')}<span>${esc(tr('customers.sendReminder'))}</span></a>
      </div>
    </article>

    <section class="section">
      <div class="section-head">
        <h2>${esc(t('customers.history', state.lang))} <span>${esc(t('customers.history', otherLang()))}</span></h2>
        <span class="badge badge--neutral">${txns.length}</span>
      </div>
      <div class="txn-list">${history}</div>
    </section>`;
}

/* ---------- settings ---------- */

function optionButton({ attr, value, titleKey, bodyKey, active }) {
  return `
    <button class="option-row${active ? ' is-active' : ''}" type="button" ${attr}="${value}" aria-pressed="${active}">
      <span class="option-row__body">
        <strong>${esc(tr(titleKey))}</strong>
        <span>${esc(tr(bodyKey))}</span>
      </span>
      <span class="option-row__check" aria-hidden="true">${active ? ic('check') : ''}</span>
    </button>`;
}

function renderSettingsRoot(root) {
  if (!root) return;
  const mode = normalizeAutomation(state.automation);
  const theme = getStoredTheme();
  const lang = state.lang;

  const modeButtons = AUTOMATION_LIST.map((value) => optionButton({
    attr: 'data-automation',
    value,
    titleKey: `settings.automation.${value}`,
    bodyKey: `settings.automation.${value}Body`,
    active: value === mode
  })).join('');

  const themeButtons = THEMES.map((value) => optionButton({
    attr: 'data-theme-setting',
    value,
    titleKey: `settings.appearance.${value}`,
    bodyKey: `settings.theme.${value}Body`,
    active: value === theme
  })).join('');

  const langButtons = optionButton({
    attr: 'data-lang-setting',
    value: 'hi',
    titleKey: 'settings.language.hindi',
    bodyKey: 'settings.language.hiBody',
    active: lang === 'hi'
  }) + optionButton({
    attr: 'data-lang-setting',
    value: 'en',
    titleKey: 'settings.language.english',
    bodyKey: 'settings.language.enBody',
    active: lang === 'en'
  });

  const settings = currentSettings();
  const voiceMode = voiceModeOf(settings);
  const sttResolved = resolveSttProvider(settings);
  const intentResolved = resolveIntentProvider(settings);
  const voiceSummary = `${t(`voice.mode.${voiceMode}`, state.lang)} · ${providerDisplayName(sttResolved.provider, state.lang)} · ${t('status.ai', state.lang)}: ${intentResolved ? providerDisplayName(intentResolved, state.lang) : t('voice.off', state.lang)}`;

  root.innerHTML = `
    <div class="screen-intro">
      <p class="eyebrow">${esc(t('settings.title', state.lang))} <span>${esc(t('settings.title', otherLang()))}</span></p>
      <h2>${esc(t('settings.subtitle', state.lang))}</h2>
      <p class="screen-intro__sub">${esc(t('settings.subtitle', otherLang()))}</p>
    </div>

    <section class="settings-group" aria-labelledby="settingsVoice">
      <h3 class="settings-group__title" id="settingsVoice">${esc(t('settings.pages.voiceAi'))} · ${esc(t('settings.pages.voiceAi', otherLang()))}</h3>
      <button class="setting-row" type="button" data-action="open-voice-settings">
        <span class="setting-row__icon" aria-hidden="true">${ic('mic')}</span>
        <span class="setting-row__body">
          <strong>${esc(t('settings.pages.voiceAi', state.lang))}</strong>
          <span>${esc(voiceSummary)}</span>
        </span>
        <span class="setting-row__value">${esc(tr('common.more'))} ${ic('chevron')}</span>
      </button>
    </section>

    <section class="settings-group" aria-labelledby="settingsBehavior">
      <h3 class="settings-group__title" id="settingsBehavior">${esc(t('settings.pages.behavior'))} · ${esc(t('settings.pages.behavior', otherLang()))}</h3>
      <div class="setting-options">${modeButtons}</div>
    </section>

    <section class="settings-group" aria-labelledby="settingsAppearance">
      <h3 class="settings-group__title" id="settingsAppearance">${esc(t('settings.pages.appearance'))} · ${esc(t('settings.pages.appearance', otherLang()))}</h3>
      <div class="setting-options">${themeButtons}</div>
    </section>

    <section class="settings-group" aria-labelledby="settingsLanguage">
      <h3 class="settings-group__title" id="settingsLanguage">${esc(t('settings.pages.language'))} · ${esc(t('settings.pages.language', otherLang()))}</h3>
      <div class="setting-options">${langButtons}</div>
    </section>

    <section class="settings-group" aria-labelledby="settingsBackup">
      <h3 class="settings-group__title" id="settingsBackup">${esc(t('settings.pages.backup'))} · ${esc(t('settings.pages.backup', otherLang()))}</h3>
      <button class="setting-row" type="button" data-action="export-backup">
        <span class="setting-row__icon" aria-hidden="true">${ic('download')}</span>
        <span class="setting-row__body">
          <strong>${esc(tr('backup.export'))}</strong>
          <span>${esc(tr('settings.backup.exportDesc'))}</span>
        </span>
      </button>
      <button class="setting-row" type="button" data-action="import-backup">
        <span class="setting-row__icon" aria-hidden="true">${ic('file')}</span>
        <span class="setting-row__body">
          <strong>${esc(tr('backup.import'))}</strong>
          <span>${esc(tr('settings.backup.importDesc'))}</span>
        </span>
      </button>
    </section>

    <section class="settings-group" aria-labelledby="settingsSecurity">
      <h3 class="settings-group__title" id="settingsSecurity">${esc(t('settings.pages.loginSecurity', state.lang))} · ${esc(t('settings.pages.loginSecurity', otherLang()))}</h3>
      <button class="setting-row" type="button" data-action="open-security">
        <span class="setting-row__icon" aria-hidden="true">${ic('shield')}</span>
        <span class="setting-row__body">
          <strong>${esc(t('settings.pages.loginSecurity', state.lang))}</strong>
          <span>${esc(tr('security.subtitle'))}</span>
        </span>
        <span class="setting-row__value">${esc(tr(hasAccount() ? 'security.accountTitle' : 'security.createTitle'))} ${ic('chevron')}</span>
      </button>
    </section>

    <p class="settings-note">${esc(t('settings.aboutNote', state.lang))}<span class="copy-en">${esc(t('settings.aboutNote', otherLang()))}</span></p>`;
}

/* ---------- Voice & AI settings ---------- */

function renderModeCard(value, active) {
  return `
    <button class="mode-card${active ? ' is-active' : ''}" type="button" data-voice-mode="${value}" aria-pressed="${active}">
      <span class="mode-card__title">${esc(tr(`voice.mode.${value}`))}</span>
      <span class="mode-card__body">${esc(tr(`voice.mode.${value}Body`))}</span>
    </button>`;
}

function renderProviderCard(provider, settings) {
  const id = provider.id;
  const saved = getKey(settings, id);
  const result = ui.providerTest[id];
  const testing = ui.providerTesting === id;
  const selected = [];
  if (settings.stt === id) selected.push(tr('voice.speech'));
  if (settings.intent === id) selected.push(tr('voice.ai'));
  const inUse = selected.length > 0;
  const sttModel = getModel(settings, provider, 'stt');
  const intentModel = getModel(settings, provider, 'intent');
  const helpKey = id === 'groq'
    ? 'providers.groqHelp'
    : id === 'gemini'
      ? 'providers.geminiHelp'
      : id === 'openai'
        ? 'providers.openaiKeyHelp'
        : 'providers.opencodeHelp';

  const opencodeExtra = id === 'opencode'
    ? `<label class="field-stack provider-proxy">
        <span class="field-label">${esc(tr('voice.proxyUrl'))}</span>
        <input class="input" type="url" data-opencode-base value="${esc(settings.opencodeBase || DEFAULT_OPENCODE_BASE)}" autocomplete="off" spellcheck="false" inputmode="url">
      </label>
      <p class="provider-card__note">${esc(tr('voice.proxyHelp'))} <code>npm run opencode-proxy</code></p>`
    : '';

  let statusHtml = '';
  if (result) {
    if (result.ok) {
      const modelsLine = [sttModel, intentModel].filter(Boolean).join(' / ');
      statusHtml = `<div class="provider-status is-ok" data-provider-status="${id}">
        <strong>${esc(tf('voice.keyWorks', { count: result.count }, state.lang))}</strong>
        ${modelsLine ? `<span>${esc(tr('voice.selectedModels'))}: ${esc(modelsLine)}</span>` : ''}
      </div>`;
    } else {
      statusHtml = `<div class="provider-status is-error" data-provider-status="${id}">${esc(tr('voice.keyFailed'))}: ${esc(result.message || '')}</div>`;
    }
  }

  return `
    <article class="provider-card${inUse ? ' is-in-use' : ''}" data-provider-card="${id}">
      <div class="provider-card__head">
        <div>
          <h3>${esc(providerDisplayName(provider))}${inUse ? ` <span class="badge">${esc(selected.join(' + '))}</span>` : ''}</h3>
          <p class="provider-card__note">${esc(provider.note || '')}</p>
        </div>
      </div>
      <label class="field-stack">
        <span class="field-label">${esc(tr('voice.key'))}${saved ? ` · ${esc(tr('voice.savedKey'))}` : ''}</span>
        <div class="key-row">
          <input class="input" type="password" data-provider-key="${id}" value="" placeholder="${esc(saved ? maskKey(saved) : tr('voice.keyPlaceholder'))}" autocomplete="off" spellcheck="false" aria-label="${esc(tr('voice.key'))} ${esc(providerDisplayName(provider))}">
          <button class="icon-btn icon-btn--sm" type="button" data-action="toggle-key" data-provider="${id}" aria-label="${esc(tr('auth.showPassword'))}" aria-pressed="false">${ic('eye')}</button>
        </div>
      </label>
      <div class="provider-card__meta">
        <span class="provider-saved">${esc(saved ? `${tr('voice.savedKey')}: ${maskKey(saved)}` : tr('voice.noKey'))}</span>
        ${provider.keyUrl ? `<a class="provider-link" href="${esc(provider.keyUrl)}" target="_blank" rel="noopener">${esc(tr('voice.getKey'))}</a>` : ''}
      </div>
      ${opencodeExtra}
      <div class="provider-card__buttons">
        <button class="btn btn--sm btn--main" type="button" data-action="test-provider" data-provider="${id}" ${testing ? 'disabled' : ''}>${esc(testing ? tr('voice.testing') : tr('voice.saveTest'))}</button>
        <button class="btn btn--sm" type="button" data-action="clear-provider" data-provider="${id}" ${saved ? '' : 'disabled'}>${esc(tr('voice.clear'))}</button>
      </div>
      ${statusHtml}
      <p class="provider-card__note">${esc(t(helpKey, state.lang))}</p>
    </article>`;
}

function renderVoiceModelField(settings, provider, capability) {
  if (!provider || provider.id === 'browser') return '';
  if (!provider.capabilities.includes(capability)) return '';
  const label = capability === 'stt' ? tr('voice.speechEngine') : tr('voice.aiUnderstanding');
  const value = getModel(settings, provider, capability);
  const placeholder = provider.models?.[capability] || '';
  return `
    <label class="field-stack">
      <span class="field-label">${esc(providerDisplayName(provider))} ${esc(label)} ${esc(tr('voice.modelsOptional'))}</span>
      <input class="input" type="text" data-model-provider="${esc(provider.id)}" data-model-capability="${capability}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false">
    </label>`;
}

function renderVoiceSettings(root) {
  if (!root) return;
  const settings = currentSettings();
  const derived = voiceModeOf(settings);
  const mode = ui.voiceModeOverride || derived;
  const sttResolved = resolveSttProvider(settings);
  const intentResolved = resolveIntentProvider(settings);
  const sttProvider = sttResolved.provider;
  const sttModel = sttProvider.id === 'browser' ? '' : getModel(settings, sttProvider, 'stt');
  const intentModel = intentResolved ? getModel(settings, intentResolved, 'intent') : '';
  const modeButtons = ['free', 'smart', 'custom'].map((value) => renderModeCard(value, mode === value)).join('');

  const speechOptions = [
    `<option value="browser" ${settings.stt === 'browser' ? 'selected' : ''}>${esc(tr('providers.browser'))}</option>`,
    ...cloudProviders()
      .filter((provider) => provider.capabilities.includes('stt'))
      .map((provider) => `<option value="${provider.id}" ${settings.stt === provider.id ? 'selected' : ''}>${esc(providerDisplayName(provider))}</option>`)
  ].join('');

  const intentOptions = [
    `<option value="off" ${settings.intent === 'off' ? 'selected' : ''}>${esc(tr('voice.off'))}</option>`,
    ...cloudProviders()
      .filter((provider) => provider.capabilities.includes('intent'))
      .map((provider) => `<option value="${provider.id}" ${settings.intent === provider.id ? 'selected' : ''}>${esc(providerDisplayName(provider))}</option>`)
  ].join('');

  const customPanel = mode === 'custom'
    ? `<section class="settings-group voice-custom">
        <h3 class="settings-group__title">${esc(tr('settings.pages.voiceAi'))} · ${esc(tr('voice.mode.custom'))}</h3>
        <div class="voice-custom__body">
          <label class="field-stack">
            <span class="field-label">${esc(tr('voice.speechEngine'))}</span>
            <select class="select" data-voice-stt>${speechOptions}</select>
          </label>
          <label class="field-stack">
            <span class="field-label">${esc(tr('voice.aiUnderstanding'))}</span>
            <select class="select" data-voice-intent>${intentOptions}</select>
          </label>
          ${renderVoiceModelField(settings, sttProvider, 'stt')}
          ${renderVoiceModelField(settings, intentResolved, 'intent')}
          <p class="sheet-note">${esc(tr('voice.modelsHint'))}</p>
        </div>
      </section>`
    : '';

  const providerCards = cloudProviders().map((provider) => renderProviderCard(provider, settings)).join('');
  const fallbackNote = sttResolved.fallbackFrom
    ? `<p class="voice-warning">${esc(tr('voice.fallbackNotice'))}</p>`
    : '';

  root.innerHTML = `
    <div class="voice-page-head">
      <button class="btn btn--sm btn--ghost" type="button" data-action="settings-root">${ic('back')}<span>${esc(tr('buttons.back'))}</span></button>
    </div>
    <div class="screen-intro">
      <p class="eyebrow">${esc(t('settings.pages.voiceAi', state.lang))} <span>${esc(t('settings.pages.voiceAi', otherLang()))}</span></p>
      <h2>${esc(t('settings.pages.voiceAi', state.lang))}</h2>
      <p class="screen-intro__sub">${esc(t('settings.voiceAi.body', state.lang))}</p>
    </div>

    <section class="voice-summary">
      <div class="voice-summary__row">
        <span>${esc(tr('voice.current'))}</span>
        <strong>${esc(tr(`voice.mode.${derived}`))}</strong>
      </div>
      <div class="voice-summary__row">
        <span>${esc(tr('voice.speech'))}</span>
        <strong>${esc(providerDisplayName(sttProvider))}${sttModel ? ` · ${esc(sttModel)}` : ''}</strong>
      </div>
      <div class="voice-summary__row">
        <span>${esc(tr('voice.ai'))}</span>
        <strong>${intentResolved ? `${esc(providerDisplayName(intentResolved))}${intentModel ? ` · ${esc(intentModel)}` : ''}` : esc(tr('voice.off'))}</strong>
      </div>
      ${fallbackNote}
    </section>

    <section class="settings-group voice-modes">
      <h3 class="settings-group__title">${esc(tr('voice.mode'))} · ${esc(tr('voice.current'))}</h3>
      <div class="mode-grid">${modeButtons}</div>
    </section>

    ${customPanel}

    <section class="voice-providers">
      <div class="section-head">
        <h2>${esc(tr('settings.voiceAi.providers'))}</h2>
      </div>
      <div class="provider-list">${providerCards}</div>
    </section>

    <p class="settings-note">${esc(tr('providers.help'))}<span class="copy-en">${esc(tr('settings.aboutNote'))}</span></p>`;
}

function renderSecuritySettings(root) {
  if (!root) return;
  const account = getAccount();
  let body;

  if (!account) {
    body = `
      <section class="card security-card">
        <span class="security-card__icon" aria-hidden="true">${ic('shield')}</span>
        <h3>${esc(tr('security.createTitle'))}</h3>
        <p class="sheet__sub">${bi('security.createBody')}</p>
        <form class="form-grid" data-form="security-create" novalidate>
          <label class="field-stack">
            <span class="field-label">${esc(tr('security.username'))}</span>
            <input class="input" name="username" type="text" placeholder="${esc(tr('security.usernamePlaceholder'))}" autocomplete="username" spellcheck="false" data-autofocus>
          </label>
          <label class="field-stack">
            <span class="field-label">${esc(tr('security.password'))}</span>
            <input class="input" name="password" type="password" placeholder="${esc(tr('security.passwordPlaceholder'))}" autocomplete="new-password">
          </label>
          <label class="field-stack">
            <span class="field-label">${esc(tr('security.confirm'))}</span>
            <input class="input" name="confirm" type="password" placeholder="${esc(tr('security.passwordPlaceholder'))}" autocomplete="new-password">
          </label>
          <p class="inline-error" data-security-error role="alert"></p>
          <button class="btn btn--main btn--block" type="submit">${ic('lock')}<span>${esc(tr('security.createBtn'))}</span></button>
        </form>
      </section>`;
  } else {
    const created = account.createdAt ? formatDate(account.createdAt, state.lang) : '';
    const guardOn = account.voiceGuard !== false;
    body = `
      <section class="card security-card security-account">
        <div class="security-account__head">
          <span class="avatar avatar--lg" aria-hidden="true">${esc(customerInitial(account.username))}</span>
          <div>
            <p class="eyebrow">${esc(tr('security.accountTitle'))}</p>
            <h3>${esc(account.username)}</h3>
            ${created ? `<p class="security-account__meta">${esc(created)}</p>` : ''}
          </div>
        </div>
        <button class="btn btn--main btn--block" type="button" data-act="lock-now">${ic('lock')}<span>${esc(tr('security.lockNow'))}</span></button>
      </section>

      <section class="card security-card">
        <label class="security-toggle">
          <span class="setting-row__body">
            <strong>${esc(tr('security.voiceGuard'))}</strong>
            <span>${esc(tr('security.voiceGuardBody'))}</span>
          </span>
          <input type="checkbox" data-act="voice-guard" ${guardOn ? 'checked' : ''} aria-label="${esc(pairLabel('security.voiceGuard'))}">
        </label>
      </section>

      <section class="card security-card">
        <details class="security-details">
          <summary>${esc(tr('security.changePassword'))}</summary>
          <form class="form-grid" data-form="security-change" novalidate>
            <label class="field-stack">
              <span class="field-label">${esc(tr('security.currentPassword'))}</span>
              <input class="input" name="current" type="password" autocomplete="current-password">
            </label>
            <label class="field-stack">
              <span class="field-label">${esc(tr('security.newPassword'))}</span>
              <input class="input" name="password" type="password" placeholder="${esc(tr('security.passwordPlaceholder'))}" autocomplete="new-password">
            </label>
            <label class="field-stack">
              <span class="field-label">${esc(tr('security.confirm'))}</span>
              <input class="input" name="confirm" type="password" autocomplete="new-password">
            </label>
            <p class="inline-error" data-security-error role="alert"></p>
            <button class="btn btn--block" type="submit">${esc(tr('security.changeBtn'))}</button>
          </form>
        </details>
        <details class="security-details security-details--danger">
          <summary>${esc(tr('security.removeLogin'))}</summary>
          <p class="sheet__sub">${esc(tr('security.removeBody'))}</p>
          <form class="form-grid" data-form="security-remove" novalidate>
            <label class="field-stack">
              <span class="field-label">${esc(tr('security.password'))}</span>
              <input class="input" name="password" type="password" autocomplete="current-password">
            </label>
            <p class="inline-error" data-security-error role="alert"></p>
            <button class="btn btn--danger btn--block" type="submit">${esc(tr('security.removeBtn'))}</button>
          </form>
        </details>
      </section>`;
  }

  root.innerHTML = `
    <div class="voice-page-head">
      <button class="btn btn--sm btn--ghost" type="button" data-action="settings-root">${ic('back')}<span>${esc(tr('buttons.back'))}</span></button>
    </div>
    <div class="screen-intro">
      <p class="eyebrow">${esc(t('settings.pages.loginSecurity', state.lang))} <span>${esc(t('settings.pages.loginSecurity', otherLang()))}</span></p>
      <h2>${esc(t('settings.pages.loginSecurity', state.lang))}</h2>
      <p class="screen-intro__sub">${esc(tr('security.subtitle'))}</p>
    </div>
    ${body}`;
}

function renderSettings() {
  const root = document.getElementById('screen-settings');
  if (!root) return;
  if (ui.route.screen === 'settings' && ui.route.page === 'voice') {
    renderVoiceSettings(root);
    return;
  }
  if (ui.route.screen === 'settings' && ui.route.page === 'security') {
    renderSecuritySettings(root);
    return;
  }
  renderSettingsRoot(root);
}

/* ---------- sheets ---------- */

function sheetHead(title, sub = '') {
  return `
    <div class="sheet__grab" aria-hidden="true"></div>
    <div class="sheet__head">
      <div>
        ${sub ? `<p class="eyebrow">${sub}</p>` : ''}
        <h2>${title}</h2>
      </div>
      <button class="icon-btn icon-btn--sm" type="button" data-close aria-label="${esc(tr('buttons.close'))}">${ic('close')}</button>
    </div>`;
}

function closeButton(labelKey = 'buttons.close', block = true) {
  return `<button class="btn${block ? ' btn--block' : ''}" type="button" data-close>${esc(tr(labelKey))}</button>`;
}

function renderSummaryRow(labelKey, valueHtml) {
  return `<div class="summary-row"><span class="summary-row__label">${bi(labelKey)}</span><span class="summary-row__value">${valueHtml}</span></div>`;
}

function renderSheetMarkup(view) {
  if (!view || typeof view !== 'object') return '';

  if (view.type === 'status') {
    const mode = normalizeAutomation(state.automation);
    const settings = currentSettings();
    const sttResolved = resolveSttProvider(settings);
    const intentResolved = resolveIntentProvider(settings);
    return `
      ${sheetHead(esc(tr('sheets.status.allReady')), `${esc(t('sheets.status.title'))} · ${esc(t('sheets.status.title', otherLang()))}`)}
      <div class="sheet__body">
        <div class="status-grid">
          <div class="status-item">
            <span class="status-item__label">${esc(pairLabel('status.voice'))}</span>
            <span class="status-item__value"><span class="dot" aria-hidden="true"></span>${esc(providerDisplayName(sttResolved.provider, state.lang))}</span>
          </div>
          <div class="status-item">
            <span class="status-item__label">${esc(pairLabel('status.ai'))}</span>
            <span class="status-item__value"><span class="dot ${intentResolved ? '' : 'dot--idle'}" aria-hidden="true"></span>${esc(intentResolved ? providerDisplayName(intentResolved, state.lang) : t('status.ai.off', state.lang))}</span>
          </div>
          <div class="status-item">
            <span class="status-item__label">${esc(pairLabel('status.mode'))}</span>
            <span class="status-item__value"><span class="dot" aria-hidden="true"></span>${esc(t(`status.mode.${mode}`, state.lang))}</span>
          </div>
          <div class="status-item">
            <span class="status-item__label">${esc(pairLabel('status.data'))}</span>
            <span class="status-item__value"><span class="dot" aria-hidden="true"></span>${esc(t('sheets.status.onDevice', state.lang))}</span>
          </div>
        </div>
        <p class="sheet__sub">${esc(t('sheets.status.noAccount', state.lang))}<span class="copy-en">${esc(t('sheets.status.noAccount', otherLang()))}</span></p>
      </div>`;
  }

  if (view.type === 'confirm') {
    const cmd = view.command || {};
    const isPayment = cmd.intent === 'add_payment';
    const isNew = Boolean(view.isNewCustomer);
    const title = isNew ? esc(tr('confirm.titleNew')) : esc(tr('confirm.title'));
    const sub = isNew
      ? esc(tr('confirm.bodyNew', { name: view.customerName }))
      : `${esc(t('confirm.title', state.lang))} · ${esc(t('confirm.title', otherLang()))}`;
    const items = Array.isArray(cmd.items) ? cmd.items.filter(Boolean) : [];
    return `
      ${sheetHead(title, sub)}
      <div class="sheet__body">
        <div class="summary-list">
          ${renderSummaryRow('confirm.direction', `<span class="badge ${isPayment ? 'badge--success' : 'badge--danger'}">${esc(tr(isPayment ? 'ledger.payment' : 'ledger.credit'))}</span>`)}
          ${renderSummaryRow('confirm.customer', `<span class="summary-row__name">${esc(view.customerName)}</span>${isNew ? ` <span class="badge badge--info">${esc(tr('confirm.newCustomerBadge'))}</span>` : ''}`)}
          <div class="confirm-amount">${esc(formatRupees(cmd.amount))}</div>
          ${items.length ? renderSummaryRow('confirm.items', esc(items.join(', '))) : ''}
          ${renderSummaryRow('confirm.heard', esc(view.transcript || '—'))}
        </div>
        ${view.reason === 'high_value' ? `<p class="sheet-note">${esc(tr('confirm.highValue'))}<span class="copy-en">${esc(t('confirm.highValue', otherLang()))}</span></p>` : ''}
        <div class="sheet-actions">
          <button class="btn" type="button" data-close>${esc(tr('buttons.cancel'))}</button>
          <button class="btn btn--main" type="button" data-action="create" data-autofocus>${esc(tr(isNew ? 'buttons.create' : 'buttons.confirm'))}</button>
        </div>
      </div>`;
  }

  if (view.type === 'problem') {
    const hint = view.hint || 'unknown';
    return `
      ${sheetHead(esc(tr('hint.title')), esc(pairLabel('hint.title')))}
      <div class="sheet__body">
        <p class="sheet-message">${esc(tr(`hint.${hint}`))}<span class="copy-en">${esc(t(`hint.${hint}`, otherLang()))}</span></p>
        <p class="sheet-note">${esc(tr('hint.examples'))}</p>
        ${closeButton()}
      </div>`;
  }

  if (view.type === 'two') {
    return `
      ${sheetHead(esc(tr('hint.title')), esc(pairLabel('hint.title')))}
      <div class="sheet__body">
        <p class="sheet-message">${esc(tr('hint.two_customers'))}<span class="copy-en">${esc(t('hint.two_customers', otherLang()))}</span></p>
        <p class="sheet-note">${esc(tr('hint.examples'))}</p>
        ${closeButton()}
      </div>`;
  }

  if (view.type === 'pick') {
    const rows = (view.candidates || []).map((candidate) => {
      const bal = Number(candidate.balance) || 0;
      const aliases = Array.isArray(candidate.aliases) && candidate.aliases.length ? candidate.aliases.join(', ') : '';
      const meta = [aliases, candidate.note].filter(Boolean).join(' · ');
      let label = tr('ledger.balanceClear');
      let cls = '';
      if (bal > 0) { label = tr('ledger.due'); cls = 'text-danger'; }
      else if (bal < 0) { label = tr('ledger.advance'); cls = 'text-success'; }
      return `
        <button class="pick-row" type="button" data-candidate-id="${esc(candidate.id)}">
          <span class="avatar avatar--soft" aria-hidden="true">${esc(customerInitial(candidate.name))}</span>
          <span class="pick-row__main">
            <strong>${esc(candidate.name)}</strong>
            ${meta ? `<span class="pick-row__meta">${esc(meta)}</span>` : ''}
          </span>
          <span class="pick-row__side">
            <strong class="${cls}">${esc(formatRupees(Math.abs(bal)))}</strong>
            <span>${esc(label)}</span>
          </span>
        </button>`;
    }).join('');
    return `
      ${sheetHead(esc(tr('pick.title')), esc(pairLabel('pick.title')))}
      <div class="sheet__body">
        <p class="sheet__sub">${esc(t('pick.body', state.lang))}<span class="copy-en">${esc(t('pick.body', otherLang()))}</span></p>
        <div class="pick-list">${rows}</div>
        <button class="btn btn--block" type="button" data-close>${esc(tr('buttons.cancel'))}</button>
      </div>`;
  }

  if (view.type === 'success') {
    const isPayment = view.kind === 'payment';
    const balance = Number(view.balance) || 0;
    let balanceLine = tr('success.clear');
    if (balance > 0) balanceLine = tr('success.stillToCollect', { amount: formatRupees(balance) });
    else if (balance < 0) balanceLine = tr('success.advanceWith', { amount: formatRupees(Math.abs(balance)) });
    const items = Array.isArray(view.items) ? view.items.filter(Boolean) : [];
    return `
      <div class="sheet__grab" aria-hidden="true"></div>
      <div class="sheet__body success-sheet">
        <span class="success-mark" aria-hidden="true">${ic('check')}</span>
        <p class="eyebrow">${esc(tr(isPayment ? 'ledger.payment' : 'ledger.credit'))}</p>
        <h2>${esc(tr(isPayment ? 'success.paymentTitle' : 'success.creditTitle'))}</h2>
        <p class="success-amount">${esc(formatRupees(view.amount))}</p>
        <p class="success-customer">
          ${esc(view.customerName)}
          ${view.newCustomer ? `<span class="badge badge--success">${esc(tr('success.newCustomer'))}</span>` : ''}
        </p>
        <p class="success-balance">${esc(balanceLine)}</p>
        ${items.length ? `<p class="success-meta"><strong>${esc(tr('confirm.items'))}:</strong> ${esc(items.join(', '))}</p>` : ''}
        ${view.transcript ? `<p class="success-meta"><strong>${esc(tr('confirm.heard'))}:</strong> ${esc(view.transcript)}</p>` : ''}
        <div class="btn-row sheet-actions">
          <button class="btn btn--danger" type="button" data-action="undo-success">${ic('back')}<span>${esc(tr('buttons.undo'))}</span></button>
          <button class="btn" type="button" data-action="listen-success">${ic('mic')}<span>${esc(tr('buttons.listen'))}</span></button>
        </div>
        <button class="btn btn--main btn--block" type="button" data-close data-autofocus>${esc(tr('buttons.close'))}</button>
      </div>`;
  }

  if (view.type === 'lookup') {
    const customer = findCustomerById(view.customerId);
    if (!customer) {
      return renderSheetMarkup({ type: 'problem', hint: 'no_such_customer' });
    }
    const balance = customerBalance(customer.id);
    const recent = customerTxns(customer.id).slice(0, 5);
    const absBalance = formatRupees(Math.abs(balance));
    let label = tr('ledger.balanceClear');
    let cls = '';
    if (balance > 0) { label = tr('ledger.due'); cls = 'text-danger'; }
    else if (balance < 0) { label = tr('ledger.advance'); cls = 'text-success'; }
    const recentHtml = recent.length
      ? recent.map((txn) => renderTxnRow(txn)).join('')
      : `<p class="sheet-note">${esc(tr('lookup.noEntries'))}</p>`;
    return `
      ${sheetHead(esc(tr('lookup.title')), `${esc(customer.name)}${customer.phone ? ` · ${esc(formatPhone(customer.phone))}` : ''}`)}
      <div class="sheet__body">
        <div class="lookup-balance">
          <span class="summary-row__label">${bi('ledger.balance')}</span>
          <strong class="lookup-balance__amount ${cls}">${esc(absBalance)}</strong>
          <span class="badge ${balance > 0 ? 'badge--danger' : balance < 0 ? 'badge--success' : 'badge--neutral'}">${esc(label)}</span>
        </div>
        <h3 class="sheet-section-title">${esc(tr('lookup.recent'))}</h3>
        <div class="txn-list">${recentHtml}</div>
        ${closeButton()}
      </div>`;
  }

  if (view.type === 'dues') {
    const entries = roster()
      .filter((entry) => Math.abs(Number(entry.balance) || 0) > 0)
      .sort((a, b) => (Number(b.balance) || 0) - (Number(a.balance) || 0));
    const dues = entries.filter((entry) => entry.balance > 0);
    const advances = entries.filter((entry) => entry.balance < 0);
    const totalDue = dues.reduce((sum, entry) => sum + entry.balance, 0);
    const row = (entry) => {
      const due = entry.balance > 0;
      return `
        <button class="dues-row" type="button" data-customer-id="${esc(entry.id)}">
          <span class="avatar avatar--soft" aria-hidden="true">${esc(customerInitial(entry.name))}</span>
          <span class="dues-row__main">
            <strong>${esc(entry.name)}</strong>
            <span>${esc(due ? tr('dues.dueLabel') : tr('dues.advanceLabel'))}</span>
          </span>
          <strong class="${due ? 'text-danger' : 'text-success'}">${esc(formatRupees(Math.abs(entry.balance)))}</strong>
        </button>`;
    };
    const body = entries.length
      ? `
        ${dues.length ? `<div class="pick-list">${dues.map(row).join('')}</div>
          <div class="summary-row summary-row--total"><span class="summary-row__label">${esc(tr('ledger.totalDue'))}</span><span class="summary-row__value">${esc(formatRupees(totalDue))}</span></div>` : ''}
        ${advances.length ? `<h3 class="sheet-section-title">${esc(tr('dues.advances'))}</h3><div class="pick-list">${advances.map(row).join('')}</div>` : ''}
        ${!dues.length ? `<p class="sheet-note">${esc(tr('reports.noDues'))}</p>` : ''}`
      : `<p class="sheet-note">${esc(tr('reports.noDues'))}</p>`;
    return `
      ${sheetHead(esc(tr('dues.title')), esc(pairLabel('dues.title')))}
      <div class="sheet__body">
        ${body}
        ${closeButton()}
      </div>`;
  }

  if (view.type === 'help') {
    const examples = ['help.ex1', 'help.ex2', 'help.ex3', 'help.ex4', 'help.ex5', 'help.ex6'];
    return `
      ${sheetHead(esc(tr('help.title')), esc(pairLabel('help.title')))}
      <div class="sheet__body">
        <p class="sheet-message">${esc(tr('help.body'))}<span class="copy-en">${esc(t('help.body', otherLang()))}</span></p>
        <h3 class="sheet-section-title">${esc(tr('help.examplesTitle'))}</h3>
        <ul class="help-list">
          ${examples.map((key) => `<li><code>${esc(t(key, state.lang))}</code></li>`).join('')}
        </ul>
        ${closeButton()}
      </div>`;
  }

  if (view.type === 'customer-edit') {
    const customer = findCustomerById(view.customerId);
    if (!customer) return renderSheetMarkup({ type: 'problem', hint: 'no_such_customer' });
    const aliases = Array.isArray(customer.aliases) ? customer.aliases.join(', ') : '';
    return `
      ${sheetHead(esc(tr('customers.editDetails')), esc(customer.name))}
      <div class="sheet__body">
        <form class="form-grid" data-form="customer-edit" novalidate>
          <label class="field-stack">
            <span class="field-label">${esc(tr('customers.name'))} *</span>
            <input class="input" name="name" type="text" value="${esc(customer.name)}" required autocomplete="off" data-autofocus>
          </label>
          <label class="field-stack">
            <span class="field-label">${esc(tr('customers.aliasesTitle'))}</span>
            <input class="input" name="aliases" type="text" value="${esc(aliases)}" placeholder="${esc(tr('customers.aliasesHint'))}" autocomplete="off">
          </label>
          <label class="field-stack">
            <span class="field-label">${esc(tr('customers.note'))}</span>
            <input class="input" name="note" type="text" value="${esc(customer.note || '')}" placeholder="${esc(tr('customers.notePlaceholder'))}" autocomplete="off">
          </label>
          <label class="field-stack">
            <span class="field-label">${esc(tr('customers.phone'))}</span>
            <input class="input" name="phone" type="tel" value="${esc(customer.phone || '')}" placeholder="${esc(tr('customers.phonePlaceholder'))}" inputmode="tel" autocomplete="off">
          </label>
          <p class="sheet-note">${esc(tr('customers.aliasesHint'))}</p>
          <div class="sheet-actions">
            <button class="btn" type="button" data-close>${esc(tr('buttons.cancel'))}</button>
            <button class="btn btn--main" type="submit">${esc(tr('buttons.save'))}</button>
          </div>
        </form>
      </div>`;
  }

  if (view.type === 'voice-auth') {
    const transcript = String(view.transcript ?? view.result?.transcript ?? '').trim();
    return `
      ${sheetHead(esc(tr('gate.title')), esc(pairLabel('gate.title')))}
      <div class="sheet__body">
        <p class="sheet-message">${bi('gate.body')}</p>
        <div class="gate-heard">
          <span class="summary-row__label">${bi('gate.heard')}</span>
          <p>${esc(transcript || '—')}</p>
        </div>
        <form class="form-grid" data-form="voice-auth" novalidate>
          <label class="field-stack">
            <span class="field-label">${esc(tr('security.password'))}</span>
            <input id="voiceAuthPass" class="input" name="password" type="password" placeholder="${esc(tr('auth.passwordPlaceholder'))}" autocomplete="current-password" data-autofocus>
          </label>
          <p id="voiceAuthError" class="inline-error" role="alert"></p>
          <div class="sheet-actions">
            <button class="btn" type="button" data-close>${esc(tr('buttons.cancel'))}</button>
            <button class="btn btn--main" type="submit">${esc(tr('gate.submit'))}</button>
          </div>
        </form>
        <p class="sheet-note">${esc(tr('gate.note'))}<span class="copy-en">${esc(t('gate.note', otherLang()))}</span></p>
      </div>`;
  }

  if (view.type === 'voice-error') {
    const heard = String(view.heard ?? '').trim();
    return `
      ${sheetHead(esc(tr('voiceError.title')), esc(pairLabel('voiceError.title')))}
      <div class="sheet__body">
        <p class="sheet-message">${esc(view.message || tr('errors.micFailed'))}<span class="copy-en">${esc(tr('voiceError.body'))}</span></p>
        ${heard ? `<div class="gate-heard"><span class="summary-row__label">${bi('gate.heard')}</span><p>${esc(heard)}</p></div>` : ''}
        <div class="sheet-actions">
          <button class="btn" type="button" data-action="voice-type-instead">${ic('type')}<span>${esc(tr('voiceError.typeInstead'))}</span></button>
          <button class="btn btn--main" type="button" data-action="voice-retry">${ic('mic')}<span>${esc(tr('voiceError.tryAgain'))}</span></button>
        </div>
      </div>`;
  }

  if (view.type === 'scan') {
    return `
      ${sheetHead(esc(tr('scan.title')), esc(pairLabel('scan.title')))}
      <div class="sheet__body">
        <p class="sheet__sub">${bi('scan.subtitle')}</p>
        <input type="file" data-scan-file accept="image/*" capture="environment" hidden aria-label="${esc(pairLabel('scan.uploadedLabel'))}">
        ${view.error ? `<p class="inline-error" role="alert">${esc(tr(view.error))}</p>` : ''}
        <button class="btn btn--main btn--block scan-pick-btn" type="button" data-action="scan-pick">${ic('camera')}<span>${esc(tr('scan.takePhoto'))}</span></button>
        <p class="sheet-note">${esc(tr('scan.photoHint'))}<span class="copy-en">${esc(t('scan.photoHint', otherLang()))}</span></p>
        <p class="sheet-note">${esc(tr('scan.noKeyShort'))}<span class="copy-en">${esc(t('scan.noKeyShort', otherLang()))}</span></p>
        ${closeButton()}
      </div>`;
  }

  if (view.type === 'scan-loading') {
    return `
      ${sheetHead(esc(tr('scan.reading')), esc(pairLabel('scan.title')))}
      <div class="sheet__body scan-loading" role="status" aria-live="polite">
        <span class="scan-spinner" aria-hidden="true">${ic('camera')}</span>
        <p class="sheet-message">${esc(tr('scan.reading'))}</p>
        <p class="sheet-note">${esc(tr('scan.readingHint'))}</p>
      </div>`;
  }

  if (view.type === 'scan-review') {
    const entries = Array.isArray(view.entries) ? view.entries : [];
    const selectedCount = entries.filter((entry) => entry.checked !== false).length;
    const rows = entries.map((entry, index) => {
      const isPayment = entry.kind === 'payment';
      const items = Array.isArray(entry.items) && entry.items.length ? entry.items.join(', ') : '';
      const dateLabel = entry.at ? formatDate(entry.at, state.lang) : '';
      const meta = [items, dateLabel].filter(Boolean).join(' · ');
      return `
        <label class="scan-row">
          <input type="checkbox" data-scan-check="${index}" ${entry.checked !== false ? 'checked' : ''}>
          <span class="scan-row__main">
            <span class="scan-row__name">${esc(entry.name)}</span>
            <span class="scan-row__meta">
              <span class="badge ${isPayment ? 'badge--success' : 'badge--danger'}">${esc(tr(isPayment ? 'ledger.payment' : 'ledger.credit'))}</span>
              ${meta ? `<span>${esc(meta)}</span>` : ''}
            </span>
          </span>
          <span class="scan-row__amount ${isPayment ? 'is-payment' : 'is-credit'}">${esc(formatRupees(entry.amount))}</span>
        </label>`;
    }).join('');
    return `
      ${sheetHead(esc(tr('scan.reviewTitle')), esc(pairLabel('scan.detected')))}
      <div class="sheet__body">
        <p class="sheet__sub">${bi('scan.reviewHint')}</p>
        <div class="scan-list">${rows}</div>
        <p class="scan-summary" data-scan-summary>${esc(tf('scan.reviewSummary', { count: entries.length, selected: selectedCount }, state.lang))}</p>
        <div class="sheet-actions">
          <button class="btn" type="button" data-close>${esc(tr('buttons.close'))}</button>
          <button class="btn btn--main" type="button" data-action="scan-import" ${selectedCount ? '' : 'disabled'}>${esc(tf('scan.confirmCount', { count: selectedCount }, state.lang))}</button>
        </div>
      </div>`;
  }

  return '';
}

function openSheet(view) {
  const root = document.getElementById('sheet');
  if (!root) return;
  if (!ui.view) lastFocus = document.activeElement;
  ui.view = view;
  root.innerHTML = renderSheetMarkup(view);
  root.hidden = false;
  const focusTarget = root.querySelector('[data-autofocus]')
    || root.querySelector('input, textarea, select, [data-close], button');
  if (focusTarget) {
    setTimeout(() => {
      if (ui.view === view && focusTarget.isConnected) {
        focusTarget.focus({ preventScroll: true });
      }
    }, 0);
  }
}

function closeSheet({ restoreFocus = true } = {}) {
  const root = document.getElementById('sheet');
  if (!root) return;
  if (!ui.view && root.hidden) return;
  cancelSpeech();
  ui.view = null;
  root.hidden = true;
  root.innerHTML = '';
  if (restoreFocus && lastFocus && typeof lastFocus.focus === 'function') {
    try {
      lastFocus.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
  lastFocus = null;
}

/* ---------- typing sheet ---------- */

function openTyping(prefill = null, { fallback = false } = {}) {
  const root = document.getElementById('typingSheet');
  const input = document.getElementById('text');
  if (ui.typingOpen && input) {
    if (prefill !== null) {
      input.value = String(prefill);
      input.select();
    }
    if (fallback) ui.voiceTypingFallback = true;
    input.focus({ preventScroll: true });
    return;
  }
  if (!root) return;
  lastTypingFocus = document.activeElement;
  ui.typingOpen = true;
  ui.voiceTypingFallback = Boolean(fallback);
  const initial = prefill === null || prefill === undefined ? '' : String(prefill);
  root.innerHTML = `
    <div class="typing-panel" role="dialog" aria-modal="true" aria-labelledby="typingTitle">
      <div class="sheet__head">
        <div>
          <p class="eyebrow">${esc(t('typing.title', state.lang))} · ${esc(t('typing.title', otherLang()))}</p>
          <h2 id="typingTitle">${esc(tr('typing.title'))}</h2>
          <p class="sheet__sub">${esc(fallback ? tr('voiceError.typingHint') : tr('typing.body'))}</p>
        </div>
        <button class="icon-btn icon-btn--sm" type="button" data-close-typing aria-label="${esc(tr('buttons.close'))}">${ic('close')}</button>
      </div>
      <form id="typingForm" class="typing-form" autocomplete="off">
        <label class="field field--typing">
          <span class="sr-only">${esc(pairLabel('typing.title'))}</span>
          <input id="text" name="text" type="text" value="${esc(initial)}" placeholder="${esc(tr('ledger.examplePlaceholder'))}" autocomplete="off" enterkeyhint="send">
        </label>
        <button id="send" class="btn btn--main btn--icon" type="submit" aria-label="${esc(tr('buttons.send'))}">${ic('send')}</button>
      </form>
      ${fallback ? `<div class="typing-fallback"><button class="btn btn--sm" type="button" data-action="voice-retry">${ic('mic')}<span>${esc(tr('voiceError.tryAgain'))}</span></button></div>` : ''}
      <p class="typing-hint">${esc(tr('typing.hint'))}</p>
    </div>`;
  root.hidden = false;
  setTimeout(() => {
    const nextInput = document.getElementById('text');
    if (nextInput) {
      if (initial) nextInput.select();
      nextInput.focus({ preventScroll: true });
    }
  }, 0);
}

function closeTyping({ restoreFocus = true } = {}) {
  const root = document.getElementById('typingSheet');
  if (!root) return;
  if (!ui.typingOpen && root.hidden) return;
  ui.typingOpen = false;
  ui.voiceTypingFallback = false;
  root.hidden = true;
  root.innerHTML = '';
  if (restoreFocus && lastTypingFocus && typeof lastTypingFocus.focus === 'function') {
    try {
      lastTypingFocus.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  }
  lastTypingFocus = null;
}

/* ---------- speech ---------- */

function speakOut(text, lang = 'hi') {
  initVoices();
  speakText(text, { lang }).then((ok) => {
    if (!ok) showNotice(tr('speech.unsupported'));
  }).catch(() => {
    showNotice(tr('speech.unsupported'));
  });
}

function speakSuccess() {
  if (!ui.view || ui.view.type !== 'success') return;
  const vars = { customer: ui.view.customerName, amount: String(ui.view.amount) };
  const key = ui.view.kind === 'payment' ? 'speech.paymentSaved' : 'speech.creditSaved';
  const text = `${tf(key, vars, 'hi')} ${tf(key, vars, 'en')}`;
  speakOut(text, 'hi');
}

function speakReport() {
  const period = REPORT_PERIODS.includes(ui.route.period) ? ui.route.period : 'today';
  const sum = totals(periodTxns(state.txns, period));
  const hiVars = {
    period: t(`reports.period.${period}`, 'hi'),
    credit: formatRupees(sum.credit),
    payment: formatRupees(sum.payment)
  };
  const enVars = {
    period: t(`reports.period.${period}`, 'en'),
    credit: formatRupees(sum.credit),
    payment: formatRupees(sum.payment)
  };
  const text = `${tf('speech.reportSummary', hiVars, 'hi')} ${tf('speech.reportSummary', enVars, 'en')}`;
  speakOut(text, 'hi');
}

/* ---------- transcript / decision flow ---------- */

function resolveForCandidate(transcript, candidate) {
  const miniRoster = [{
    id: candidate.id,
    name: candidate.name,
    aliases: Array.isArray(candidate.aliases) ? candidate.aliases : [],
    note: candidate.note || '',
    balance: Number(candidate.balance) || 0
  }];
  return resolveTurn(transcript, miniRoster);
}

function shouldConsultAi(result) {
  if (!result || !result.command) return false;
  const { command, hint } = result;
  if (hint === 'empty' || hint === 'invalid_amount' || hint === 'two_customers') return false;
  if (command.intent === 'clarify' && hint === 'two_customers') return false;
  if (command.intent === 'unknown') return true;
  if (hint === 'missing_amount' || hint === 'no_customer' || hint === 'unknown') return true;
  return false;
}

async function tryAiResolve(transcript, settings) {
  const chain = intentProviderChain(settings);
  if (!chain.length) return null;
  const names = voiceNames();
  for (const provider of chain) {
    const key = getKey(settings, provider.id);
    if (provider.needsKey && !key) continue;
    if (typeof provider.parseIntent !== 'function') continue;
    try {
      const raw = await provider.parseIntent(transcript, {
        key,
        model: getModel(settings, provider, 'intent'),
        names,
        timeoutMs: 6000,
        base: settings.opencodeBase,
        settings
      });
      const sanitized = sanitizeAiCommand(raw, roster());
      if (!sanitized || !sanitized.ok) continue;
      return {
        provider,
        result: {
          transcript,
          command: sanitized.command,
          customerId: sanitized.command.customerId ?? null
        }
      };
    } catch {
      /* quietly try the next provider, then fall back to rules */
    }
  }
  return null;
}

async function handleTranscript(text, { source = 'typed' } = {}) {
  const transcript = String(text ?? '').trim();
  if (!transcript) {
    showNotice(tr('typing.empty'));
    return;
  }
  let result;
  try {
    result = resolveTurn(transcript, roster());
  } catch {
    showNotice(tr('notice.tryExamples'));
    return;
  }
  let aiProvider = null;
  if (shouldConsultAi(result)) {
    const settings = currentSettings();
    const ai = await tryAiResolve(transcript, settings);
    if (ai) {
      result = ai.result;
      aiProvider = ai.provider.id;
    }
  }
  await handleResolved(result, { source, transcript, aiProvider });
}

async function handleResolved(result, context) {
  if (!result || !result.command) {
    showNotice(tr('notice.tryExamples'));
    return;
  }
  const { command, hint, candidates = [] } = result;
  const transcript = context.transcript || result.transcript || '';
  const source = context.source || 'typed';

  if (hint === 'empty' || hint === 'unknown') {
    showNotice(tr('notice.tryExamples'));
    return;
  }

  if (command.intent === 'clarify') {
    if (hint === 'two_customers') {
      openSheet({ type: 'two' });
      return;
    }
    if (hint === 'ambiguous_customer') {
      openSheet({ type: 'pick', candidates, transcript, source });
      return;
    }
    openSheet({ type: 'problem', hint: hint || 'unknown' });
    return;
  }

  if (
    source === 'voice'
    && !context.voiceVerified
    && voiceNeedsPassword(result, { hasAccount: hasAccount(), voiceGuard: voiceGuardEnabled() })
  ) {
    openSheet({
      type: 'voice-auth',
      result,
      context: { ...context, source, transcript },
      transcript
    });
    return;
  }

  switch (command.intent) {
    case 'add_credit':
    case 'add_payment':
      await handleAdd(result, { source, transcript });
      return;
    case 'lookup':
      handleLookup(result);
      return;
    case 'report':
      navigate('reports', { period: command.period || 'today' });
      return;
    case 'dues':
      openSheet({ type: 'dues' });
      return;
    case 'undo':
      await handleUndo();
      return;
    case 'help':
      openSheet({ type: 'help' });
      return;
    default:
      showNotice(tr('notice.tryExamples'));
  }
}

async function handleAdd(result, context) {
  const { command, hint } = result;
  const transcript = context.transcript || result.transcript || '';
  const source = context.source || 'typed';

  if (hint && isProblemHint(hint)) {
    openSheet({ type: 'problem', hint });
    return;
  }

  const amount = Number(command.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    openSheet({ type: 'problem', hint: 'invalid_amount' });
    return;
  }

  let customer = command.customerId ? findCustomerById(command.customerId) : null;
  if (!customer && command.customer_name) customer = findCustomer(command.customer_name);
  const name = customer ? customer.name : String(command.customer_name ?? '').trim();
  if (!name) {
    openSheet({ type: 'problem', hint: 'no_customer' });
    return;
  }

  const isNewCustomer = !customer;
  const cmd = { ...command, customerId: customer ? customer.id : null, customer_name: name };
  const decision = decideAdd({
    mode: state.automation,
    intent: cmd.intent,
    amount,
    isNewCustomer,
    hint: hint && hint !== 'new_customer' ? hint : null,
    ambiguous: false
  });

  if (decision.action === 'reject') {
    openSheet({ type: 'problem', hint: 'invalid_amount' });
    return;
  }

  if (decision.action === 'auto') {
    await saveCommand(cmd, { source, transcript });
    return;
  }

  openSheet({
    type: 'confirm',
    command: cmd,
    customerName: name,
    isNewCustomer,
    source,
    transcript,
    reason: decision.reason
  });
}

async function saveCommand(command, { source = 'typed', transcript = '' } = {}) {
  if (ui.busy) return;
  ui.busy = true;
  updateMicUi();
  try {
    const saved = await applyCommand({ ...command, source, at: Date.now() });
    const balance = customerBalance(saved.customer.id);
    renderAll();
    openSheet({
      type: 'success',
      txnId: saved.txn.id,
      customerId: saved.customer.id,
      customerName: saved.customer.name,
      amount: saved.txn.amount,
      kind: saved.txn.kind === 'payment' ? 'payment' : 'credit',
      items: Array.isArray(saved.txn.items) ? saved.txn.items : [],
      transcript,
      balance,
      newCustomer: Boolean(saved.newCustomer)
    });
  } catch {
    showNotice(tr('errors.storage'));
  } finally {
    ui.busy = false;
    updateMicUi();
  }
}

function handleLookup(result) {
  const { command, hint } = result;
  if (hint && (hint === 'no_such_customer' || hint === 'no_customer')) {
    openSheet({ type: 'problem', hint });
    return;
  }
  let customer = command.customerId ? findCustomerById(command.customerId) : null;
  if (!customer && command.customer_name) customer = findCustomer(command.customer_name);
  if (!customer) {
    openSheet({ type: 'problem', hint: hint || 'no_such_customer' });
    return;
  }
  openSheet({ type: 'lookup', customerId: customer.id });
}

async function handleUndo() {
  try {
    const removed = await undoLast();
    renderAll();
    showNotice(removed ? tr('ledger.undoDone') : tr('ledger.nothingToUndo'));
  } catch {
    showNotice(tr('errors.storage'));
  }
}

async function handleUndoFromSuccess() {
  try {
    const removed = await undoLast();
    closeSheet();
    renderAll();
    showNotice(removed ? tr('success.undoDone') : tr('ledger.nothingToUndo'));
  } catch {
    showNotice(tr('errors.storage'));
  }
}

function handleCandidatePick(candidateId) {
  const view = ui.view;
  if (!view || view.type !== 'pick') return;
  const candidate = (view.candidates || []).find((item) => item.id === candidateId);
  if (!candidate) return;
  const transcript = view.transcript;
  const source = view.source;
  const resolved = resolveForCandidate(transcript, candidate);
  handleResolved(resolved, { source, transcript });
}

/* ---------- bank cashflow report ---------- */

function bankDateStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function bankDataForRange() {
  const { from, to } = currentBankRange();
  if (!bankRangeValid(from, to)) return null;
  return {
    from,
    to,
    data: buildBankStatement({ customers: state.customers, txns: state.txns, from, to })
  };
}

function handleBankCsv() {
  const spec = bankDataForRange();
  if (!spec) {
    showNotice(tr('bank.invalidRange'));
    return;
  }
  try {
    const csv = bankStatementCsv(spec.data, { now: Date.now() });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `${bankDateStamp()}-bank-statement.csv`);
    showNotice(tr('bank.csvDone'));
  } catch {
    showNotice(tr('bank.csvFailed'));
  }
}

function handleBankPrint() {
  const spec = bankDataForRange();
  if (!spec) {
    showNotice(tr('bank.invalidRange'));
    return;
  }
  const html = bankStatementHtml(spec.data, { now: Date.now() });
  let win = null;
  try {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      win = window.open('', '_blank');
    }
  } catch {
    win = null;
  }
  if (!win) {
    try {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      downloadBlob(blob, `${bankDateStamp()}-bank-statement.html`);
    } catch {
      /* ignore fallback download failure */
    }
    showNotice(tr('bank.printBlocked'));
    return;
  }
  try {
    win.document.open();
    win.document.write(html);
    win.document.close();
    const trigger = () => {
      try {
        win.focus();
        win.print();
      } catch {
        /* ignore print failure */
      }
    };
    if (win.document.readyState === 'complete') setTimeout(trigger, 150);
    else win.addEventListener('load', trigger, { once: true });
    showNotice(tr('bank.printReady'));
  } catch {
    try {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      downloadBlob(blob, `${bankDateStamp()}-bank-statement.html`);
    } catch {
      /* ignore */
    }
    showNotice(tr('bank.printBlocked'));
  }
}

/* ---------- paper ledger scan ---------- */

function scanErrorKey(code) {
  switch (code) {
    case 'no_vision_key': return 'scan.noKey';
    case 'bad_key': return 'errors.badKey';
    case 'quota': return 'errors.quota';
    case 'server': return 'errors.server';
    case 'bad_response': return 'errors.badResponse';
    case 'network': return 'errors.network';
    case 'timeout': return 'errors.timeout';
    case 'invalid_image': return 'scan.invalidImage';
    case 'too_large': return 'scan.tooLarge';
    default: return 'scan.failed';
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

function loadScanImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('decode_failed'));
    img.src = src;
  });
}

async function prepareScanImage(file) {
  const fail = (code) => {
    const error = new Error(code);
    error.code = code;
    return error;
  };
  if (!file || !String(file.type || '').startsWith('image/')) throw fail('invalid_image');
  if (Number(file.size) > 12 * 1024 * 1024) throw fail('too_large');
  const original = await readFileAsDataUrl(file);
  if (!original) throw fail('invalid_image');
  let img;
  try {
    img = await loadScanImage(original);
  } catch {
    throw fail('invalid_image');
  }
  const width = Number(img.naturalWidth || img.width) || 0;
  const height = Number(img.naturalHeight || img.height) || 0;
  if (!width || !height) throw fail('invalid_image');
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));
  try {
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return original;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return original;
  }
}

function openScanSheet() {
  ui.scanBusy = false;
  openSheet({ type: 'scan' });
}

async function handleScanFile(file) {
  if (!file) return;
  if (ui.scanBusy) return;
  ui.scanBusy = true;
  openSheet({ type: 'scan-loading' });
  try {
    const dataUrl = await prepareScanImage(file);
    const result = await scanLedgerImage(dataUrl, {
      settings: currentSettings(),
      now: Date.now(),
      names: voiceNames()
    });
    if (!result || !result.ok) {
      const key = scanErrorKey(result?.error);
      openSheet({ type: 'scan', error: key });
      showNotice(tr(key));
      return;
    }
    if (!result.entries.length) {
      openSheet({ type: 'scan', error: 'scan.noEntries' });
      showNotice(tr('scan.noEntries'));
      return;
    }
    const entries = result.entries.map((entry) => ({ ...entry, checked: true }));
    openSheet({ type: 'scan-review', entries, provider: result.provider });
  } catch (error) {
    const key = scanErrorKey(error?.code || 'invalid_image');
    openSheet({ type: 'scan', error: key });
    showNotice(tr(key));
  } finally {
    ui.scanBusy = false;
  }
}

function updateScanReviewCounts() {
  const view = ui.view;
  if (!view || view.type !== 'scan-review') return;
  const entries = Array.isArray(view.entries) ? view.entries : [];
  const selected = entries.filter((entry) => entry.checked !== false).length;
  const root = document.getElementById('sheet');
  if (!root) return;
  const summary = root.querySelector('[data-scan-summary]');
  if (summary) summary.textContent = tf('scan.reviewSummary', { count: entries.length, selected }, state.lang);
  const importBtn = root.querySelector('[data-action="scan-import"]');
  if (importBtn) {
    importBtn.textContent = tf('scan.confirmCount', { count: selected }, state.lang);
    importBtn.disabled = selected === 0;
  }
}

async function handleScanImport() {
  const view = ui.view;
  if (!view || view.type !== 'scan-review' || ui.busy) return;
  const chosen = (view.entries || []).filter((entry) => entry.checked !== false);
  if (!chosen.length) {
    showNotice(tr('scan.noneSelected'));
    return;
  }
  ui.busy = true;
  try {
    const result = await importEntries(chosen.map((entry) => ({
      name: entry.name,
      kind: entry.kind,
      amount: entry.amount,
      items: entry.items,
      at: entry.at
    })));
    closeSheet({ restoreFocus: false });
    renderAll();
    let message = tf('scan.added', { count: result.added }, state.lang);
    if (result.newCustomers) {
      message += ` · ${tf('scan.newCustomers', { count: result.newCustomers }, state.lang)}`;
    }
    showNotice(message);
  } catch {
    showNotice(tr('errors.storage'));
  } finally {
    ui.busy = false;
  }
}

/* ---------- reports actions ---------- */

async function handleSendReport() {
  const period = REPORT_PERIODS.includes(ui.route.period) ? ui.route.period : 'today';
  const text = reportText({
    customers: state.customers,
    txns: state.txns,
    period,
    lang: state.lang
  });

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: tr('reports.title'), text });
      showNotice(tr('reports.sendReady'));
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') return;
    }
  }

  let copied = false;
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
  }

  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  try {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener');
    }
  } catch {
    /* popup blocked — text is still copied when possible */
  }
  showNotice(tr(copied ? 'reports.copied' : 'reports.sendReady'));
}

/* ---------- backup ---------- */

async function handleExportBackup() {
  try {
    const data = await exportLedger();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `bol-khata-backup-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showNotice(tr('settings.backup.exported'));
  } catch {
    showNotice(tr('settings.backup.exportFailed'));
  }
}

async function handleImportFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const counts = await importLedger(data);
    await initState();
    setLang(state.lang);
    ui.query = '';
    const search = document.getElementById('customerSearch');
    if (search) search.value = '';
    closeSheet({ restoreFocus: false });
    navigate('settings');
    showNotice(tf('backup.imported', { customers: counts.customers, txns: counts.txns }, state.lang));
  } catch {
    showNotice(tr('errors.importInvalid'));
  } finally {
    const input = document.getElementById('importFile');
    if (input) input.value = '';
  }
}

/* ---------- voice UI ---------- */

function voiceErrorMessage(error) {
  const code = error?.code || '';
  switch (code) {
    case 'not-allowed': return tr('errors.micNotAllowed');
    case 'no-speech': return tr('errors.noSpeech');
    case 'too-short': return tr('errors.tooShort');
    case 'network': return tr('errors.network');
    case 'timeout': return tr('errors.timeout');
    case 'no_key': return tr('errors.noKey');
    case 'bad_key': return tr('errors.badKey');
    case 'quota': return tr('errors.quota');
    case 'model_missing': return tr('errors.modelMissing');
    case 'server': return tr('errors.server');
    case 'bad_response': return tr('errors.badResponse');
    case 'recorder-failed': return tr('errors.recorderFailed');
    case 'audio-capture': return tr('errors.micFailed');
    case 'start-failed': return tr('errors.micFailed');
    case 'provider': return tr('errors.provider');
    case 'unsupported': return tr('errors.micUnsupportedSettings');
    case 'aborted': return '';
    default: return tr('errors.micFailed');
  }
}

function updateMicUi() {
  if (typeof document === 'undefined') return;
  const mic = document.getElementById('mic');
  if (!mic) return;
  const listening = ui.voiceState === 'listening';
  const processing = ui.voiceState === 'processing';
  mic.classList.toggle('is-listening', listening);
  mic.classList.toggle('is-processing', processing);
  mic.disabled = Boolean(ui.busy) || processing;
  mic.setAttribute('aria-pressed', String(listening));
  mic.setAttribute('aria-label', listening || processing ? tr('voice.overlay.listening') : tr('nav.mic'));
}

function updateVoiceInterim(text) {
  if (typeof document === 'undefined') return;
  const node = document.getElementById('voiceInterim');
  if (!node) return;
  const value = String(text ?? '').trim();
  node.textContent = value || tr('voice.overlay.interimPlaceholder');
  node.classList.toggle('is-empty', !value);
}

function updateVoiceLevel(value) {
  if (typeof document === 'undefined') return;
  const bar = document.getElementById('voiceLevelBar');
  if (!bar) return;
  const level = Math.max(0.04, Math.min(1, Number(value) || 0));
  bar.style.transform = `scaleX(${level})`;
}

function renderVoiceOverlay() {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('voiceOverlay');
  if (!root) return;
  if (ui.voiceState === 'idle') {
    root.hidden = true;
    root.innerHTML = '';
    return;
  }
  const info = ui.voiceInfo || (voiceController ? voiceController.engineInfo() : {});
  const listening = ui.voiceState === 'listening';
  const engineLabel = info.sttLabel || info.label || tr('providers.browser');
  const hint = listening
    ? (info.mode === 'tap' ? tr('voice.overlay.tapHint') : tr('voice.overlay.holdHint'))
    : tr('voice.overlay.processing');
  root.innerHTML = `
    <div class="voice-card" role="dialog" aria-modal="true" aria-label="${esc(pairLabel('nav.mic'))}">
      <div class="voice-orb${listening ? ' is-live' : ' is-processing'}" aria-hidden="true">${ic('mic')}</div>
      <p class="eyebrow">${esc(engineLabel)}</p>
      <h2>${esc(tr(listening ? 'voice.overlay.listening' : 'voice.overlay.processing'))}</h2>
      <p class="voice-hint">${esc(hint)}</p>
      <div id="voiceInterim" class="voice-interim${ui.voiceInterim ? '' : ' is-empty'}" aria-live="polite">${esc(ui.voiceInterim || tr('voice.overlay.interimPlaceholder'))}</div>
      ${listening ? `<div class="voice-level" role="meter" aria-label="${esc(tr('voice.overlay.level'))}" aria-valuemin="0" aria-valuemax="1"><span id="voiceLevelBar" style="transform:scaleX(${Math.max(0.04, ui.voiceLevel || 0)})"></span></div>` : ''}
      <button class="btn btn--block" type="button" data-action="cancel-voice">${esc(tr('voice.overlay.cancel'))}</button>
    </div>`;
  root.hidden = false;
}

function handleVoiceState(next, info) {
  ui.voiceState = next;
  ui.voiceInfo = info || null;
  if (next === 'idle') {
    ui.voiceInterim = '';
    ui.voiceLevel = 0;
    if (!voiceController || !voiceController.isRecording()) micTapActive = false;
  } else if (next === 'listening') {
    ui.voiceInterim = '';
    ui.voiceLastHeard = '';
    ui.voiceLevel = 0;
    if (info?.fallbackFrom && ui.voiceFallbackNotified !== info.fallbackFrom) {
      ui.voiceFallbackNotified = info.fallbackFrom;
      showNotice(tr('voice.fallbackBrowser'));
    }
  }
  renderVoiceOverlay();
  updateMicUi();
}

function cancelVoice() {
  micPointerActive = false;
  micTapActive = false;
  micKeyActive = false;
  if (voiceController && ui.voiceState !== 'idle') {
    voiceController.cancel();
  }
}

function handleVoiceTranscript(text, info) {
  micTapActive = false;
  if (!String(text ?? '').trim()) return;
  handleTranscript(text, { source: 'voice', engine: info?.engine }).catch(() => {
    showNotice(tr('errors.unknown'));
  });
}

const AUTO_TYPING_ERRORS = new Set(['network', 'provider', 'not-allowed', 'audio-capture', 'start-failed']);

function handleVoiceError(error) {
  const code = error?.code || '';
  if (code === 'aborted') return;
  const heard = String(ui.voiceInterim ?? '').trim();
  if (heard) ui.voiceLastHeard = heard;
  const message = voiceErrorMessage(error);

  if (AUTO_TYPING_ERRORS.has(code)) {
    showNotice(tr('voiceError.micFailed'));
    openTyping(ui.voiceLastHeard || '', { fallback: true });
    return;
  }

  if (ui.view && ui.view.type !== 'voice-error') {
    if (message) showNotice(message);
    return;
  }

  openSheet({
    type: 'voice-error',
    code,
    message: message || tr('errors.micFailed'),
    heard: ui.voiceLastHeard || ''
  });
}

function handleVoiceRetry() {
  if (ui.typingOpen) closeTyping({ restoreFocus: false });
  if (ui.view && ui.view.type === 'voice-error') closeSheet({ restoreFocus: false });
  if (!voiceController || voiceController.isRecording()) return;
  ui.voiceLastHeard = '';
  micTapActive = true;
  voiceController.begin('tap').catch(() => {});
}

function handleVoiceTypeInstead() {
  if (ui.view && ui.view.type === 'voice-error') closeSheet({ restoreFocus: false });
  openTyping(ui.voiceLastHeard || '', { fallback: true });
}

function wireMic() {
  if (typeof document === 'undefined') return;
  const mic = document.getElementById('mic');
  if (!mic) return;

  mic.addEventListener('pointerdown', (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    if (ui.busy || ui.voiceState === 'processing' || !voiceController) return;
    if (voiceController.isRecording()) {
      if (micTapActive) {
        event.preventDefault();
        micTapActive = false;
        micPointerActive = false;
        micSuppressClickUntil = Date.now() + 450;
        voiceController.end();
      }
      return;
    }
    event.preventDefault();
    micSuppressClickUntil = Date.now() + 450;
    micPointerActive = true;
    micPointerStart = Date.now();
    micTapActive = false;
    try {
      if (typeof mic.setPointerCapture === 'function' && event.pointerId !== undefined) {
        mic.setPointerCapture(event.pointerId);
      }
    } catch {
      /* ignore */
    }
    voiceController.begin('hold').then((started) => {
      if (!started) micPointerActive = false;
    });
  });

  mic.addEventListener('pointerup', (event) => {
    if (!micPointerActive) return;
    micPointerActive = false;
    micSuppressClickUntil = Date.now() + 450;
    try {
      if (typeof mic.releasePointerCapture === 'function' && event.pointerId !== undefined) {
        mic.releasePointerCapture(event.pointerId);
      }
    } catch {
      /* ignore */
    }
    if (!voiceController || !voiceController.isRecording()) return;
    const elapsed = Date.now() - micPointerStart;
    if (elapsed < 280) {
      micTapActive = true;
      return;
    }
    micTapActive = false;
    voiceController.end();
  });

  mic.addEventListener('pointercancel', () => {
    if (!micPointerActive) return;
    micPointerActive = false;
    micTapActive = false;
    cancelVoice();
  });

  mic.addEventListener('keydown', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat) return;
    if (ui.busy || ui.voiceState === 'processing' || !voiceController) return;
    if (micKeyActive) return;
    micKeyActive = true;
    micSuppressClickUntil = Date.now() + 500;
    micTapActive = false;
    if (voiceController.isRecording()) {
      voiceController.end();
      micKeyActive = false;
      return;
    }
    voiceController.begin('hold');
  });

  mic.addEventListener('keyup', (event) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (!micKeyActive) return;
    event.preventDefault();
    micKeyActive = false;
    micSuppressClickUntil = Date.now() + 500;
    if (voiceController && voiceController.isRecording()) voiceController.end();
  });

  mic.addEventListener('contextmenu', (event) => event.preventDefault());
}

function handleMicClickToggle() {
  if (ui.busy || ui.voiceState === 'processing' || !voiceController) return;
  if (voiceController.isRecording()) {
    micTapActive = false;
    voiceController.end();
    return;
  }
  micTapActive = true;
  voiceController.begin('tap');
}

/* ---------- voice settings actions ---------- */

function applyVoiceMode(mode) {
  if (!['free', 'smart', 'custom'].includes(mode)) return;
  if (mode === 'free') {
    ui.voiceModeOverride = null;
    persistSettings((settings) => {
      settings.stt = 'browser';
      settings.intent = 'off';
    });
    renderAll();
    showNotice(tr('settings.saved'));
    return;
  }
  if (mode === 'smart') {
    const settings = currentSettings();
    let chosenId = '';
    const currentCloud = [settings.stt, settings.intent].find((id) => id && id !== 'browser' && id !== 'off');
    if (currentCloud && getKey(settings, currentCloud)) chosenId = currentCloud;
    if (!chosenId) {
      chosenId = cloudProviders().map((provider) => provider.id).find((id) => getKey(settings, id)) || '';
    }
    let missingKey = false;
    if (!chosenId) {
      chosenId = 'groq';
      missingKey = true;
    }
    ui.voiceModeOverride = null;
    persistSettings((next) => {
      next.stt = chosenId;
      next.intent = chosenId;
    });
    renderAll();
    showNotice(missingKey ? tr('voice.smartNoKey') : tr('settings.saved'));
    return;
  }
  ui.voiceModeOverride = 'custom';
  persistSettings(() => {});
  renderAll();
  showNotice(tr('settings.saved'));
}

function providerKeyInput(id) {
  if (typeof document === 'undefined') return null;
  return document.querySelector(`[data-provider-key="${id}"]`);
}

async function handleProviderTest(id) {
  const provider = getProvider(id);
  if (!provider || typeof provider.test !== 'function') return;
  const input = providerKeyInput(id);
  const entered = input ? input.value.trim() : '';
  const saved = getKey(currentSettings(), id);
  const key = entered || saved;
  if (!entered && !saved && id !== 'opencode') {
    ui.providerTest[id] = { ok: false, message: tr('voice.keyMissing') };
    renderSettings();
    showNotice(tr('voice.keyMissing'));
    return;
  }

  let base = currentSettings().opencodeBase;
  if (id === 'opencode' && typeof document !== 'undefined') {
    const baseInput = document.querySelector('[data-opencode-base]');
    if (baseInput && baseInput.value.trim()) base = baseInput.value.trim();
  }

  ui.providerTesting = id;
  delete ui.providerTest[id];
  renderSettings();
  try {
    const result = await provider.test(key || '', { base });
    ui.providerTesting = '';
    const models = provider.models || {};
    ui.providerTest[id] = {
      ok: true,
      count: Array.isArray(result?.models) ? result.models.length : 0,
      models: Array.isArray(result?.models) ? result.models : []
    };
    persistSettings((settings) => {
      if (key) settings.keys[id] = key;
      if (id === 'opencode' && typeof document !== 'undefined') {
        const baseInput = document.querySelector('[data-opencode-base]');
        if (baseInput) settings.opencodeBase = baseInput.value.trim();
      }
      const chosen = { ...(settings.models[id] || {}) };
      if (provider.capabilities.includes('stt') && models.stt) chosen.stt = models.stt;
      if (provider.capabilities.includes('intent') && models.intent) chosen.intent = models.intent;
      if (Object.keys(chosen).length) settings.models[id] = chosen;
    });
    renderAll();
    showNotice(tr('settings.saved'));
  } catch (error) {
    ui.providerTesting = '';
    const message = providerErrorMessage(error);
    ui.providerTest[id] = { ok: false, message };
    renderSettings();
    showNotice(message);
  }
}

function handleProviderClear(id) {
  delete ui.providerTest[id];
  ui.voiceModeOverride = null;
  persistSettings((settings) => {
    if (settings.keys) delete settings.keys[id];
    if (settings.models) delete settings.models[id];
    if (settings.stt === id) settings.stt = 'browser';
    if (settings.intent === id) settings.intent = 'off';
  });
  renderAll();
  showNotice(tr('settings.saved'));
}

function toggleProviderKeyVisibility(id, button) {
  const input = providerKeyInput(id);
  if (!input) return;
  const showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  if (button) {
    button.setAttribute('aria-pressed', String(!showing));
    button.setAttribute('aria-label', tr(showing ? 'auth.showPassword' : 'auth.hidePassword'));
  }
  input.focus({ preventScroll: true });
}

/* ---------- login, lock and security ---------- */

function setFormError(form, code) {
  if (!form) return;
  const node = form.querySelector('[data-security-error]') || form.querySelector('.inline-error');
  if (!node) return;
  if (!code) {
    node.textContent = '';
    return;
  }
  const key = `security.error.${code}`;
  node.innerHTML = bi(key);
}

function lockElements() {
  const ids = ['bar', 'screens', 'dock', 'sheet', 'typingSheet', 'voiceOverlay'];
  return ids.map((id) => document.getElementById(id)).filter(Boolean);
}

function setAppInert(locked) {
  for (const node of lockElements()) {
    if ('inert' in node) node.inert = locked;
    if (locked) node.setAttribute('aria-hidden', 'true');
    else node.removeAttribute('aria-hidden');
  }
}

function renderLock() {
  const root = document.getElementById('lock');
  if (!root) return;
  const account = getAccount();
  const username = account?.username || '';
  root.innerHTML = `
    <div class="lock__card lock__card--auth" role="dialog" aria-modal="true" aria-labelledby="lockTitle">
      <span class="lock__badge" aria-hidden="true">${ic('lock')}</span>
      <p class="eyebrow">${esc(t('auth.title', state.lang))} · ${esc(t('auth.title', otherLang()))}</p>
      <h2 id="lockTitle">${esc(t('auth.loginTitle', state.lang))}</h2>
      <p>${esc(account ? `${t('auth.signedInAs', state.lang)} ${username}` : t('auth.loginSubtitle', state.lang))}</p>
      <p class="lock__sub">${esc(t('auth.lockSubtitle', state.lang))}<span class="copy-en">${esc(t('auth.lockSubtitle', otherLang()))}</span></p>
      <form id="lockForm" class="lock__form form-grid" data-form="lock" novalidate>
        <label class="field-stack">
          <span class="field-label">${esc(t('auth.password', state.lang))}</span>
          <input id="lockPass" class="input" name="password" type="password" placeholder="${esc(t('auth.passwordPlaceholder', state.lang))}" autocomplete="current-password" data-autofocus>
        </label>
        <p id="lockError" class="lock__error inline-error" role="alert"></p>
        <button class="btn btn--main btn--block" type="submit">${ic('lock')}<span>${esc(t('auth.unlock', state.lang))}</span></button>
      </form>
      <p class="lock__note">${esc(t('auth.lockNote', state.lang))}<span class="copy-en">${esc(t('auth.lockNote', otherLang()))}</span></p>
    </div>`;
  root.hidden = false;
  setTimeout(() => {
    const input = document.getElementById('lockPass');
    if (input && root.hidden === false) input.focus({ preventScroll: true });
  }, 0);
}

function showLock() {
  if (!hasAccount()) return;
  cancelVoice();
  closeTyping({ restoreFocus: false });
  closeSheet({ restoreFocus: false });
  ui.locked = true;
  setAppInert(true);
  renderLock();
}

function hideLock() {
  ui.locked = false;
  const root = document.getElementById('lock');
  if (root) {
    root.hidden = true;
    root.innerHTML = '';
  }
  setAppInert(false);
}

async function submitLockForm(form) {
  const input = form.querySelector('#lockPass');
  const errorNode = form.querySelector('#lockError');
  const password = input ? input.value : '';
  const account = getAccount();
  if (!account) {
    hideLock();
    renderAll();
    return;
  }
  const result = await verifyLogin(account.username, password);
  if (result && result.ok) {
    hideLock();
    renderAll();
    return;
  }
  if (errorNode) errorNode.innerHTML = bi(result?.error === 'secure_context_required' ? 'security.error.secure_context_required' : 'auth.wrongPassword');
  if (input) {
    input.value = '';
    input.focus({ preventScroll: true });
  }
}

function handleLockNow() {
  showLock();
  if (ui.locked) showNotice(tr('security.locked'));
}

function resetSecurityForm(form) {
  if (!form) return;
  for (const field of form.querySelectorAll('input')) field.value = '';
  setFormError(form, null);
}

/* ---------- events ---------- */

function focusSearch() {
  if (ui.route.screen !== 'home') navigate('home');
  const input = document.getElementById('customerSearch');
  if (!input) return;
  input.focus({ preventScroll: true });
  try {
    input.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  } catch {
    /* ignore */
  }
}

async function handleClick(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (ui.locked && !target.closest('#lock')) return;

  if (target.id === 'sheet') {
    closeSheet();
    return;
  }
  if (target.id === 'typingSheet') {
    closeTyping();
    return;
  }
  if (target.id === 'voiceOverlay') {
    cancelVoice();
    return;
  }

  const closeTrigger = target.closest('[data-close]');
  if (closeTrigger) {
    closeSheet();
    return;
  }
  if (target.closest('[data-close-typing]')) {
    closeTyping();
    return;
  }

  const navControl = target.closest('#dock [data-nav]');
  if (navControl) {
    const nav = navControl.dataset.nav;
    if (nav === 'mic') {
      if (Date.now() < micSuppressClickUntil) return;
      handleMicClickToggle();
      return;
    }
    if (nav === 'type') {
      if (ui.typingOpen) closeTyping();
      else openTyping();
      return;
    }
    if (SCREEN_IDS[nav]) navigate(nav);
    return;
  }

  if (target.closest('#back')) {
    if (ui.route.screen === 'settings' && (ui.route.page === 'voice' || ui.route.page === 'security')) {
      navigate('settings');
      return;
    }
    navigate('home');
    return;
  }
  if (target.closest('#searchBtn')) {
    focusSearch();
    return;
  }
  if (target.closest('#statusLine')) {
    openSheet({ type: 'status' });
    return;
  }

  const candidateBtn = target.closest('[data-candidate-id]');
  if (candidateBtn) {
    handleCandidatePick(candidateBtn.dataset.candidateId);
    return;
  }

  const actBtn = target.closest('[data-act]');
  if (actBtn && !actBtn.matches('input[type="checkbox"]')) {
    if (actBtn.dataset.act === 'lock-now') {
      handleLockNow();
      return;
    }
  }

  const actionBtn = target.closest('[data-action]');
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    if (action === 'cancel-voice') {
      cancelVoice();
      return;
    }
    if (action === 'open-voice-settings') {
      navigate('settings', { page: 'voice' });
      return;
    }
    if (action === 'settings-root') {
      navigate('settings');
      return;
    }
    if (action === 'open-security') {
      navigate('settings', { page: 'security' });
      return;
    }
    if (action === 'bank-csv') {
      handleBankCsv();
      return;
    }
    if (action === 'bank-print') {
      handleBankPrint();
      return;
    }
    if (action === 'scan-paper') {
      openScanSheet();
      return;
    }
    if (action === 'scan-pick') {
      const input = document.querySelector('input[data-scan-file]');
      if (input) {
        input.value = '';
        input.click();
      }
      return;
    }
    if (action === 'scan-import') {
      await handleScanImport();
      return;
    }
    if (action === 'voice-retry') {
      handleVoiceRetry();
      return;
    }
    if (action === 'voice-type-instead') {
      handleVoiceTypeInstead();
      return;
    }
    if (action === 'toggle-key') {
      toggleProviderKeyVisibility(actionBtn.dataset.provider, actionBtn);
      return;
    }
    if (action === 'test-provider') {
      await handleProviderTest(actionBtn.dataset.provider);
      return;
    }
    if (action === 'clear-provider') {
      handleProviderClear(actionBtn.dataset.provider);
      return;
    }
    if (action === 'create') {
      const view = ui.view;
      if (!view || view.type !== 'confirm' || ui.busy) return;
      await saveCommand(view.command, { source: view.source, transcript: view.transcript });
      return;
    }
    if (action === 'undo-success') {
      await handleUndoFromSuccess();
      return;
    }
    if (action === 'listen-success') {
      speakSuccess();
      return;
    }
    if (action === 'edit-customer') {
      const id = ui.route.id;
      if (id) openSheet({ type: 'customer-edit', customerId: id });
      return;
    }
    if (action === 'export-backup') {
      await handleExportBackup();
      return;
    }
    if (action === 'import-backup') {
      const input = document.getElementById('importFile');
      if (input) {
        input.value = '';
        input.click();
      }
      return;
    }
    if (action === 'send-report') {
      await handleSendReport();
      return;
    }
    if (action === 'show-dues') {
      openSheet({ type: 'dues' });
      return;
    }
    if (action === 'listen-report') {
      speakReport();
      return;
    }
    if (action === 'clear-search') {
      ui.query = '';
      const input = document.getElementById('customerSearch');
      if (input) {
        input.value = '';
        input.focus({ preventScroll: true });
      }
      renderCustomersList();
      return;
    }
    if (action === 'go-home') {
      navigate('home');
      return;
    }
  }

  const sortBtn = target.closest('[data-sort]');
  if (sortBtn) {
    setSortPersisted(sortBtn.dataset.sort);
    renderCustomersList();
    return;
  }

  const periodBtn = target.closest('[data-report-period]');
  if (periodBtn) {
    const value = periodBtn.dataset.reportPeriod;
    if (REPORT_PERIODS.includes(value)) {
      ui.route.period = value;
      renderReports();
    }
    return;
  }

  const reportSortBtn = target.closest('[data-report-sort]');
  if (reportSortBtn) {
    const value = reportSortBtn.dataset.reportSort;
    if (REPORT_SORTS.includes(value)) {
      ui.reportSort = value;
      renderReports();
    }
    return;
  }

  const voiceModeBtn = target.closest('[data-voice-mode]');
  if (voiceModeBtn) {
    applyVoiceMode(voiceModeBtn.dataset.voiceMode);
    return;
  }

  const autoBtn = target.closest('[data-automation]');
  if (autoBtn) {
    const value = normalizeAutomation(autoBtn.dataset.automation);
    setAutomationPersisted(value);
    renderAll();
    showNotice(tr('settings.saved'));
    return;
  }

  const themeBtn = target.closest('[data-theme-setting]');
  if (themeBtn) {
    const value = themeBtn.dataset.themeSetting;
    if (THEMES.includes(value)) {
      setTheme(value);
      renderAll();
      showNotice(tr('settings.saved'));
    }
    return;
  }

  const langBtn = target.closest('[data-lang-setting]');
  if (langBtn) {
    const value = langBtn.dataset.langSetting;
    setLangPersisted(value);
    setLang(state.lang);
    renderAll();
    showNotice(tr('settings.saved'));
    return;
  }

  const customerTrigger = target.closest('[data-customer-id]');
  if (customerTrigger) {
    const id = customerTrigger.dataset.customerId;
    if (id) navigate('customer', { id });
    return;
  }
}

function handleInput(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.id === 'customerSearch') {
    ui.query = target.value;
    renderCustomersList();
  }
}

function handleChange(event) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target.id === 'importFile') {
    const input = target;
    const file = input.files && input.files[0];
    handleImportFile(file);
    return;
  }
  if (target.matches('[data-bank-from]')) {
    ui.bankFrom = target.value;
    renderReports();
    const { from, to } = currentBankRange();
    if (!bankRangeValid(from, to)) showNotice(tr('bank.invalidRange'));
    return;
  }
  if (target.matches('[data-bank-to]')) {
    ui.bankTo = target.value;
    renderReports();
    const { from, to } = currentBankRange();
    if (!bankRangeValid(from, to)) showNotice(tr('bank.invalidRange'));
    return;
  }
  if (target.matches('input[data-scan-file]')) {
    const input = target;
    const file = input.files && input.files[0];
    input.value = '';
    handleScanFile(file).catch(() => showNotice(tr('scan.failed')));
    return;
  }
  if (target.matches('[data-scan-check]')) {
    const view = ui.view;
    if (!view || view.type !== 'scan-review') return;
    const index = Number(target.dataset.scanCheck);
    if (!Number.isInteger(index) || !view.entries[index]) return;
    view.entries[index].checked = Boolean(target.checked);
    updateScanReviewCounts();
    return;
  }
  if (target.matches('[data-act="voice-guard"]')) {
    const enabled = Boolean(target.checked);
    setVoiceGuard(enabled).then((result) => {
      if (!result || !result.ok) {
        showNotice(tr(`security.error.${result?.error || 'storage'}`));
        renderSettings();
        return;
      }
      showNotice(tr('settings.saved'));
    }).catch(() => showNotice(tr('errors.storage')));
    return;
  }
  if (target.matches('[data-voice-stt]')) {
    const value = target.value;
    ui.voiceModeOverride = 'custom';
    persistSettings((settings) => { settings.stt = value; });
    renderAll();
    showNotice(tr('settings.saved'));
    return;
  }
  if (target.matches('[data-voice-intent]')) {
    const value = target.value;
    ui.voiceModeOverride = 'custom';
    persistSettings((settings) => { settings.intent = value; });
    renderAll();
    showNotice(tr('settings.saved'));
    return;
  }
  if (target.matches('[data-model-provider][data-model-capability]')) {
    const providerId = target.dataset.modelProvider;
    const capability = target.dataset.modelCapability;
    const value = target.value.trim();
    if (!providerId || !capability) return;
    persistSettings((settings) => {
      if (value) {
        settings.models[providerId] = { ...(settings.models[providerId] || {}), [capability]: value };
      } else if (settings.models[providerId]) {
        delete settings.models[providerId][capability];
        if (!Object.keys(settings.models[providerId]).length) delete settings.models[providerId];
      }
    });
    renderSettings();
    showNotice(tr('settings.saved'));
    return;
  }
  if (target.matches('[data-opencode-base]')) {
    const value = target.value.trim();
    persistSettings((settings) => { settings.opencodeBase = value; });
    showNotice(tr('settings.saved'));
  }
}

function matchCandidateForTypedText(candidates, text) {
  const q = String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return null;
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    const names = [candidate.name, ...(Array.isArray(candidate.aliases) ? candidate.aliases : [])]
      .map((name) => String(name ?? '').trim().toLowerCase())
      .filter(Boolean);
    for (const name of names) {
      if (q === name || (q.length >= 3 && name.includes(q)) || q.includes(name)) return candidate;
    }
  }
  return null;
}

async function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof Element)) return;

  if (form.matches('form[data-form="lock"]')) {
    event.preventDefault();
    await submitLockForm(form);
    return;
  }
  if (ui.locked) {
    event.preventDefault();
    return;
  }

  if (form.id === 'typingForm') {
    event.preventDefault();
    const input = document.getElementById('text');
    const text = input ? input.value : '';
    if (!String(text).trim()) {
      showNotice(tr('typing.empty'));
      if (input) input.focus({ preventScroll: true });
      return;
    }
    const view = ui.view;
    if (view && view.type === 'pick') {
      const candidate = matchCandidateForTypedText(view.candidates || [], text);
      if (candidate) {
        const transcript = view.transcript || text;
        closeTyping({ restoreFocus: false });
        const resolved = resolveForCandidate(transcript, candidate);
        await handleResolved(resolved, { source: 'typed', transcript });
        return;
      }
    }
    closeTyping({ restoreFocus: false });
    await handleTranscript(text, { source: 'typed' });
    return;
  }

  if (form.matches('form[data-form="voice-auth"]')) {
    event.preventDefault();
    const view = ui.view;
    if (!view || view.type !== 'voice-auth') return;
    const data = new FormData(form);
    const password = String(data.get('password') ?? '');
    const result = await verifyPassword(password);
    if (!result || !result.ok) {
      const errorNode = form.querySelector('#voiceAuthError');
      if (errorNode) {
        errorNode.innerHTML = bi(result?.error === 'secure_context_required' ? 'security.error.secure_context_required' : 'gate.wrong');
      }
      const input = form.querySelector('#voiceAuthPass');
      if (input) {
        input.value = '';
        input.focus({ preventScroll: true });
      }
      return;
    }
    const pending = { result: view.result, context: view.context || {} };
    closeSheet({ restoreFocus: false });
    await handleResolved(pending.result, { ...pending.context, voiceVerified: true });
    return;
  }

  if (form.matches('form[data-form="security-create"]')) {
    event.preventDefault();
    const data = new FormData(form);
    const username = String(data.get('username') ?? '').trim();
    const password = String(data.get('password') ?? '');
    const confirm = String(data.get('confirm') ?? '');
    if (password !== confirm) {
      setFormError(form, 'password_mismatch');
      return;
    }
    const result = await createAccount(username, password);
    if (!result || !result.ok) {
      setFormError(form, result?.error || 'storage');
      return;
    }
    resetSecurityForm(form);
    renderAll();
    showNotice(tr('security.loginEnabled'));
    return;
  }

  if (form.matches('form[data-form="security-change"]')) {
    event.preventDefault();
    const data = new FormData(form);
    const current = String(data.get('current') ?? '');
    const password = String(data.get('password') ?? '');
    const confirm = String(data.get('confirm') ?? '');
    if (password !== confirm) {
      setFormError(form, 'password_mismatch');
      return;
    }
    const result = await changePassword(current, password);
    if (!result || !result.ok) {
      setFormError(form, result?.error || 'storage');
      return;
    }
    resetSecurityForm(form);
    renderSettings();
    showNotice(tr('security.passwordChanged'));
    return;
  }

  if (form.matches('form[data-form="security-remove"]')) {
    event.preventDefault();
    const data = new FormData(form);
    const password = String(data.get('password') ?? '');
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm(tr('security.confirmRemove'))) return;
    }
    const result = await removeAccount(password);
    if (!result || !result.ok) {
      setFormError(form, result?.error || 'storage');
      return;
    }
    resetSecurityForm(form);
    renderAll();
    showNotice(tr('security.removed'));
    return;
  }

  if (form.matches('form[data-form="customer-edit"]')) {
    event.preventDefault();
    const view = ui.view;
    const id = view?.customerId || ui.route.id;
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    if (!name) {
      showNotice(tr('customers.nameRequired'));
      const input = form.querySelector('[name="name"]');
      if (input) input.focus({ preventScroll: true });
      return;
    }
    const aliases = String(data.get('aliases') ?? '')
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    const note = String(data.get('note') ?? '').trim();
    const phone = String(data.get('phone') ?? '').trim();
    try {
      const updated = await updateCustomer(id, { name, aliases, note, phone });
      if (!updated) {
        showNotice(tr('errors.notFound'));
        return;
      }
      closeSheet();
      renderAll();
      showNotice(tr('customers.saved'));
    } catch {
      showNotice(tr('errors.storage'));
    }
  }
}

function handleKeydown(event) {
  if (event.key !== 'Escape') return;
  if (ui.voiceState !== 'idle') {
    cancelVoice();
    return;
  }
  if (ui.typingOpen) {
    closeTyping();
    return;
  }
  if (ui.view) closeSheet();
}

function wireEvents() {
  document.addEventListener('click', (event) => {
    handleClick(event).catch(() => showNotice(tr('errors.unknown')));
  });
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', (event) => {
    handleSubmit(event).catch(() => showNotice(tr('errors.unknown')));
  });
  document.addEventListener('keydown', handleKeydown);
  wireMic();
  if (typeof window !== 'undefined') {
    window.addEventListener('blur', () => {
      if (ui.voiceState === 'listening' || ui.voiceState === 'processing') cancelVoice();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (ui.voiceState === 'listening' || ui.voiceState === 'processing')) {
        cancelVoice();
      }
    });
  }
}

function buildVoiceController() {
  return createVoiceController({
    getSettings: currentSettings,
    getLang: () => state.lang,
    getNames: voiceNames,
    onTranscript: handleVoiceTranscript,
    onError: handleVoiceError,
    onState: handleVoiceState,
    onLevel: (level) => {
      ui.voiceLevel = Number(level) || 0;
      updateVoiceLevel(ui.voiceLevel);
    },
    onInterim: (text) => {
      ui.voiceInterim = String(text ?? '');
      if (ui.voiceInterim.trim()) ui.voiceLastHeard = ui.voiceInterim.trim();
      updateVoiceInterim(ui.voiceInterim);
    },
    onReady: (info) => {
      ui.voiceInfo = { ...(ui.voiceInfo || {}), ...(info || {}) };
    }
  });
}

export function getVoiceController() {
  return voiceController;
}

/* ---------- boot ---------- */

function wireServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (typeof window !== 'undefined' && !window.isSecureContext) return;
  navigator.serviceWorker.register('./sw.js').catch(() => {
    /* offline shell is optional */
  });
}

export function initApp() {
  applyAppearance();
  watchSystemMode(() => {
    applyAppearance();
  });
  mountIcons();
  setLang(state.lang);
  initVoices();
  voiceController = buildVoiceController();
  wireEvents();

  const boot = async () => {
    try {
      await initState();
    } catch {
      showNotice(tr('errors.storage'));
    }
    setLang(state.lang);
    renderAll();
    if (hasAccount()) showLock();
    wireServiceWorker();
  };

  return boot();
}

if (typeof document !== 'undefined') {
  initApp();
}
