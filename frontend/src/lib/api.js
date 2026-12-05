// The one way the front end talks to the backend (api.mjs in the project
// folder). Every request carries the signed-in doctor's id, which the backend
// uses to decide what this tab may see.
//
//   apiGet('/me')                       -> GET  /api/me
//   apiPost('/referrals', { ... })      -> POST /api/referrals with a JSON body
//   api('/options', { signal })         -> GET, or POST when `body` is given
//
// All return the parsed JSON, or throw an ApiError with the server's message.
// Pass an AbortController's `signal` to cancel a request that is no longer
// needed (for example when the search changes before the answer arrives).

// The signed-in doctor is kept in sessionStorage, which belongs to one browser
// tab: two tabs of the same browser can be signed in as different doctors,
// which is how the demo shows Doctor A and Doctor B side by side.
const DOCTOR_KEY = 'relay-doctor-id';

export function signedInDoctorId() {
  try {
    return sessionStorage.getItem(DOCTOR_KEY);
  } catch {
    return null; // storage can be unavailable (private mode)
  }
}

export function setSignedInDoctorId(id) {
  try {
    if (id) sessionStorage.setItem(DOCTOR_KEY, id);
    else sessionStorage.removeItem(DOCTOR_KEY);
  } catch {
    // ignore: the tab just forgets on reload
  }
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request(method, path, body, signal) {
  const headers = {};
  const doctorId = signedInDoctorId();
  if (doctorId) headers['X-Doctor-Id'] = doctorId;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch('/api' + path, { method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Cannot reach the server. Is it running (npm start in the project folder)?', 0);
  }

  // The backend always answers in JSON; anything else means it is not running
  // behind the /api proxy.
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(data?.error || 'Cannot reach the server. Is it running (npm start in the project folder)?', response.status);
  }
  return data;
}

export const apiGet = (path, { signal } = {}) => request('GET', path, undefined, signal);
export const apiPost = (path, body = {}, { signal } = {}) => request('POST', path, body, signal);
export const api = (path, { body, signal } = {}) => (body ? apiPost(path, body, { signal }) : apiGet(path, { signal }));
