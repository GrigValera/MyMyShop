import { randomUUID } from 'node:crypto';
import { calculateQuote, quoteSchema } from './quote.js';

const payments = {
  card_on_delivery: { ru: 'Картой при получении', en: 'Card on delivery' },
  cash_on_delivery: { ru: 'Наличными при получении', en: 'Cash on delivery' },
  online: { ru: 'Онлайн картой', en: 'Online by card' },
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

const paymentWindow = 30 * 60 * 1000;
const expirationCutoff = () => new Date(Date.now() - paymentWindow).toISOString();
const expired = order => order.status === 'awaiting_payment' && order.placedAt <= expirationCutoff();

export function createOrderRepository(db, catalog, onlineEnabled, { simulateFulfillment = false } = {}) {
  const reservedQuantity = db.prepare(`
    SELECT coalesce(sum(stock.quantity), 0) AS count FROM ordered_stock stock
    JOIN customer_orders orders ON orders.id = stock.order_id
    WHERE stock.source = ? AND stock.product_id = ?
      AND json_extract(orders.details, '$.status') <> 'cancelled'
      AND (json_extract(orders.details, '$.status') <> 'awaiting_payment' OR orders.placed_at > ?)`);
  const reserved = (source, id) => reservedQuantity.get(source, id, expirationCutoff()).count;
  const list = db.prepare('SELECT details FROM customer_orders WHERE actor_id = ? ORDER BY placed_at DESC, id DESC');
  const latest = db.prepare('SELECT details FROM customer_orders WHERE actor_id = ? ORDER BY placed_at DESC, id DESC LIMIT 1');
  const listForOperator = db.prepare(`SELECT details FROM customer_orders
    WHERE json_extract(details, '$.status') IN ('processing', 'ready_for_pickup', 'shipped', 'delivered')
    ORDER BY placed_at DESC, id DESC`);
  const find = db.prepare('SELECT details FROM customer_orders WHERE actor_id = ? AND id = ?');
  const findForOperator = db.prepare('SELECT actor_id, details FROM customer_orders WHERE id = ?');
  const prior = db.prepare('SELECT request_payload, details FROM customer_orders WHERE actor_id = ? AND request_key = ?');
  const insert = db.prepare('INSERT INTO customer_orders VALUES (?, ?, ?, ?, ?, ?)');
  const reserve = db.prepare('INSERT INTO ordered_stock VALUES (?, ?, ?, ?)');
  const update = db.prepare('UPDATE customer_orders SET details = ? WHERE actor_id = ? AND id = ?');
  const fulfillmentTimes = now => ({
    readyAt: new Date(now + 30_000).toISOString(),
    completedAt: new Date(now + 60_000).toISOString(),
  });
  function present(order) {
    const canAdvance = ['processing', 'ready_for_pickup', 'shipped'].includes(order.status);
    const confirmedAt = Date.parse(order.paymentSnapshot.paidAt ?? order.placedAt);
    const fulfillment = order.reviewFulfillment ?? (simulateFulfillment && canAdvance && Number.isFinite(confirmedAt)
      ? fulfillmentTimes(confirmedAt) : null);
    if (fulfillment && canAdvance) {
      order = { ...order, reviewFulfillment: fulfillment };
      const now = new Date().toISOString();
      if (now >= fulfillment.completedAt) return { ...order, status: 'delivered' };
      if (order.status === 'processing' && now >= fulfillment.readyAt) {
        return { ...order, status: (order.deliverySnapshot.type === 'pickup' || (!order.deliverySnapshot.type && order.deliverySnapshot.addressLines?.length === 1)) ? 'ready_for_pickup' : 'shipped' };
      }
    }
    if (expired(order)) return { ...order, status: 'cancelled', paymentSnapshot: { ...order.paymentSnapshot, status: 'payment_expired' } };
    if (order.status !== 'awaiting_payment') return order;
    return { ...order, paymentSnapshot: {
      ...order.paymentSnapshot, expiresAt: new Date(Date.parse(order.placedAt) + paymentWindow).toISOString(),
    } };
  }
  const place = db.transaction((actorId, input) => {
    const { requestKey, ...payload } = input;
    const previous = prior.get(actorId, requestKey);
    if (previous) return previous.request_payload === JSON.stringify(payload)
      ? { order: present(JSON.parse(previous.details)), replay: true } : { code: 'conflict' };
    if (payload.payment === 'online' && !onlineEnabled) return { code: 'validation' };

    const quote = calculateQuote(catalog, payload, reserved);
    if (quote.unavailable) return { code: 'stock', unavailable: quote.unavailable };
    const delivery = quote.delivery.find(method => method.id === payload.deliveryId);
    if (!delivery || (delivery.type === 'courier' && (!payload.address || payload.address.trim().length < 8)) ||
        payload.phone.replace(/\D/g, '').length < 10) return { code: 'validation' };
    if (payload.expectedTotalMinor !== delivery.totalMinor) return { code: 'price_changed' };

    const id = randomUUID();
    const placedAt = new Date().toISOString();
    const order = {
      id, displayNumber: id.slice(0, 8).toUpperCase(), placedAt,
      status: payload.payment === 'online' ? 'awaiting_payment' : 'processing', currency: quote.currency,
      items: quote.lines.map(line => ({
        productId: `${line.source}:${line.id}`, titleSnapshot: line.title, quantity: line.quantity, lineKey: line.lineKey,
        imageSnapshot: line.image, unitPriceMinor: line.unitMinor, lineTotalMinor: line.totalMinor,
      })),
      totals: { subtotalMinor: quote.subtotalMinor, deliveryMinor: delivery.priceMinor, totalMinor: delivery.totalMinor },
      deliverySnapshot: {
        recipientLabel: payload.recipient.trim(), phone: payload.phone, methodLabel: delivery.label, type: delivery.type,
        addressLines: delivery.type === 'pickup' ? [delivery.address] : [payload.city ?? payload.postalCode, payload.address.trim()],
        daysMin: delivery.daysMin, daysMax: delivery.daysMax,
      },
      paymentSnapshot: { methodLabel: payments[payload.payment], status: payload.payment === 'online' ? 'sandbox_pending' : 'due_on_delivery' },
    };
    if (simulateFulfillment && payload.payment !== 'online') order.reviewFulfillment = fulfillmentTimes(Date.parse(placedAt));
    insert.run(id, actorId, requestKey, JSON.stringify(payload), placedAt, JSON.stringify(order));
    for (const line of quote.quantities) reserve.run(id, line.source, line.id, line.quantity);
    return { order };
  });
  const pay = db.transaction((actorId, id, outcome) => {
    const row = find.get(actorId, id);
    if (!row) return { code: 'not_found' };
    const order = present(JSON.parse(row.details));
    if (order.paymentSnapshot.status === 'sandbox_paid' && outcome === 'success') return { order };
    if (order.status !== 'awaiting_payment') return { code: 'conflict' };
    if (outcome === 'success') {
      const now = Date.now();
      order.status = 'processing';
      order.paymentSnapshot.status = 'sandbox_paid';
      order.paymentSnapshot.paidAt = new Date(now).toISOString();
      order.paymentSnapshot.reference = randomUUID();
      if (simulateFulfillment) order.reviewFulfillment = fulfillmentTimes(now);
    } else if (outcome === 'cancel') {
      order.status = 'cancelled';
      order.paymentSnapshot.status = 'payment_cancelled';
    } else {
      order.paymentSnapshot.status = 'sandbox_declined';
    }
    delete order.paymentSnapshot.expiresAt;
    update.run(JSON.stringify(order), actorId, id);
    return { order };
  });
  const fulfill = db.transaction((id, action) => {
    const row = findForOperator.get(id);
    if (!row) return { code: 'not_found' };
    const order = JSON.parse(row.details);
    const pickup = order.deliverySnapshot.type === 'pickup' ||
      (!order.deliverySnapshot.type && order.deliverySnapshot.addressLines.length === 1);
    const ready = pickup ? 'ready_for_pickup' : 'shipped';
    const next = action === 'ready' ? ready : 'delivered';
    if (order.status === next) return { order };
    if (order.status !== (action === 'ready' ? 'processing' : ready)) return { code: 'conflict' };
    order.status = next;
    update.run(JSON.stringify(order), row.actor_id, id);
    return { order };
  });
  return {
    contact(actorId) {
      const row = latest.get(actorId);
      if (!row) return null;
      const { recipientLabel, phone } = JSON.parse(row.details).deliverySnapshot;
      return { name: recipientLabel, phone };
    },
    reserved,
    place: (actorId, input) => place.immediate(actorId, input),
    pay: (actorId, id, outcome) => pay.immediate(actorId, id, outcome),
    fulfill: (id, action) => fulfill.immediate(id, action),
    listForOperator: () => listForOperator.all().map(row => present(JSON.parse(row.details))),
    list: actorId => list.all(actorId).map(row => present(JSON.parse(row.details))),
    find: (actorId, id) => {
      const row = find.get(actorId, id);
      return row ? present(JSON.parse(row.details)) : null;
    },
  };
}
