import { constants, copyFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { applyMigrations } from './db/migrate.js';

try {
  const env = process.env;
  const mount = env.RAILWAY_VOLUME_MOUNT_PATH;
  if (!mount || !path.isAbsolute(mount) || !statSync(mount, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error('Attach a Railway volume at /data before starting MyMyShop.');
  }
  const directory = path.resolve(mount);
  env.DATABASE_PATH ??= path.join(directory, 'store.sqlite');
  if (path.dirname(path.resolve(env.DATABASE_PATH)) !== directory) {
    throw new Error('DATABASE_PATH must point to a file on the Railway volume.');
  }
  env.HOST ??= '0.0.0.0';
  env.STOREFRONT_DIR ??= 'dist';
  if (env.ENABLE_CUSTOMER_ORDERS === 'true' && !env.CHECKOUT_CATALOG_PATH) {
    throw new Error('Set CHECKOUT_CATALOG_PATH before enabling customer orders.');
  }
  const config = loadConfig(env);
  const volumeCatalog = path.join(directory, 'checkout.json');
  if (config.appEnv === 'demo' && config.reviewOrdersOnly && config.checkoutCatalogPath === volumeCatalog && !existsSync(volumeCatalog)) {
    const seed = new URL('./checkout/portfolio-catalog.json', import.meta.url);
    try {
      copyFileSync(seed, volumeCatalog, constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  const db = openDatabase(config.databasePath);
  try {
    applyMigrations(db);
  } finally {
    db.close();
  }
  await import('./index.js');
} catch (error) {
  process.stderr.write(`Railway startup failed: ${error.message}\n`);
  process.exitCode = 1;
}
