import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeHtml,
  formatRupees,
  moneyParts,
  formatDate,
  formatDayMonth,
  formatRelativeDay,
  formatTime,
  formatToday
} from '../../lib/format.js';

test('formatRupees uses Indian digit grouping', () => {
  assert.equal(formatRupees(0), '₹0');
  assert.equal(formatRupees(500), '₹500');
  assert.equal(formatRupees(120000), '₹1,20,000');
  assert.equal(formatRupees(10000000), '₹1,00,00,000');
  assert.equal(formatRupees(1234.5), '₹1,234.5');
});

test('formatRupees supports negative amounts', () => {
  assert.equal(formatRupees(-1500), '-₹1,500');
  assert.equal(formatRupees(-120000), '-₹1,20,000');
  assert.equal(formatRupees(-0), '₹0');
});

test('moneyParts exposes structured parts', () => {
  const parts = moneyParts(-120000);
  assert.equal(parts.negative, true);
  assert.equal(parts.symbol, '₹');
  assert.equal(parts.whole, '1,20,000');
  assert.equal(parts.fraction, '');
  assert.equal(parts.text, '-₹1,20,000');
});

test('formatDate and formatDayMonth are language aware', () => {
  const ts = new Date(2026, 11, 31, 10, 12).getTime();
  assert.equal(formatDate(ts, 'en'), '31 Dec 2026');
  assert.equal(formatDate(ts, 'hi'), '31 दिसंबर 2026');
  assert.equal(formatDayMonth(ts, 'en'), '31 Dec');
  assert.equal(formatDayMonth(ts, 'hi'), '31 दिसंबर');
});

test('formatRelativeDay returns today, yesterday or a date', () => {
  const now = new Date(2026, 11, 31, 12, 0).getTime();
  const morning = new Date(2026, 11, 31, 8, 0).getTime();
  const yesterday = new Date(2026, 11, 30, 22, 0).getTime();
  const older = new Date(2026, 11, 29, 9, 0).getTime();
  assert.equal(formatRelativeDay(morning, 'hi', now), 'आज');
  assert.equal(formatRelativeDay(morning, 'en', now), 'Today');
  assert.equal(formatRelativeDay(yesterday, 'hi', now), 'कल');
  assert.equal(formatRelativeDay(yesterday, 'en', now), 'Yesterday');
  assert.equal(formatRelativeDay(older, 'en', now), '29 Dec 2026');
});

test('formatTime outputs a 12-hour lowercase time', () => {
  assert.equal(formatTime(new Date(2026, 11, 31, 10, 12).getTime()), '10:12 am');
  assert.equal(formatTime(new Date(2026, 11, 31, 0, 5).getTime()), '12:05 am');
  assert.equal(formatTime(new Date(2026, 11, 31, 13, 5).getTime()), '1:05 pm');
});

test('formatToday includes weekday and day month', () => {
  const now = new Date(2026, 11, 31, 12).getTime();
  assert.equal(formatToday(now, 'hi'), 'गुरुवार, 31 दिसंबर');
  assert.equal(formatToday(now, 'en'), 'Thursday, 31 December');
});

test('escapeHtml escapes HTML-sensitive characters', () => {
  assert.equal(escapeHtml('<script>"x" & \'y\'</script>'), '&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(42), '42');
});
