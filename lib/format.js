const MONTHS_SHORT = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर']
};

const MONTHS_FULL = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: MONTHS_SHORT.hi
};

const WEEKDAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार']
};

function langKey(lang) {
  return lang === 'en' ? 'en' : 'hi';
}

function toDate(ts) {
  if (ts instanceof Date) return ts;
  if (ts === undefined || ts === null) return new Date();
  return new Date(ts);
}

function groupIndian(whole) {
  if (whole.length <= 3) return whole;
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${last3}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function moneyParts(amount) {
  const numeric = Number(amount);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const fixed = (Math.round(abs * 100) / 100).toFixed(2);
  const [wholeRaw, fracRaw] = fixed.split('.');
  const fraction = fracRaw.replace(/0+$/, '');
  const whole = groupIndian(wholeRaw);
  const sign = negative && Number(fixed) !== 0 ? '-' : '';
  const symbol = '₹';
  const decimal = fraction ? `.${fraction}` : '';
  return {
    negative: sign === '-',
    symbol,
    whole,
    fraction,
    text: `${sign}${symbol}${whole}${decimal}`
  };
}

export function formatRupees(amount) {
  return moneyParts(amount).text;
}

export function formatDate(ts, lang = 'hi') {
  const date = toDate(ts);
  if (Number.isNaN(date.getTime())) return '';
  const l = langKey(lang);
  const month = MONTHS_SHORT[l][date.getMonth()];
  return `${date.getDate()} ${month} ${date.getFullYear()}`;
}

export function formatDayMonth(ts, lang = 'hi') {
  const date = toDate(ts);
  if (Number.isNaN(date.getTime())) return '';
  const l = langKey(lang);
  return `${date.getDate()} ${MONTHS_SHORT[l][date.getMonth()]}`;
}

function startOfLocalDay(value) {
  const date = toDate(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatRelativeDay(ts, lang = 'hi', now = Date.now()) {
  const date = toDate(ts);
  if (Number.isNaN(date.getTime())) return '';
  const today = startOfLocalDay(now);
  const target = startOfLocalDay(date);
  const diffDays = Math.round((today.getTime() - target.getTime()) / 86400000);
  const l = langKey(lang);
  if (diffDays === 0) return l === 'hi' ? 'आज' : 'Today';
  if (diffDays === 1) return l === 'hi' ? 'कल' : 'Yesterday';
  return formatDate(date, l);
}

export function formatTime(ts) {
  const date = toDate(ts);
  if (Number.isNaN(date.getTime())) return '';
  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'pm' : 'am';
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour12}:${minutes} ${suffix}`;
}

export function formatToday(now = Date.now(), lang = 'hi') {
  const date = toDate(now);
  if (Number.isNaN(date.getTime())) return '';
  const l = langKey(lang);
  const weekday = WEEKDAYS[l][date.getDay()];
  const month = MONTHS_FULL[l][date.getMonth()];
  return `${weekday}, ${date.getDate()} ${month}`;
}
