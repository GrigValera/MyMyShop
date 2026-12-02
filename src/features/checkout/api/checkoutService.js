import { apiPath } from '../../../shared/lib/apiPath';
import { demoCheckoutAdapter } from './demoCheckoutAdapter';

const itemIds = items => items.map(({ id, source, quantity, hasDiscount }) => ({
  id, source: source || 'demo', quantity, ...(hasDiscount && { pricing: 'sale' }),
}));

export const checkoutService = {
  preview(items) {
    return demoCheckoutAdapter.preview(items);
  },
  async quote(items, city, signal) {
    const response = await fetch(apiPath('/api/v1/checkout/quote'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: itemIds(items),
        ...(city ? { city } : {}),
      }),
      signal,
    });
    if (response.status === 409) return { status: 'stock', ...await response.json() };
    if (!response.ok) return { status: 'unavailable' };
    return { status: 'ready', ...await response.json() };
  },
  async place(items, options) {
    const response = await fetch(apiPath('/api/v1/orders'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: itemIds(items), ...options }),
    });
    const payload = await response.json();
    return response.ok ? { order: payload } : { error: payload.code };
  },
};
