import { randomUUID } from 'node:crypto';
import { calculateQuote, quoteSchema } from './quote.js';

const payments = {
  card_on_delivery: { ru: 'Картой при получении', en: 'Card on delivery' },
  cash_on_delivery: { ru: 'Наличными при получении', en: 'Cash on delivery' },
};

export const orderSchema = {
  ...quoteSchema,
  required: ['items', 'deliveryId', 'payment', 'recipient', 'phone', 'requestKey', 'expectedTotalMinor'],
  properties: {
    ...quoteSchema.properties,
    deliveryId: { type: 'string', minLength: 1, maxLength: 40 },
    payment: { enum: Object.keys(payments) },
    recipient: { type: 'string', minLength: 2, maxLength: 80, pattern: '\\S' },
    phone: { type: 'string', minLength: 10, maxLength: 30, pattern: '^[+0-9() -]+$' },
    address: { type: 'string', maxLength: 240 },
    requestKey: { type: 'string', pattern: '^[0-9a-f-]{36}$' },
    expectedTotalMinor: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
  },
};

export function createOrderRepository(db, catalog) {
  const reservedQuantity = db.prepare('SELECT coalesce(sum(quantity), 0) AS count FROM ordered_stock WHERE source = ? AND product_id = ?');
  const reserved = (source, id) => reservedQuantity.get(source, id).count;
  const list = db.prepare('SELECT details FROM customer_orders WHERE actor_id = ? ORDER BY placed_at DESC, id DESC');
  const find = db.prepare('SELECT details FROM customer_orders WHERE actor_id = ? AND id = ?');
  const prior = db.prepare('SELECT request_payload, details FROM customer_orders WHERE actor_id = ? AND request_key = ?');
  const insert = db.prepare('INSERT INTO customer_orders VALUES (?, ?, ?, ?, ?, ?)');
  const reserve = db.prepare('INSERT INTO ordered_stock VALUES (?, ?, ?, ?)');
  const place = db.transaction((actorId, input) => {
    const { requestKey, ...payload } = input;
    const previous = prior.get(actorId, requestKey);
    if (previous) return previous.request_payload === JSON.stringify(payload)
      ? { order: JSON.parse(previous.details), replay: true } : { code: 'conflict' };

    const quote = calculateQuote(catalog, payload, reserved);
    if (quote.unavailable) return { code: 'stock', unavailable: quote.unavailable };
    const delivery = quote.delivery.find(method => method.id === payload.deliveryId);
    if (!delivery || (delivery.type === 'courier' && (!payload.address || payload.address.trim().length < 8)) ||
        payload.phone.replace(/\D/g, '').length < 10) return { code: 'validation' };
    if (payload.expectedTotalMinor !== delivery.totalMinor) return { code: 'price_changed' };

    const id = randomUUID();
    const placedAt = new Date().toISOString();
    const order = {
      id, displayNumber: id.slice(0, 8).toUpperCase(), placedAt, status: 'processing', currency: quote.currency,
      items: quote.lines.map(line => ({
        productId: `${line.source}:${line.id}`, titleSnapshot: line.title, quantity: line.quantity,
        unitPriceMinor: line.unitMinor, lineTotalMinor: line.totalMinor,
      })),
      totals: { subtotalMinor: quote.subtotalMinor, deliveryMinor: delivery.priceMinor, totalMinor: delivery.totalMinor },
      deliverySnapshot: {
        recipientLabel: payload.recipient.trim(), phone: payload.phone, methodLabel: delivery.label,
        addressLines: delivery.type === 'pickup' ? [delivery.address] : [payload.city ?? payload.postalCode, payload.address.trim()],
        daysMin: delivery.daysMin, daysMax: delivery.daysMax,
      },
      paymentSnapshot: { methodLabel: payments[payload.payment], status: 'due_on_delivery' },
    };
    insert.run(id, actorId, requestKey, JSON.stringify(payload), placedAt, JSON.stringify(order));
    for (const line of quote.lines) reserve.run(id, line.source, line.id, line.quantity);
    return { order };
  });
  return {
    reserved,
    place: (actorId, input) => place.immediate(actorId, input),
    list: actorId => list.all(actorId).map(row => JSON.parse(row.details)),
    find: (actorId, id) => JSON.parse(find.get(actorId, id)?.details ?? 'null'),
  };
}
