// The real Admin API (backend/). Same methods, answers and errors as the mock, so no screen knows the difference.
// The operations are generated from contracts/openapi.yaml; this file only sends the requests.
// The session is an HttpOnly cookie that scripts cannot read. Every change also carries the anti-CSRF token, which
// the server returns with the signed-in person; it is kept in memory only.
import { ApiError } from './errors.js';
import { createClient } from './client.generated.js';

export function createHttpAdapter({ baseUrl, fetch = globalThis.fetch.bind(globalThis), timeoutMs = 15000 }) {
  let csrfToken = null;

  async function call(method, path, { revision, ...query } = {}, body, kind = 'json') {
    const url = new URL(baseUrl.replace(/\/$/, '') + path);
    for (const [k, v] of Object.entries(query)) if (v != null && v !== '') url.searchParams.set(k, Array.isArray(v) ? v.join(',') : v);
    const headers = { Accept: 'application/json' };
    if (body !== undefined && kind === 'json') headers['Content-Type'] = 'application/json'; // the browser writes the one of a form
    if (revision != null) headers['If-Match'] = `"${revision}"`;
    if (method !== 'GET' && csrfToken) headers['X-CSRF-Token'] = csrfToken;
    let res, data;
    try {
      res = await fetch(url, {
        method, headers, credentials: 'include', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        body: body === undefined ? undefined : kind === 'form' ? toForm(body) : JSON.stringify(body),
      });
      data = await res.text();
    } catch {
      throw new ApiError(0, 'network', 'The server could not be reached.');
    }
    try { data = data ? JSON.parse(data) : undefined; } catch { data = undefined; }
    if (!res.ok) throw new ApiError(res.status, data?.code || 'http_error', data?.detail || res.statusText, data?.errors ? { errors: firstOfEach(data.errors) } : {});
    return data;
  }

  const client = createClient(call);
  const remember = (answer) => { csrfToken = answer.csrfToken; return answer; };
  return {
    ...client,
    kind: 'http',
    login: async (body) => remember(await client.login(body)),
    getMe: async () => remember(await client.getMe()),
    logout: async () => { await client.logout(); csrfToken = null; },
    /** Only the server can read the cookie, so it has to be asked (getMe). */
    hasSession: () => true,
    /** Opened as a page, not called: the browser goes to the identity provider and comes back. */
    signInUrl: `${baseUrl.replace(/\/$/, '')}/auth/sign-in`,
  };
}

/** ASP.NET Core sends a list of messages for each field; the screens show one. */
const firstOfEach = (errors) => Object.fromEntries(Object.entries(errors).map(([field, messages]) => [field, [].concat(messages)[0]]));

function toForm(body) {
  const form = new FormData();
  for (const [name, value] of Object.entries(body)) if (value != null) form.append(name, value instanceof Blob || typeof value !== 'object' ? value : JSON.stringify(value));
  return form;
}
