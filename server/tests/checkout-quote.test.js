import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { buildApp } from '../app.js';
import { temporaryDatabase, testConfig } from './helpers.js';

function storefront(t, configured = true) {
  const { db, directory } = temporaryDatabase(t);
  const checkoutCatalogPath = join(directory, 'checkout.json');
  writeFileSync(checkoutCatalogPath, JSON.stringify({
    currency: 'RUB',
    products: [
      { source: 'demo', id: 1, title: 'First item', unitMinor: 19000, stock: 3 },
      { source: 'demo', id: 2, title: 'Second item', unitMinor: 29900, stock: 1 },
    ],
    delivery: [
      { id: 'counter', type: 'pickup', label: 'Pickup', address: 'Test location', priceMinor: 0, daysMin: 1, daysMax: 1 },
      { id: 'courier', type: 'courier', label: 'Courier', postalPrefixes: ['101'], priceMinor: 25000, daysMin: 1, daysMax: 2 },
    ],
  }));
  const app = buildApp({ db, config: { ...testConfig, checkoutCatalogPath: configured ? checkoutCatalogPath : undefined }, logger: false });
  t.after(() => app.close());
  return (payload, origin = testConfig.publicOrigin) => app.inject({
    method: 'POST', url: '/api/v1/checkout/quote', headers: { origin }, payload,
  });
}

const product = (id, quantity = 1, source = 'demo') => ({ id, quantity, source });

test('checkout ignores client prices and quotes only pickup or couriers serving the supplied postal code', async t => {
  const quote = storefront(t);
  const items = [product(1), product(2), product(1)];
  const result = await quote({ items, postalCode: '101000' });
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers['cache-control'], 'no-store');
  const data = result.json();
  assert.equal(data.subtotalMinor, 67900);
  assert.deepEqual(data.lines.map(line => [line.id, line.quantity, line.unitMinor]), [[1, 2, 19000], [2, 1, 29900]]);
  assert.deepEqual(data.delivery.map(method => [method.type, method.totalMinor]), [['pickup', 67900], ['courier', 92900]]);
  assert.deepEqual((await quote({ items, postalCode: '630000' })).json().delivery.map(method => method.type), ['pickup']);
  assert.deepEqual((await quote({ items })).json().delivery.map(method => method.type), ['pickup']);
  assert.equal((await quote({ items: [{ ...product(1), price: 0.01 }] })).statusCode, 400);
  assert.equal((await quote({ items, postalCode: '101' })).statusCode, 400);
  assert.equal((await quote({ items }, 'https://other.example')).statusCode, 403);
});

test('a quoted line cannot exceed stock across duplicate entries or match an unrelated catalog by ID', async t => {
  const quote = storefront(t);
  const response = await quote({ items: [product(1, 2), product(1, 2), product(2, 1, 'api')] });
  assert.equal(response.statusCode, 409);
  assert.deepEqual(response.json().unavailable, [
    { ...product(1, 4), available: 3 },
    { ...product(2, 1, 'api'), available: 0 },
  ]);
});

test('checkout is unavailable without merchant configuration', async t => {
  const quote = storefront(t, false);
  assert.equal((await quote({ items: [product(1)] })).statusCode, 503);
});
