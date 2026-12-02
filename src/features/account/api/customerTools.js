import { apiPath } from '../../../shared/lib/apiPath';
export async function customerTool(path, method = 'GET', fields, signal) {
  const response = await fetch(apiPath('/api/v1/customer/' + path), {
    method, cache: 'no-store', signal,
    ...(fields && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) }),
  });
  if (!response.ok) throw new Error('Account action failed');
  if (response.status !== 204) return response.json();
}
