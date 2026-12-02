import { apiPath } from '../../../shared/lib/apiPath';
async function request(method, credentials, path = '/api/v1/session') {
  const response = await fetch(apiPath(path), {
    method, credentials: 'same-origin', cache: 'no-store',
    ...(credentials ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) } : {}),
  });
  if (response.status === 401 && method === 'POST') return { status: 'invalid_credentials' };
  if (response.status === 409 && method === 'POST') return { status: 'conflict' };
  if (response.status === 429 && method === 'POST') return { status: 'rate_limit' };
  if (!response.ok) throw new Error('session unavailable');
  if (response.status === 204) return null;
  const dto = await response.json();
  const canDemoSignIn = dto.capabilities?.demoSignIn === true;
  const canCustomerSignIn = dto.capabilities?.customerSignIn === true;
  const canManageOrders = dto.capabilities?.manageOrders === true;
  return dto.status === 'authenticated'
    ? { status: 'authenticated', user: { id: dto.user.id, name: dto.user.name }, mode: dto.mode, error: null, canDemoSignIn, canCustomerSignIn, canManageOrders }
    : { status: 'anonymous', user: null, mode: null, error: null, canDemoSignIn, canCustomerSignIn };
}

export const httpSessionAdapter = {
  restore: () => request('GET'),
  start: credentials => request('POST', credentials),
  register: credentials => request('POST', credentials, '/api/v1/customers'),
  end: () => request('DELETE'),
};
