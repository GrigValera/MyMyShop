import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openDatabase(databasePath) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000');
  return {
    get open() {
      return db.isOpen;
    },
    prepare: db.prepare.bind(db),
    exec: db.exec.bind(db),
    close: db.close.bind(db),
    transaction(callback) {
      function execute(mode, args) {
        db.exec(mode);
        try {
          const result = callback(...args);
          db.exec('COMMIT');
          return result;
        } catch (error) {
          if (db.isTransaction) db.exec('ROLLBACK');
          throw error;
        }
      }
      const transaction = (...args) => execute('BEGIN', args);
      transaction.immediate = (...args) => execute('BEGIN IMMEDIATE', args);
      return transaction;
    },
  };
}
