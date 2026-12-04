import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { buildApp } from '../app.js';
import { temporaryDatabase, testConfig } from './helpers.js';

function storefront(t, configured = true, overrides = {}, { pickup, deliverCustomerMail } = {}) {
  const { db, directory } = temporaryDatabase(t);
  const checkoutCatalogPath = join(directory, 'checkout.json');
  writeFileSync(checkoutCatalogPath, JSON.stringify({
    currency: 'RUB',
    products: [
      { source: 'demo', id: 1, title: 'First item', unitMinor: 19000, saleMinor: 15000, stock: 3 },
      { source: 'demo', id: 2, title: 'Second item', unitMinor: 29900, stock: 1 },
    ],
    delivery: [
      pickup ?? { id: 'counter', type: 'pickup', label: 'Pickup', address: 'Test location', priceMinor: 0, daysMin: 1, daysMax: 1 },
      { id: 'courier', type: 'courier', label: 'Courier', postalPrefixes: ['101'], cities: ['Москва'], priceMinor: 25000, daysMin: 1, daysMax: 2 },
    ],
  }));
  const config = { ...testConfig, enableCustomerSignIn: true, enableCustomerOrders: true, enableSandboxPayment: true,
    checkoutCatalogPath: configured ? checkoutCatalogPath : undefined, ...overrides };
  const app = buildApp({ db, config, deliverCustomerMail, logger: false });
  t.after(() => app.close());
  const quote = (payload, origin = testConfig.publicOrigin) => app.inject({
    method: 'POST', url: '/api/v1/checkout/quote', headers: { origin }, payload,
  });
  return Object.assign(quote, { app, config });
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
  assert.deepEqual((await quote({ items, city: 'Москва' })).json().delivery.map(method => method.type), ['pickup', 'courier']);
  assert.deepEqual((await quote({ items, city: 'Казань' })).json().delivery.map(method => method.type), ['pickup']);
  assert.equal((await quote({ items: [{ ...product(1), price: 0.01 }] })).statusCode, 400);
  assert.equal((await quote({ items, postalCode: '101' })).statusCode, 400);
  assert.equal((await quote({ items }, 'https://other.example')).statusCode, 403);
  const mixed = (await quote({ items: [product(1), { ...product(1), pricing: 'sale' }] })).json();
  assert.deepEqual(mixed.lines.map(line => line.unitMinor), [19000, 15000]);
  assert.equal(mixed.subtotalMinor, 34000);
  assert.equal((await quote({ items: [product(1, 2), { ...product(1, 2), pricing: 'sale' }] })).statusCode, 409);
});

test('online checkout persists decline, settles once on retry and releases stock on cancellation', async t => {
  const { app } = storefront(t);
  const origin = testConfig.publicOrigin;
  const account = await app.inject({
    method: 'POST', url: '/api/v1/customers', headers: { origin },
    payload: { email: 'online@example.test', displayName: 'Online customer', password: 'Selected password 42!' },
  });
  const headers = { origin, cookie: account.headers['set-cookie'].split(';')[0] };
  const place = id => app.inject({ method: 'POST', url: '/api/v1/orders', headers, payload: {
    items: [product(id)], deliveryId: 'counter', recipient: 'Online customer', phone: '+70000000000',
    payment: 'online', expectedTotalMinor: id === 1 ? 19000 : 29900, requestKey: randomUUID(),
  } });
  const pay = (id, outcome, requestHeaders = headers) => app.inject({
    method: 'POST', url: '/api/v1/orders/' + id + '/payment', headers: requestHeaders, payload: { outcome },
  });
  const order = (await place(1)).json();
  assert.equal(order.status, 'awaiting_payment');
  assert.equal((await pay(order.id, 'success', { origin })).statusCode, 401);
  assert.equal((await pay(order.id, 'decline')).json().paymentSnapshot.status, 'sandbox_declined');
  const paid = (await pay(order.id, 'success')).json();
  assert.equal(paid.status, 'processing');
  assert.equal(paid.paymentSnapshot.status, 'sandbox_paid');
  assert.equal((await pay(order.id, 'success')).json().paymentSnapshot.reference, paid.paymentSnapshot.reference);
  const pending = (await place(2)).json();
  assert.equal((await place(2)).statusCode, 409);
  assert.equal((await pay(pending.id, 'cancel')).json().status, 'cancelled');
  assert.equal((await pay(pending.id, 'success')).statusCode, 409);
  assert.equal((await place(2)).statusCode, 201);
});

