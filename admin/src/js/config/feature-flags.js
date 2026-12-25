// CENTRAL feature-flag configuration (rule from Hedi).
// Every unfinished integration is listed here with enabled:false. The UI never hides it: it renders a
// disabled control with the shared grey style, the label "Not connected yet" and a tooltip
// (see ui/components.js -> notConnected()). Enabling a feature later = flip `enabled` here (or serve the
// flag from GET /feature-flags), not redesign a screen.
//
// Local override for development only: localStorage 'pn.admin.flags' = '{"aiTranslation":true}'.
// Pure module apart from the optional override reader (unit-tested in admin/test/feature-flags.test.mjs).

export const FEATURE_FLAGS = Object.freeze({
  aiTranslation:       { enabled: false, plannedFor: 'Provider decision open (cost, privacy) — Hedi, Elena' },
  realAuth:            { enabled: false, plannedFor: 'C# back end + identity provider (architecture sync)' },
  passwordReset:       { enabled: false, plannedFor: 'C# back end + email' },
  serverPermissions:   { enabled: false, plannedFor: 'C# Admin.Api' },
  externalSignIn:      { enabled: false, plannedFor: 'Microsoft chosen (2026-12-23); the connection to Microsoft is not set up yet' },
  twoFactorAuth:       { enabled: false, plannedFor: 'Identity provider; required for editors, chief editor, administrators' },
  fileStorage:         { enabled: false, plannedFor: 'C# back end + storage' },
  scheduledPublishing: { enabled: false, plannedFor: 'C# back end job runner' },
  emailNotifications:  { enabled: false, plannedFor: 'C# back end + email provider' },
});

export const FLAG_KEYS = Object.freeze(Object.keys(FEATURE_FLAGS));

let overrides = {};
let serverFlags = {};

/** Apply flags served by the API (GET /feature-flags). Unknown keys are ignored. */
export function applyServerFlags(list = []) {
  serverFlags = Object.fromEntries(list.filter((f) => FLAG_KEYS.includes(f.key)).map((f) => [f.key, Boolean(f.enabled)]));
}

/** Dev-only overrides (never shipped as enabled by default). */
export function loadOverrides(storage) {
  try {
    const raw = storage?.getItem('pn.admin.flags');
    const parsed = raw ? JSON.parse(raw) : {};
    overrides = Object.fromEntries(Object.entries(parsed).filter(([k, v]) => FLAG_KEYS.includes(k) && typeof v === 'boolean'));
  } catch { overrides = {}; }
}

export function resetFlagState() { overrides = {}; serverFlags = {}; }

/** Precedence: dev override > server value > config default. Unknown key = off (fail closed). */
export function isEnabled(key) {
  if (!FLAG_KEYS.includes(key)) return false;
  if (key in overrides) return overrides[key];
  if (key in serverFlags) return serverFlags[key];
  return FEATURE_FLAGS[key].enabled;
}

export const flagList = () => FLAG_KEYS.map((key) => ({ key, enabled: isEnabled(key), plannedFor: FEATURE_FLAGS[key].plannedFor }));
