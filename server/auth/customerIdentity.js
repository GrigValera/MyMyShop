import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export function createCustomerIdentity(db) {
  const lookup = db.prepare('SELECT actor_id, password_salt, password_hash FROM customer_identities WHERE email = ?');
  const demoEmail = db.prepare('SELECT 1 FROM demo_identities WHERE email = ?');
  const insertActor = db.prepare("INSERT INTO actors VALUES (?, 'customer', ?)");
  const insertProfile = db.prepare('INSERT INTO actor_profiles VALUES (?, ?, ?)');
  const insertIdentity = db.prepare('INSERT INTO customer_identities VALUES (?, ?, ?, ?)');
  const createCustomer = db.transaction((email, displayName, salt, hash) => {
    if (lookup.get(email) || demoEmail.get(email)) return null;
    const actorId = randomUUID();
    const now = new Date().toISOString();
    insertActor.run(actorId, now);
    insertProfile.run(actorId, displayName, now);
    insertIdentity.run(email, actorId, salt, hash);
    return actorId;
  });
  return {
    async register({ email, password, displayName }) {
      const salt = randomBytes(16);
      const hash = await scrypt(password, salt, 64);
      return createCustomer.immediate(email.toLowerCase(), displayName.trim(), salt.toString('hex'), hash.toString('hex'));
    },
    async verify({ email, password }) {
      const identity = lookup.get(email.toLowerCase());
      const salt = identity ? Buffer.from(identity.password_salt, 'hex') : Buffer.alloc(16);
      const expected = identity ? Buffer.from(identity.password_hash, 'hex') : Buffer.alloc(64);
      const actual = await scrypt(password, salt, 64);
      return timingSafeEqual(actual, expected) && identity ? identity.actor_id : null;
    },
  };
}
