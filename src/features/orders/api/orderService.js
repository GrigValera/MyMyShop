import { demoOrderAdapter } from './demoOrderAdapter';

const adapter = demoOrderAdapter;
async function customerRequest(path) {
  const response = await fetch('/api/v1/orders' + path, { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Orders unavailable');
  return response.json();
}

export const orderService = {
  async listOrders(customer) {
    try { return { status: 'success', data: customer ? (await customerRequest('')).orders : await adapter.listOrders() }; }
    catch { return { status: 'error', error: 'unavailable' }; }
  },
  async getOrder(id, customer) {
    try {
      const data = customer ? await customerRequest('/' + encodeURIComponent(id)) : await adapter.getOrder(id);
      return data ? { status: 'success', data } : { status: 'not-found' };
    } catch { return { status: 'error', error: 'unavailable' }; }
  },
};
