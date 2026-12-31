import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhone,
  isValidIndianMobile,
  formatPhone,
  telLink,
  waLink
} from '../../lib/phone.js';

test('normalizePhone strips formatting and Indian prefixes', () => {
  assert.equal(normalizePhone('+91 98765 43210'), '9876543210');
  assert.equal(normalizePhone('919876543210'), '9876543210');
  assert.equal(normalizePhone('09876543210'), '9876543210');
  assert.equal(normalizePhone('98765-43210'), '9876543210');
  assert.equal(normalizePhone('0091 98765 43210'), '9876543210');
});

test('normalizePhone returns empty string for missing digits', () => {
  assert.equal(normalizePhone(''), '');
  assert.equal(normalizePhone(null), '');
  assert.equal(normalizePhone('abc'), '');
});

test('isValidIndianMobile checks 10-digit 6-9 prefixes', () => {
  assert.equal(isValidIndianMobile('9876543210'), true);
  assert.equal(isValidIndianMobile('+91 98765 43210'), true);
  assert.equal(isValidIndianMobile('6123456789'), true);
  assert.equal(isValidIndianMobile('5123456789'), false);
  assert.equal(isValidIndianMobile('98765'), false);
});

test('formatPhone formats Indian numbers', () => {
  assert.equal(formatPhone('9876543210'), '+91 98765 43210');
  assert.equal(formatPhone('+91 98765 43210'), '+91 98765 43210');
  assert.equal(formatPhone(''), '');
});

test('telLink and waLink build usable links', () => {
  assert.equal(telLink('9876543210'), 'tel:+919876543210');
  assert.equal(telLink('+91 98765 43210'), 'tel:+919876543210');
  assert.equal(telLink(''), '');
  assert.equal(waLink('9876543210'), 'https://wa.me/919876543210');
  assert.equal(
    waLink('+91 98765 43210', 'नमस्ते जी'),
    `https://wa.me/919876543210?text=${encodeURIComponent('नमस्ते जी')}`
  );
  assert.equal(waLink('', 'hello'), '');
});
