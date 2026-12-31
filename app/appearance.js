const THEME_KEY = 'bol-khata:theme';
const VALID_THEMES = ['auto', 'light', 'dark'];
const LIGHT_CHROME = '#f6f3ff';
const DARK_CHROME = '#120e20';

const listeners = new Set();
let mediaQuery = null;
let bound = false;

function systemPrefersDark() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function getStoredTheme() {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return VALID_THEMES.includes(value) ? value : 'auto';
  } catch {
    return 'auto';
  }
}

export function resolveTheme(theme = getStoredTheme()) {
  if (theme === 'auto') return systemPrefersDark() ? 'dark' : 'light';
  return theme === 'dark' ? 'dark' : 'light';
}

function bindSystemListener() {
  if (bound || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
  mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  mediaQuery.addEventListener('change', () => {
    if (getStoredTheme() !== 'auto') return;
    const effective = applyAppearance();
    listeners.forEach((callback) => {
      try {
        callback(effective);
      } catch {
        /* keep other listeners alive */
      }
    });
  });
  bound = true;
}

export function applyAppearance() {
  bindSystemListener();
  const stored = getStoredTheme();
  const effective = resolveTheme(stored);
  const root = document.documentElement;

  if (stored === 'auto') {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', stored);
  }
  root.style.colorScheme = effective;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', effective === 'dark' ? DARK_CHROME : LIGHT_CHROME);

  return effective;
}

export function setTheme(theme) {
  const next = VALID_THEMES.includes(theme) ? theme : 'auto';
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    /* storage unavailable — apply for this session only */
  }
  return applyAppearance();
}

export function watchSystemMode(onChange) {
  bindSystemListener();
  if (typeof onChange !== 'function') return () => {};
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}
