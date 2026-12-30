import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, parseSettings, shippingFor } from './settings.js';

test('shipping is free from the threshold on', () => {
  assert.equal(shippingFor(44.99, DEFAULT_SETTINGS), 4.5);
  assert.equal(shippingFor(45, DEFAULT_SETTINGS), 0);
  assert.equal(shippingFor(0.1 + 0.2, { shippingCost: 2, freeShippingThreshold: 0.3 }), 0);
});

test('WhatsApp numbers end up in international format', () => {
  for (const n of ['+593 99 325 5330', '0993255330', '593-0993255330', '593993255330']) {
    assert.equal(parseSettings({ ...DEFAULT_SETTINGS, whatsappNumber: n }).whatsappNumber, '593993255330');
  }
});

test('invalid settings are refused', () => {
  for (const bad of [
    undefined,
    { whatsappNumber: '' },
    { whatsappNumber: '99325533' },
    { whatsappNumber: '59399325533' },
    { whatsappNumber: { $ne: 1 } },
    { shippingCost: -1 },
    { shippingCost: '4' },
    { freeShippingThreshold: null },
  ]) {
    assert.ok(parseSettings(bad && { ...DEFAULT_SETTINGS, ...bad }).error);
  }
});