test('review checkout uses configured delivery coverage and completes without external delivery', async t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { app } = storefront(t, true, { reviewOrdersOnly: true });
  const origin = testConfig.publicOrigin;
  const account = await app.inject({
    method: 'POST', url: '/api/v1/customers', headers: { origin },
    payload: { email: 'courier@example.test', displayName: 'Courier customer', password: 'Selected password 42!' },
  });
  const headers = { origin, cookie: account.headers['set-cookie'].split(';')[0] };
  const input = {
    items: [product(1)], city: 'Москва', address: 'Example Street 10', deliveryId: 'courier',
    recipient: 'Courier customer', phone: '+70000000000', expectedTotalMinor: 44000, requestKey: randomUUID(),
  };
  const place = payment => app.inject({ method: 'POST', url: '/api/v1/orders', headers, payload: { ...input, payment } });
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/orders', headers, payload: {
    ...input, payment: 'cash_on_delivery', city: 'Ереван',
  } })).statusCode, 400);
  const deferred = await app.inject({ method: 'POST', url: '/api/v1/orders', headers, payload: {
    ...input, requestKey: randomUUID(), payment: 'cash_on_delivery', city: 'Москва',
  } });
  assert.equal(deferred.statusCode, 201);
  assert.equal(deferred.json().paymentSnapshot.status, 'due_on_delivery');
  const created = await place('online');
  assert.equal(created.statusCode, 201);
  const { id } = created.json();
  const path = '/api/v1/orders/' + id;
  const read = () => app.inject({ url: path, headers }).then(response => response.json());
  const pay = () => app.inject({ method: 'POST', url: path + '/payment', headers, payload: { outcome: 'success' } }).then(response => response.json());
  assert.equal((await read()).status, 'awaiting_payment');
  const paid = await pay();
  assert.equal(paid.status, 'processing');
  t.mock.timers.tick(30_000);
  assert.equal((await read()).status, 'shipped');
  t.mock.timers.tick(30_000);
  assert.equal((await read()).status, 'delivered');
  assert.equal((await pay()).paymentSnapshot.reference, paid.paymentSnapshot.reference);
  const contact = await app.inject({ url: '/api/v1/customer/checkout', headers });
  assert.deepEqual(contact.json().contact, { name: input.recipient, phone: input.phone });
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

test('an order reserves stock once and is visible only to the account that placed it', async t => {
  const quote = storefront(t);
  const { app, config } = quote;
  const origin = testConfig.publicOrigin;
  async function customer(email) {
    const response = await app.inject({
      method: 'POST', url: '/api/v1/customers', headers: { origin },
      payload: { email, displayName: 'Customer', password: 'Selected password 42!' },
    });
    assert.equal(response.statusCode, 201);
    return { id: response.json().user.id, cookie: response.headers['set-cookie'].split(';')[0] };
  }
  const { cookie: buyer } = await customer('owner@example.test');
  const { cookie: other } = await customer('other@example.test');
  const operator = await customer('operator@example.test');
  config.orderOperatorActorId = operator.id;
  const items = [product(1, 2)];
  const payload = { items, deliveryId: 'courier', postalCode: '101000', address: 'Example Street 12',
    recipient: 'Customer', phone: '+70000000000', payment: 'card_on_delivery',
    expectedTotalMinor: 63000, requestKey: randomUUID() };
  const place = (data, cookie) => app.inject({ method: 'POST', url: '/api/v1/orders',
    headers: { origin, ...(cookie ? { cookie } : {}) }, payload: data });
  assert.equal((await place(payload)).statusCode, 401);
  assert.equal((await place({ ...payload, expectedTotalMinor: 1 }, buyer)).json().code, 'price_changed');
  assert.equal((await place({ ...payload, postalCode: '630000' }, buyer)).statusCode, 400);
  const created = await place(payload, buyer);
  assert.equal(created.statusCode, 201);
  const order = created.json();
  assert.equal(order.paymentSnapshot.status, 'due_on_delivery');
  assert.equal(order.totals.totalMinor, 63000);
  assert.deepEqual(order.deliverySnapshot.addressLines, ['101000', 'Example Street 12']);
  const retry = await place(payload, buyer);
  assert.equal(retry.statusCode, 200);
  assert.equal(retry.json().id, order.id);
  assert.equal((await quote({ items })).json().unavailable[0].available, 1);
  const list = cookie => app.inject({ method: 'GET', url: '/api/v1/orders', headers: { cookie } });
  assert.equal((await list(buyer)).json().orders.length, 1);
  assert.deepEqual((await list(other)).json().orders, []);
  assert.equal((await app.inject({ url: '/api/v1/orders/' + order.id, headers: { cookie: other } })).statusCode, 404);
  assert.equal((await app.inject({ url: '/api/v1/operator/orders', headers: { cookie: buyer } })).statusCode, 403);
  const orderQueue = await app.inject({ url: '/api/v1/operator/orders', headers: { cookie: operator.cookie } });
  assert.equal(orderQueue.json().orders[0].id, order.id);
  const update = (action, cookie) => app.inject({ method: 'PATCH', url: '/api/v1/operator/orders/' + order.id,
    headers: { origin, cookie }, payload: { action } });
  assert.equal((await update('ready', buyer)).statusCode, 403);
  assert.equal((await update('deliver', operator.cookie)).statusCode, 409);
  assert.equal((await update('ready', operator.cookie)).json().status, 'shipped');
  assert.equal((await update('deliver', operator.cookie)).json().status, 'delivered');
  assert.equal((await list(buyer)).json().orders[0].status, 'delivered');
  const review = cookie => app.inject({ method: 'PUT', url: '/api/v1/customer/reviews', headers: { origin, cookie },
    payload: { productId: 'demo:1', rating: 4, comment: 'Review for delivered purchase' } });
  assert.equal((await review(other)).statusCode, 403);
  assert.equal((await review(buyer)).statusCode, 204);
  assert.equal((await app.inject({ url: '/api/v1/product-reviews/demo/1' })).json().reviews[0].rating, 4);
});

