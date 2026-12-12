// Which data adapter the screens use. 'mock' = localStorage (this stage); 'http' = future .NET Admin.Api.
// Switching adapters must not require any screen change (both implement contracts/openapi.yaml).
export const APP_CONFIG = Object.freeze({
  apiMode: 'mock',
  apiBaseUrl: 'http://localhost:5080/api/v1', // used only when apiMode = 'http'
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
