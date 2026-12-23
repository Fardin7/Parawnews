// The address of the Admin API (backend/). Empty = the built-in mock with sample data in this browser.
// "npm run build:api" fills it in; no screen changes with it (both follow contracts/openapi.yaml).
const API_BASE_URL = '';

export const APP_CONFIG = Object.freeze({
  apiBaseUrl: API_BASE_URL,
  apiMode: API_BASE_URL ? 'http' : 'mock',
  // On this computer the API can run with sample accounts and without an identity provider (never in production).
  devSignIn: /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(API_BASE_URL),
  mockLatencyMs: 120,                          // simulates network so loading states are visible
  sessionMinutes: 480,                         // mock session lifetime (the real one is set by the server)
  idleMinutes: 30,                             // front-end idle sign-out on shared computers (open editors save first)
  autosaveSeconds: 5,
  defaultUiLang: 'fa',
  uiLangs: ['fa', 'en'],
  contentLangs: ['fa', 'en', 'de'],
  sourceLang: 'fa',
  pageSize: 20,
  // Media upload checks in the browser (the server re-checks by magic bytes, strips EXIF/GPS, re-encodes).
  media: Object.freeze({ maxBytes: 10 * 1024 * 1024, types: Object.freeze(['image/jpeg', 'image/png', 'image/webp']), minWidth: 800 }),
});