test('customer phone, saved address, pickup and transactional messages work together', async t => {
  const mail = [];
  const quote = storefront(t, true, { reviewOrdersOnly: true, customerSender: 'shop@example.test', customerMailKey: 'unused' }, {
    pickup: { id: 'pickup', type: 'pickup', cities: ['Москва'], label: 'Pickup', address: 'Original pickup', priceMinor: 0, daysMin: 1, daysMax: 1 },
    deliverCustomerMail: async (_, message) => { mail.push(message); return true; },
  });
  const { app } = quote;
  const origin = testConfig.publicOrigin;
  const email = 'buyer@example.test';
  const password = 'registration password';
  const phone = '+70000000000';
  const call = (method, url, payload, cookie) => app.inject({ method, url, payload, headers: { origin, ...(cookie && { cookie }) } });
  const account = await call('POST', '/api/v1/customers', { email, password, displayName: 'Buyer' });
  assert.equal(account.statusCode, 201);
  const cookie = account.headers['set-cookie'].split(';')[0];
  const save = street => call('POST', '/api/v1/customer/addresses', { city: 'Москва', street }, cookie);
  const initial = await save('Original Street 11');
  const current = await save('Updated Street 42');
  assert.equal(current.json().id, initial.json().id);
  assert.equal((await call('PATCH', '/api/v1/me', { displayName: 'Buyer', phone }, cookie)).json().phone, phone);
  const checkout = await call('GET', '/api/v1/customer/checkout', undefined, cookie);
  assert.deepEqual(checkout.json().addresses.map(({ street }) => street), ['Updated Street 42']);
  assert.equal(checkout.json().contact.phone, phone);

  const items = [product(1)];
  const regions = ['Москва', 'Санкт-Петербург', 'Новосибирск', 'Екатеринбург', 'Казань', 'Красноярск', 'Нижний Новгород'];
  const locations = await Promise.all(regions.map(async city => (await quote({ city, items })).json().delivery.filter(method => method.type === 'pickup')));
  for (const points of locations) assert.equal(new Set(points.map(({ address }) => address)).size, 5);
  const location = locations[1][3];
  const input = { items, city: 'Санкт-Петербург', deliveryId: location.id, expectedTotalMinor: 19000, payment: 'online',
    recipient: 'Buyer', phone, requestKey: randomUUID() };
  assert.equal((await call('POST', '/api/v1/orders', { ...input, city: 'Москва' }, cookie)).statusCode, 400);
  const order = await call('POST', '/api/v1/orders', input, cookie);
  assert.equal(order.statusCode, 201);
  assert.deepEqual(order.json().deliverySnapshot.addressLines, [location.address]);
  const paid = await call('POST', '/api/v1/orders/' + order.json().id + '/payment', { outcome: 'success' }, cookie);
  assert.equal(paid.json().confirmationEmail, 'accepted');
  assert.equal(mail[0].email, email);
  assert.match(mail[0].subject, new RegExp(order.json().displayNumber));
  assert.equal((await call('POST', '/api/v1/customer/recovery-email', { email })).statusCode, 202);
  assert.equal((await call('POST', '/api/v1/customer/recovery-email', { email: 'unknown@example.test' })).statusCode, 202);
  assert.equal(mail.length, 2);
  const code = mail[1].message.match(/[A-Za-z0-9_-]{32}/)[0];
  assert.equal((await call('POST', '/api/v1/customer/recover', { email, code, password: 'replacement password' })).statusCode, 204);
  assert.equal((await call('POST', '/api/v1/customer/recover', { email, code, password })).statusCode, 401);
  assert.equal((await call('GET', '/api/v1/me', undefined, cookie)).statusCode, 401);
});
