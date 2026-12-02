import { demoCheckoutAdapter } from './demoCheckoutAdapter';

export const checkoutService = {
  preview(items) {
    return demoCheckoutAdapter.preview(items);
  },
  async quote(items, postalCode, signal) {
    const response = await fetch('/api/v1/checkout/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: items.map(({ id, source, quantity }) => ({ id, source: source || 'demo', quantity })),
        ...(postalCode ? { postalCode } : {}),
      }),
      signal,
    });
    if (response.status === 409) return { status: 'stock', ...await response.json() };
    if (!response.ok) return { status: 'unavailable' };
    return { status: 'ready', ...await response.json() };
  },
};
