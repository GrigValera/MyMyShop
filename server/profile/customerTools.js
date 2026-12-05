import { randomUUID } from 'node:crypto';

export function createCustomerTools(db, orders) {
  const addresses = db.prepare('SELECT id, city, street FROM customer_addresses WHERE actor_id = ? ORDER BY rowid DESC LIMIT 1');
  const addAddress = db.prepare('INSERT INTO customer_addresses VALUES (?, ?, ?, ?)');
  const updateAddress = db.prepare('UPDATE customer_addresses SET city = ?, street = ? WHERE actor_id = ? AND id = ?');
  const latestAddress = db.prepare('SELECT id FROM customer_addresses WHERE actor_id = ? ORDER BY rowid DESC LIMIT 1');
  const removeAddress = db.prepare('DELETE FROM customer_addresses WHERE actor_id = ? AND id = ?');
  const reviews = db.prepare('SELECT product_id, rating, comment FROM customer_reviews WHERE actor_id = ?');
  const publicReviews = db.prepare(`
    SELECT r.rating, r.comment, r.updated_at, p.display_name
    FROM customer_reviews r JOIN actor_profiles p ON p.actor_id = r.actor_id
    WHERE r.product_id = ? ORDER BY r.updated_at DESC LIMIT 50`);
  const saveReview = db.prepare(`
    INSERT INTO customer_reviews VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(actor_id, product_id) DO UPDATE SET rating = excluded.rating,
      comment = excluded.comment, updated_at = excluded.updated_at`);
  const saveAddress = db.transaction((actorId, fields) => {
    const existing = latestAddress.get(actorId);
    const address = { id: existing?.id ?? randomUUID(), city: fields.city.trim(), street: fields.street.trim() };
    if (existing) updateAddress.run(address.city, address.street, actorId, existing.id);
    else addAddress.run(address.id, actorId, address.city, address.street);
    return address;
  });
  return {
    addresses: id => addresses.all(id),
    addAddress: saveAddress.immediate,
    removeAddress: (actorId, id) => removeAddress.run(actorId, id).changes,
    reviews(actorId) {
      const saved = new Map(reviews.all(actorId).map(row => [row.product_id, row]));
      const purchased = new Map();
      for (const order of orders.list(actorId)) {
        if (order.status !== 'delivered') continue;
        for (const item of order.items) {
          if (purchased.has(item.productId)) continue;
          purchased.set(item.productId, {
            id: item.productId, title: item.titleSnapshot, image: item.imageSnapshot, ...saved.get(item.productId),
          });
        }
      }
      return [...purchased.values()];
    },
    saveReview(actorId, input) {
      if (!this.reviews(actorId).some(item => item.id === input.productId)) return false;
      saveReview.run(actorId, input.productId, input.rating, input.comment.trim(), new Date().toISOString());
      return true;
    },
    publicReviews: productId => publicReviews.all(productId),
  };
}
