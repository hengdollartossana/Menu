import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bestDiscount,
  centsToKhr,
  createOrderSchema,
  discountPerItem,
  distanceMeters,
  formatUsd,
  nextStatuses,
  normalizePhone,
  parseUsd,
} from './index.js';

test('money stays in integers', () => {
  assert.equal(centsToKhr(750, 4000), 30_000);
  assert.equal(centsToKhr(175, 4100), 7_200); // 7,175 rounds to the nearest 100
  assert.equal(formatUsd(-100), '−$1.00');
  assert.equal(formatUsd(123_456), '$1,234.56');
  assert.equal(parseUsd('2.5'), 250);
  assert.equal(parseUsd('19.99'), 1999);
  assert.equal(parseUsd('1.999'), null);
  assert.equal(parseUsd('-1'), null);
});

test('discounts never go below zero and the best one wins', () => {
  assert.equal(discountPerItem(250, { type: 'PERCENT', value: 20 }), 50);
  assert.equal(discountPerItem(50, { type: 'FIXED', value: 60 }), 50);
  const product = { id: 'p', categoryId: 'c', priceCents: 300 };
  const best = bestDiscount(product, [
    { id: 'all', type: 'PERCENT', value: 10, productId: null, categoryId: null },
    { id: 'item', type: 'FIXED', value: 60, productId: 'p', categoryId: null },
    { id: 'other', type: 'PERCENT', value: 90, productId: 'x', categoryId: null },
  ]);
  assert.equal(best?.rule.id, 'item');
  assert.equal(best?.offCents, 60);
});

test('phone spellings match', () => {
  for (const s of ['012 345 678', '+855 12 345 678', '855-12-345-678', '+855 (0)12 345 678', '0085512345678'])
    assert.equal(normalizePhone(s), '012345678');
  assert.equal(normalizePhone('12'), null);
  assert.equal(normalizePhone('call me 012345678'), null);
});

test('distance', () => {
  const cafe = { lat: 11.5564, lng: 104.9282 };
  assert.equal(distanceMeters(cafe, cafe), 0);
  assert.ok(Math.abs(distanceMeters(cafe, { lat: 11.5654, lng: 104.9282 }) - 1001) < 3);
});

test('status moves', () => {
  assert.deepEqual(nextStatuses('PENDING', 'STAFF'), ['APPROVED', 'CANCELLED']);
  assert.ok(!nextStatuses('COOKING', 'STAFF').includes('CANCELLED'));
  assert.ok(nextStatuses('COOKING', 'ADMIN').includes('CANCELLED'));
  assert.deepEqual(nextStatuses('COMPLETED', 'ADMIN'), []);
  assert.deepEqual(nextStatuses('PENDING', 'CUSTOMER'), []);
});

test('an order cannot list a product twice', () => {
  const id = '3f0e6a1e-54d5-4b8f-9d2b-0f7f8f3c1a11';
  const base = {
    requestId: id, tableCode: 'x', location: { lat: 1, lng: 1 }, customerName: 'A',
    phone: '012345678', expectedTotalCents: 1,
  };
  assert.equal(createOrderSchema.safeParse({ ...base, lines: [{ productId: id, quantity: 1 }] }).success, true);
  assert.equal(
    createOrderSchema.safeParse({ ...base, lines: [{ productId: id, quantity: 1 }, { productId: id, quantity: 1 }] }).success,
    false,
  );
  assert.equal(createOrderSchema.safeParse({ ...base, lines: [{ productId: id, quantity: -1 }] }).success, false);
});
