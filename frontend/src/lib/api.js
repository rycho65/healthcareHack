// Calls to the Express API. In development Vite forwards /api to port 3000.
export async function api(path, { body, signal } = {}) {
  const response = await fetch('/api' + path, {
    signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'Could not reach the server. Is npm start running?');
  return data;
}
