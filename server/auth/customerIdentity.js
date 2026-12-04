import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const digest = code => createHash('sha256').update(code).digest('hex');

export function createCustomerIdentity(db) {
  const lookup = db.prepare('SELECT actor_id, password_salt, password_hash FROM customer_identities WHERE email = ?');
  const demoEmail = db.prepare('SELECT 1 FROM demo_identities WHERE email = ?');
  const passwordForActor = db.prepare('SELECT password_salt, password_hash FROM customer_identities WHERE actor_id = ?');
  const changePassword = db.prepare(`UPDATE customer_identities SET password_salt = ?, password_hash = ?
    WHERE actor_id = ? AND password_hash = ?`);
  const revokeSessions = db.prepare('DELETE FROM sessions WHERE actor_id = ?');
  const recovery = db.prepare('SELECT code_hash, expires_at FROM customer_recovery_codes WHERE actor_id = ?');
  const setRecovery = db.prepare(`INSERT INTO customer_recovery_codes (actor_id, code_hash, expires_at) VALUES (?, ?, ?)
    ON CONFLICT(actor_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at`);
  const deleteRecovery = db.prepare('DELETE FROM customer_recovery_codes WHERE actor_id = ?');
  function updateCredentials(id, currentHash, salt, hash) {
    if (!changePassword.run(salt, hash, id, currentHash).changes) return false;
    deleteRecovery.run(id);
    revokeSessions.run(id);
    return true;
  }
  const replacePassword = db.transaction(updateCredentials);
  const storeRecovery = db.transaction((id, currentHash, codeHash, expiresAt = null) => {
    if (passwordForActor.get(id)?.password_hash !== currentHash) return false;
    setRecovery.run(id, codeHash, expiresAt);
    return true;
  });
  const redeemRecovery = db.transaction((id, currentHash, codeHash, salt, hash) => {
    const saved = recovery.get(id);
    if (!saved || (saved.expires_at !== null && Date.now() >= saved.expires_at) || !timingSafeEqual(Buffer.from(saved.code_hash, 'hex'), Buffer.from(codeHash, 'hex'))) return false;
    return updateCredentials(id, currentHash, salt, hash);
  });
  const insertActor = db.prepare("INSERT INTO actors VALUES (?, 'customer', ?)");
  const insertProfile = db.prepare('INSERT INTO actor_profiles VALUES (?, ?, ?)');
  const insertIdentity = db.prepare('INSERT INTO customer_identities (email, actor_id, password_salt, password_hash) VALUES (?, ?, ?, ?)');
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
    issueEmailRecoveryCode(email) {
      const identity = lookup.get(email.toLowerCase());
      if (!identity) return null;
      const code = randomBytes(24).toString('base64url');
      const expiresAt = Date.now() + 15 * 60_000;
      return storeRecovery.immediate(identity.actor_id, identity.password_hash, digest(code), expiresAt) ? code : null;
    },
    async issueRecoveryCode(actorId, password) {
      const identity = passwordForActor.get(actorId);
      if (!identity) return null;
      const supplied = await scrypt(password, Buffer.from(identity.password_salt, 'hex'), 64);
      if (!timingSafeEqual(supplied, Buffer.from(identity.password_hash, 'hex'))) return null;
      const code = randomBytes(24).toString('base64url');
      return storeRecovery.immediate(actorId, identity.password_hash, digest(code)) ? code : null;
    },
    async resetPassword(email, code, newPassword) {
      const identity = lookup.get(email.toLowerCase());
      const salt = randomBytes(16);
      const hash = await scrypt(newPassword, salt, 64);
      return identity ? redeemRecovery.immediate(identity.actor_id, identity.password_hash, digest(code), salt.toString('hex'), hash.toString('hex')) : false;
    },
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
