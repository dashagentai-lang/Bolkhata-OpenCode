import { test } from 'node:test';
import assert from 'node:assert/strict';
import { icon, ICONS } from '../../app/icons.js';

const REQUIRED_ICONS = [
  'ledger', 'chart', 'mic', 'type', 'sliders', 'search', 'back', 'plus',
  'chevron', 'wallet', 'arrowUp', 'arrowDown', 'send', 'phone', 'edit',
  'trash', 'share', 'printer', 'camera', 'download', 'lock', 'key', 'eye',
  'check', 'close', 'settings', 'user', 'sun', 'moon', 'shield', 'copy', 'file'
];

test('every required icon is defined', () => {
  for (const name of REQUIRED_ICONS) {
    assert.ok(ICONS[name], `missing icon: ${name}`);
  }
});

test('icon() returns an accessible inline SVG inheriting currentColor', () => {
  for (const name of REQUIRED_ICONS) {
    const svg = icon(name);
    assert.match(svg, /^<svg /, `${name} should return an svg`);
    assert.match(svg, /viewBox="0 0 24 24"/);
    assert.match(svg, /stroke="currentColor"/);
    assert.match(svg, /aria-hidden="true"/);
  }
});

test('unknown icon names fail quietly', () => {
  assert.equal(icon('does-not-exist'), '');
});
