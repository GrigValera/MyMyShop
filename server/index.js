import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { buildApp } from './app.js';
import { mountStorefront } from './storefront.js';

let app;
let db;
try {
  const config = loadConfig();
  db = openDatabase(config.databasePath);
  app = buildApp({ config, db });
  if (process.env.STOREFRONT_DIR) mountStorefront(app, process.env.STOREFRONT_DIR);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, async () => {
      try {
        await app.close();
        db.close();
      } finally {
        process.exit(0);
      }
    });
  }
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  process.stderr.write(`Server startup failed: ${error.message}\n`);
  await app?.close();
  db?.close();
  process.exitCode = 1;
}
