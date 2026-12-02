import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export function createCustomerIdentity(db) {
  const lookup = db.prepare('SELECT actor_id, password_salt, password_hash FROM customer_identities WHERE email = ?');
  const demoEmail = db.prepare('SELECT 1 FROM demo_identities WHERE email = ?');
  const passwordForActor = db.prepare('SELECT password_salt, password_hash FROM customer_identities WHERE actor_id = ?');
  const changePassword = db.prepare(`UPDATE customer_identities SET password_salt = ?, password_hash = ?
    WHERE actor_id = ? AND password_hash = ?`);
  const revokeSessions = db.prepare('DELETE FROM sessions WHERE actor_id = ?');
  const replacePassword = db.transaction((id, currentHash, salt, hash) => {
    if (!changePassword.run(salt, hash, id, currentHash).changes) return false;
    revokeSessions.run(id);
    return true;
  });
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
    async changePassword(actorId, currentPassword, newPassword) {
      const identity = passwordForActor.get(actorId);
      if (!identity) return false;
      const supplied = await scrypt(currentPassword, Buffer.from(identity.password_salt, 'hex'), 64);
      if (!timingSafeEqual(supplied, Buffer.from(identity.password_hash, 'hex'))) return false;
      const salt = randomBytes(16);
      const hash = await scrypt(newPassword, salt, 64);
      return replacePassword.immediate(actorId, identity.password_hash, salt.toString('hex'), hash.toString('hex'));
    },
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
