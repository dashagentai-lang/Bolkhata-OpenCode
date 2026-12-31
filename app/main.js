import { applyAppearance, watchSystemMode } from './appearance.js';
import { mountIcons } from './icons.js';

const SCREEN_IDS = {
  home: 'screen-home',
  reports: 'screen-reports',
  customer: 'screen-customer',
  settings: 'screen-settings'
};

const state = {
  screen: 'home',
  stats: {
    total: 0,
    customers: 0,
    owe: 0,
    creditToday: 0,
    receivedToday: 0
  },
  status: {
    voice: { hi: 'तैयार', en: 'Ready' },
    ai: { hi: 'डेमो', en: 'Demo' },
    mode: { hi: 'ऑफ़लाइन', en: 'Offline' }
  }
};

let noticeTimer = null;
let lastFocus = null;

const currency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

const countFormat = new Intl.NumberFormat('en-IN');

function formatMoney(value) {
  return currency.format(Number.isFinite(value) ? value : 0);
}

export function getCurrentScreen() {
  return state.screen;
}

export function renderShell() {
  const { total, customers, owe, creditToday, receivedToday } = state.stats;

  const totalEl = document.getElementById('total');
  if (totalEl) totalEl.textContent = formatMoney(total);

  const customerCountEl = document.getElementById('customerCount');
  if (customerCountEl) customerCountEl.textContent = countFormat.format(customers);

  const oweCountEl = document.getElementById('oweCount');
  if (oweCountEl) oweCountEl.textContent = countFormat.format(owe);

  const badgeEl = document.getElementById('customerBadge');
  if (badgeEl) badgeEl.textContent = countFormat.format(customers);

  const creditEl = document.getElementById('todayCredit');
  if (creditEl) creditEl.textContent = formatMoney(creditToday);

  const receivedEl = document.getElementById('todayReceived');
  if (receivedEl) receivedEl.textContent = formatMoney(receivedToday);

  const statusTextEl = document.getElementById('statusText');
  if (statusTextEl) {
    const { voice, ai, mode } = state.status;
    statusTextEl.textContent = `आवाज़: ${voice.hi} · AI: ${ai.hi} · मोड: ${mode.hi}`;
  }

  const statusTextEnEl = document.getElementById('statusTextEn');
  if (statusTextEnEl) {
    const { voice, ai, mode } = state.status;
    statusTextEnEl.textContent = `Voice ${voice.en.toLowerCase()} · AI ${ai.en.toLowerCase()} · ${mode.en}`;
  }
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function setScreen(name) {
  if (!SCREEN_IDS[name]) return false;
  state.screen = name;

  document.querySelectorAll('.screen').forEach((screen) => {
    const active = screen.dataset.screen === name;
    screen.hidden = !active;
    screen.classList.toggle('is-active', active);
  });

  document.querySelectorAll('.dock [data-nav]').forEach((item) => {
    const isActive = item.dataset.nav === name;
    item.classList.toggle('is-active', isActive);
    if (isActive) {
      item.setAttribute('aria-current', 'page');
    } else {
      item.removeAttribute('aria-current');
    }
  });

  if (typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
  return true;
}

export function showNotice(message, duration = 3200) {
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

function renderStatusSheet() {
  const { voice, ai, mode } = state.status;
  return `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="statusSheetTitle">
      <div class="sheet__grab" aria-hidden="true"></div>
      <div class="sheet__head">
        <div>
          <p class="eyebrow">ऐप स्थिति <span>App status</span></p>
          <h2 id="statusSheetTitle">सब कुछ तैयार है / All set</h2>
          <p class="sheet__sub">ऐप इस समय कैसे चल रहा है / How the app is running</p>
        </div>
        <button class="icon-btn icon-btn--sm" type="button" data-close aria-label="बंद करें / Close">
          <span class="icon icon--sm" data-icon="close"></span>
        </button>
      </div>
      <div class="sheet__body">
        <div class="status-grid">
          <div class="status-item">
            <span class="status-item__label">आवाज़ / Voice</span>
            <span class="status-item__value"><span class="dot" aria-hidden="true"></span>${voice.hi} · ${voice.en}</span>
          </div>
          <div class="status-item">
            <span class="status-item__label">AI सहायक / AI</span>
            <span class="status-item__value"><span class="dot" aria-hidden="true"></span>${ai.hi} · ${ai.en}</span>
          </div>
          <div class="status-item">
            <span class="status-item__label">मोड / Mode</span>
            <span class="status-item__value"><span class="dot" aria-hidden="true"></span>${mode.hi} · ${mode.en}</span>
          </div>
          <div class="status-item">
            <span class="status-item__label">डेटा / Data</span>
            <span class="status-item__value"><span class="dot" aria-hidden="true"></span>इसी फ़ोन में / On-device</span>
          </div>
        </div>
        <p class="sheet__sub">अभी कोई इंटरनेट कनेक्शन या खाता ज़रूरी नहीं है। / No internet connection or account needed right now.</p>
      </div>
    </div>
  `;
}

function openStatusSheet() {
  const root = document.getElementById('status');
  if (!root) return;

  lastFocus = document.activeElement;
  root.innerHTML = renderStatusSheet();
  mountIcons(root);
  root.hidden = false;

  const closeBtn = root.querySelector('[data-close]');
  if (closeBtn) closeBtn.focus({ preventScroll: true });
}

function closeStatusSheet() {
  const root = document.getElementById('status');
  if (!root || root.hidden) return;
  root.hidden = true;
  root.innerHTML = '';
  if (lastFocus && typeof lastFocus.focus === 'function') {
    lastFocus.focus({ preventScroll: true });
  }
  lastFocus = null;
}

function wireDock() {
  const dock = document.getElementById('dock');
  if (!dock) return;

  dock.addEventListener('click', (event) => {
    const control = event.target.closest('[data-nav]');
    if (!control) return;
    const target = control.dataset.nav;

    if (target === 'mic') {
      showNotice('वॉइस इनपुट अगले अपडेट में आएगा। / Voice input arrives in the next milestone.');
      return;
    }
    if (target === 'type') {
      showNotice('लिखकर एंट्री करना अगले अपडेट में आएगा। / Typed entry arrives in the next milestone.');
      return;
    }
    if (SCREEN_IDS[target]) setScreen(target);
  });
}

function wireSearch() {
  const searchBtn = document.getElementById('searchBtn');
  const searchInput = document.getElementById('customerSearch');
  if (!searchBtn || !searchInput) return;

  searchBtn.addEventListener('click', () => {
    if (state.screen !== 'home') setScreen('home');
    searchInput.focus({ preventScroll: true });
    searchInput.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  });
}

function wireStatusSheet() {
  const statusLine = document.getElementById('statusLine');
  const sheetRoot = document.getElementById('status');

  if (statusLine) statusLine.addEventListener('click', openStatusSheet);

  if (sheetRoot) {
    sheetRoot.addEventListener('click', (event) => {
      if (event.target === sheetRoot || event.target.closest('[data-close]')) {
        closeStatusSheet();
      }
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeStatusSheet();
  });
}

function wireServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* offline shell is optional during development */
    });
  });
}

export function initApp() {
  applyAppearance();
  watchSystemMode(() => {
    /* theme is re-applied by applyAppearance; hooks can live here later */
  });
  mountIcons();
  renderShell();
  wireDock();
  wireSearch();
  wireStatusSheet();
  wireServiceWorker();
  setScreen(state.screen);
}

if (typeof document !== 'undefined') {
  initApp();
}
