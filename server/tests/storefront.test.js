import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { buildApp } from '../app.js';
import { mountStorefront } from '../storefront.js';
import { temporaryDatabase, testConfig } from './helpers.js';

test('serves the storefront and deep links while leaving API failures and files separate', async t => {
  const { db, directory } = temporaryDatabase(t);
  const dist = path.join(directory, 'dist');
  mkdirSync(path.join(dist, 'assets'), { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<main>Storefront</main>');
  writeFileSync(path.join(dist, 'assets', 'index.css'), 'main { color: black; }');
  const app = buildApp({ config: { ...testConfig, mountPath: '/mymyshop' }, db, logger: false });
  mountStorefront(app, dist);
  t.after(() => app.close());
  assert.match((await app.inject('/')).body, /Storefront/);
  assert.match((await app.inject('/mymyshop')).body, /Storefront/);
  assert.match((await app.inject('/mymyshop/account/orders/123/payment')).body, /Storefront/);
  assert.match((await app.inject('/account/orders/123/payment')).body, /Storefront/);
  assert.match((await app.inject('/assets/index.css')).headers['content-type'], /text\/css/);
  assert.equal((await app.inject('/assets/missing.css')).statusCode, 404);
  assert.equal((await app.inject('/api/v1/missing')).json().code, 'not_found');
  assert.equal((await app.inject('/api/v1/health')).json().status, 'ok');
  assert.equal((await app.inject('/mymyshop/api/v1/health')).json().status, 'ok');
  assert.equal((await app.inject('/%2e%2e/database.sqlite')).statusCode, 404);
});
