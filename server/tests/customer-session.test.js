import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../app.js';
import { openDatabase } from '../db/connection.js';
import { temporaryDatabase, testConfig } from './helpers.js';

const config = { ...testConfig, appEnv: 'production', publicOrigin: 'https://shop.example',
  enableDemoSignIn: false, enableTestActor: false, enableCustomerSignIn: true };
const headers = { origin: config.publicOrigin };
const credentials = { email: 'buyer@example.test', password: 'Shop!42a' };
const cookie = response => response.headers['set-cookie'].split(';')[0];

test('recovery replaces a password once and closes previous sessions', async t => {
  const { db } = temporaryDatabase(t);
  const app = buildApp({ config, db, logger: false });
  t.after(() => app.close());
  const send = (url, payload, requestHeaders = headers) => app.inject({
    method: 'POST', url: '/api/v1/' + url, headers: requestHeaders, payload,
  });
  const created = await send('customers', { ...credentials, displayName: 'Customer' });
  const ownerHeaders = { ...headers, cookie: cookie(created) };
  const issue = await send('customer/recovery-code', { password: credentials.password }, ownerHeaders);
  assert.equal(issue.statusCode, 200);
  assert.equal(issue.headers['cache-control'], 'no-store');
  const { code } = issue.json();
  assert.match(code, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(db.prepare('SELECT code_hash FROM customer_recovery_codes').get().code_hash, code);
  const password = 'A different selected passphrase 7!';
  const recover = (input, requestHeaders = headers) => send('customer/recover', {
    email: credentials.email, code: input, password,
  }, requestHeaders);
  assert.equal((await recover(code, { origin: 'https://elsewhere.example' })).statusCode, 403);
  assert.equal((await recover('a'.repeat(32))).statusCode, 401);
  assert.equal((await recover(code)).statusCode, 204);
  assert.equal((await recover(code)).statusCode, 401);
  assert.equal((await app.inject({ url: '/api/v1/me', headers: ownerHeaders })).statusCode, 401);
  assert.equal((await send('session', credentials)).statusCode, 401);
  assert.equal((await send('session', { ...credentials, password })).statusCode, 201);
});

test('a customer can register, use the profile, sign out and sign in after restart', async t => {
  const { db, databasePath } = temporaryDatabase(t);
  const app = buildApp({ config, db, logger: false });
  t.after(() => app.close());
  const register = (payload, requestHeaders = headers) => app.inject({
    method: 'POST', url: '/api/v1/customers', headers: requestHeaders, payload,
  });
  const payload = { ...credentials, displayName: 'Покупатель' };
  assert.equal((await register(payload, { origin: 'https://other.example' })).statusCode, 403);
  assert.equal((await register({ ...payload, password: 'short' })).statusCode, 400);
  assert.equal((await register({ ...payload, password: 'Numbers42' })).statusCode, 400);
  const created = await register(payload);
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().mode, 'customer');
  assert.match(created.headers['set-cookie'], /HttpOnly; SameSite=Lax; Secure/);
  assert.equal((await register({ ...payload, email: credentials.email.toUpperCase() })).statusCode, 409);
  const stored = db.prepare('SELECT password_salt, password_hash FROM customer_identities').get();
  assert.match(stored.password_hash, /^[0-9a-f]{128}$/);
  assert.match(stored.password_salt, /^[0-9a-f]{32}$/);
  const profile = await app.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie: cookie(created) } });
  assert.equal(profile.json().displayName, payload.displayName);
  const logout = await app.inject({ method: 'DELETE', url: '/api/v1/session', headers: { ...headers, cookie: cookie(created) } });
  assert.equal(logout.statusCode, 204);
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me', headers: { cookie: cookie(created) } })).statusCode, 401);
  await app.close();
  db.close();
  const reopened = openDatabase(databasePath);
  const next = buildApp({ config, db: reopened, logger: false });
  try {
    const login = payload => next.inject({ method: 'POST', url: '/api/v1/session', headers, payload });
    assert.equal((await login({ ...credentials, password: 'wrong' })).statusCode, 401);
    assert.equal((await login({ email: 'demo@mymyshop.dev', password: 'DemoShop-2026!' })).statusCode, 401);
    const loggedIn = await login(credentials);
    assert.equal(loggedIn.json().user.id, created.json().user.id);
    assert.equal((await next.inject({ method: 'GET', url: '/api/v1/session', headers: { cookie: cookie(loggedIn) } })).json().mode, 'customer');
    const own = { ...headers, cookie: cookie(loggedIn) };
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==';
    const patchPhoto = avatar => next.inject({ method: 'PATCH', url: '/api/v1/me', headers: own,
      payload: { displayName: 'Покупатель', avatar } });
    assert.equal((await patchPhoto({ mime: 'image/jpeg', base64: png })).statusCode, 400);
    const withPhoto = await patchPhoto({ mime: 'image/png', base64: png });
    assert.equal(withPhoto.statusCode, 200);
    const photoPath = withPhoto.json().avatarUrl;
    assert.equal((await next.inject({ url: photoPath })).statusCode, 401);
    const photo = await next.inject({ url: photoPath, headers: own });
    assert.equal(photo.headers['content-type'], 'image/png');
    assert.equal(photo.rawPayload.toString('base64'), png);
    assert.equal((await patchPhoto(null)).json().avatarUrl, null);
    assert.equal((await next.inject({ url: photoPath, headers: own })).statusCode, 404);
    const addressRoute = '/api/v1/customer/addresses';
    const address = await next.inject({ method: 'POST', url: addressRoute, headers: own,
      payload: { city: 'Москва', street: 'Example Street 10' } });
    assert.equal(address.statusCode, 201);
    assert.equal((await next.inject({ url: addressRoute, headers: own })).json().addresses[0].id, address.json().id);
    assert.equal((await next.inject({ method: 'DELETE', url: addressRoute + '/' + address.json().id, headers: own })).statusCode, 204);
    assert.deepEqual((await next.inject({ url: addressRoute, headers: own })).json().addresses, []);
    const newPassword = 'New selected password 24!';
    const changed = await next.inject({ method: 'PATCH', url: '/api/v1/customer/password', headers: own,
      payload: { currentPassword: credentials.password, newPassword } });
    assert.equal(changed.statusCode, 201);
    assert.equal((await next.inject({ url: '/api/v1/me', headers: own })).statusCode, 401);
    assert.equal((await login(credentials)).statusCode, 401);
    assert.equal((await login({ ...credentials, password: newPassword })).statusCode, 201);
  } finally {
    await next.close();
    reopened.close();
  }
});
