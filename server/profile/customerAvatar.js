import { randomUUID } from 'node:crypto';

const maxBytes = 2 * 1024 * 1024;
export const avatarSchema = { anyOf: [{ type: 'null' }, {
  type: 'object', required: ['mime', 'base64'], additionalProperties: false,
  properties: { mime: { enum: ['image/jpeg', 'image/png', 'image/webp'] },
    base64: { type: 'string', minLength: 4, maxLength: Math.ceil(maxBytes / 3) * 4 } },
}] };

export function decodeAvatar({ mime, base64 }) {
  const content = Buffer.from(base64, 'base64');
  if (content.length > maxBytes || content.toString('base64') !== base64) return null;
  if (mime === 'image/jpeg' && content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return content;
  if (mime === 'image/png' && content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return content;
  if (mime === 'image/webp' && content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP') return content;
  return null;
}

export function createCustomerAvatars(db) {
  const get = db.prepare('SELECT mime, content, version FROM customer_avatars WHERE actor_id = ?');
  const version = db.prepare('SELECT version FROM customer_avatars WHERE actor_id = ?');
  const remove = db.prepare('DELETE FROM customer_avatars WHERE actor_id = ?');
  const save = db.prepare(`INSERT INTO customer_avatars VALUES (?, ?, ?, ?)
    ON CONFLICT(actor_id) DO UPDATE SET mime = excluded.mime, content = excluded.content, version = excluded.version`);
  return {
    get: actorId => get.get(actorId),
    url(actorId) {
      const row = version.get(actorId);
      return row ? '/api/v1/me/avatar?v=' + row.version : null;
    },
    remove: actorId => remove.run(actorId),
    save: (actorId, mime, content) => save.run(actorId, mime, content, randomUUID()),
  };
}
