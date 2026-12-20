// HTTP adapter for the future .NET Admin.Api. NOT USED in this stage (APP_CONFIG.apiMode = 'mock').
// It shows the swap point: same method names (OpenAPI operationIds), same return shapes, same ApiError.
// Token handling: prefer an HttpOnly, SameSite=Strict cookie set by the server (credentials:'include');
// if the identity provider issues bearer tokens, keep them in memory only, never in localStorage.
// With a cookie session, every state-changing call also sends the anti-CSRF token (X-CSRF-Token, e.g. ASP.NET Core
// antiforgery) from getCsrfToken(). Requests time out after timeoutMs and surface as a 'network' problem.
import { ApiError, notConnected } from './errors.js';

export function createHttpAdapter({ baseUrl, getToken = () => null, getCsrfToken = () => null, timeoutMs = 15000 }) {
  async function call(method, path, { query, body, revision } = {}) {
    const url = new URL(baseUrl.replace(/\/$/, '') + path);
    for (const [k, v] of Object.entries(query || {})) if (v != null && v !== '') url.searchParams.set(k, Array.isArray(v) ? v.join(',') : v);
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (revision != null) headers['If-Match'] = `"${revision}"`;
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const csrf = method === 'GET' ? null : getCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(url, { method, headers, credentials: 'include', cache: 'no-store', redirect: 'error', signal: ctl.signal, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw new ApiError(0, 'network', 'The server could not be reached.');
    } finally { clearTimeout(timer); }
    if (res.status === 204) return undefined;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new ApiError(res.status, data.code || 'http_error', data.detail || res.statusText), { problem: { ...data, status: res.status } });
    return data;
  }
  return {
    kind: 'http',
    login: (b) => call('POST', '/auth/session', { body: b }),
    logout: () => call('DELETE', '/auth/session'),
    getMe: () => call('GET', '/auth/me'),
    getMyPermissions: () => call('GET', '/me/permissions'),
    requestPasswordReset: (b) => call('POST', '/auth/password-reset', { body: b }),
    listPermissions: () => call('GET', '/permissions'),
    listRoles: () => call('GET', '/roles'),
    createRole: (b) => call('POST', '/roles', { body: b }),
    updateRole: (id, patch, o = {}) => call('PATCH', `/roles/${encodeURIComponent(id)}`, { body: patch, revision: o.revision }),
    listUsers: (q) => call('GET', '/users', { query: q }),
    getUser: (id) => call('GET', `/users/${encodeURIComponent(id)}`),
    inviteUser: (b) => call('POST', '/users', { body: b }),
    listUserGrants: (id) => call('GET', `/users/${encodeURIComponent(id)}/permission-grants`),
    addPermissionGrant: (id, b) => call('POST', `/users/${encodeURIComponent(id)}/permission-grants`, { body: b }),
    removePermissionGrant: (id, grantId, b) => call('POST', `/users/${encodeURIComponent(id)}/permission-grants/${encodeURIComponent(grantId)}/removal`, { body: b }),
    listPermissionGrants: (q) => call('GET', '/permission-grants', { query: q }),
    updateUser: (id, patch, o = {}) => call('PATCH', `/users/${encodeURIComponent(id)}`, { body: patch, revision: o.revision }),
    hardDeleteUser: (id, { reason } = {}) => call('DELETE', `/users/${encodeURIComponent(id)}`, { query: { reason } }),
    hardDeleteArticle: (id, { reason } = {}) => call('DELETE', `/articles/${encodeURIComponent(id)}`, { query: { reason } }),
    listSections: () => call('GET', '/sections'),
    updateSection: (id, patch, o = {}) => call('PATCH', `/sections/${encodeURIComponent(id)}`, { body: patch, revision: o.revision }),
    createSection: (b) => call('POST', '/sections', { body: b }),
    reorderSections: (b) => call('PUT', '/section-order', { body: b }),
    listContentTypes: () => call('GET', '/content-types'),
    createContentType: (b) => call('POST', '/content-types', { body: b }),
    updateContentType: (id, patch, o = {}) => call('PATCH', `/content-types/${encodeURIComponent(id)}`, { body: patch, revision: o.revision }),
    reorderContentTypes: (b) => call('PUT', '/content-type-order', { body: b }),
    listPlaces: () => call('GET', '/places'),
    createPlace: (b) => call('POST', '/places', { body: b }),
    updatePlace: (id, patch, o = {}) => call('PATCH', `/places/${encodeURIComponent(id)}`, { body: patch, revision: o.revision }),
    reorderPlaces: (b) => call('PUT', '/place-order', { body: b }),
    listArticles: (q) => call('GET', '/articles', { query: q }),
    getArticle: (id) => call('GET', `/articles/${encodeURIComponent(id)}`),
    createArticle: (b) => call('POST', '/articles', { body: b }),
    updateArticle: (id, patch, o = {}) => call('PATCH', `/articles/${encodeURIComponent(id)}`, { body: patch, revision: o.revision }),
    transitionArticle: (id, req, o = {}) => call('POST', `/articles/${encodeURIComponent(id)}/transitions`, { body: req, revision: o.revision }),
    saveTranslation: (id, lang, input, o = {}) => call('PUT', `/articles/${encodeURIComponent(id)}/translations/${lang}`, { body: input, revision: o.revision, query: o.autosave ? { autosave: 'true' } : undefined }),
    listVersions: (id) => call('GET', `/articles/${encodeURIComponent(id)}/versions`),
    getVersion: (id, v) => call('GET', `/articles/${encodeURIComponent(id)}/versions/${encodeURIComponent(v)}`),
    restoreVersion: (id, v, body = {}, o = {}) => call('POST', `/articles/${encodeURIComponent(id)}/versions/${encodeURIComponent(v)}/restore`, { body, revision: o.revision }),
    transitionTranslation: (id, lang, body = {}, o = {}) => call('POST', `/articles/${encodeURIComponent(id)}/translations/${encodeURIComponent(lang)}/transitions`, { body, revision: o.revision }),
    confirmBreaking: (id, o = {}) => call('POST', `/articles/${encodeURIComponent(id)}/breaking/confirm`, { revision: o.revision }),
    withdrawBreaking: (id, body = {}, o = {}) => call('POST', `/articles/${encodeURIComponent(id)}/breaking/withdraw`, { body, revision: o.revision }),
    listMedia: (q) => call('GET', '/media', { query: q }),
    getMedia: (id) => call('GET', `/media/${encodeURIComponent(id)}`),
    updateMedia: (id, patch, o = {}) => call('PATCH', `/media/${encodeURIComponent(id)}`, { body: patch, revision: o.revision }),
    // uploadMedia needs multipart/form-data and file storage (flag fileStorage): added when storage exists.
    uploadMedia: async () => { throw notConnected('fileStorage'); },
    listAuditLog: (q) => call('GET', '/audit-log', { query: q }),
    listFeatureFlags: () => call('GET', '/feature-flags'),
    // Remaining operations are added together with their screens in later phases.
    requestMachineTranslation: async () => { throw notConnected('aiTranslation'); },
    hasSession: () => true,
  };
}
