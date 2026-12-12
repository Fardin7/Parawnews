// Which data adapter the screens use. 'mock' = localStorage (this stage); 'http' = future .NET Admin.Api.
// Switching adapters must not require any screen change (both implement contracts/openapi.yaml).
export const APP_CONFIG = Object.freeze({
  apiMode: 'mock',
  apiBaseUrl: 'http://localhost:5080/api/v1', // used only when apiMode = 'http'
  mockLatencyMs: 120,                          // simulates network so loading states are visible
  sessionMinutes: 480,
  autosaveSeconds: 5,
  defaultUiLang: 'fa',
  uiLangs: ['fa', 'en'],
  contentLangs: ['fa', 'en', 'de'],
  sourceLang: 'fa',
  pageSize: 20,
});
