# Admin panel: security notes (for Elena's review)

Status: v0.13.0. **The Admin API (`backend/`) now does on the server what is marked 🔶 or ⛔ below for sign-in rules, permissions, ownership,
confidential sources, corrections, sanitising, sessions, anti-CSRF, rate limits, headers, audit log and versions.** It also ends unused sessions after 40
minutes. Confidential sources and staff addresses are encrypted
in its database, and reading a source is written to the audit log. Still open there: connecting Microsoft, file storage (EXIF, virus scan) and the server itself.
See the [threat model of the Admin API](../../backend/docs/THREAT-MODEL.md) and
[ADR 0004 of the back end](../../backend/docs/adr/0004-identity-and-sessions.md).

First written for v0.6.0, front end with a mock back end. **Nothing in the browser is a security boundary.** Anyone can change
browser code and storage, so every check below must be repeated by the C# / .NET Admin.Api. This document lists what
the front end does now, what the server must do, and what is still open.

Legend: ✅ built in the front end · 🔶 simulated by the mock (must move to the server) · ⛔ server-side, not built yet.

## 1. Threat model in one table

| Asset | Main risks | Where it is handled |
|---|---|---|
| Unpublished stories (all languages) | Leak to the public site, to other reporters, to third-party services | §3, §6, §7 |
| Confidential sources and journalist identities | Shown to the wrong role, stored on shared computers, published by mistake | §4 |
| The published site | XSS through story text, a forged "breaking" item, silent edits | §5, §8 |
| Accounts and roles | Privilege escalation, lock-out of all administrators, session theft | §2 |
| Audit trail and versions | Tampering, deletion | §8 |

## 2. Sign-in, sessions and roles

| Control | State |
|---|---|
| Mock sign-in only: the password is not checked, nothing is sent anywhere; random opaque token in `sessionStorage` (closes with the tab) | 🔶 |
| Real sign-in via an identity provider (Microsoft, chosen 2026-12-23); "Sign in with Microsoft" shown disabled; two-factor authentication required for editors, chief and administrators (display-only note) | ⛔ `externalSignIn`, `twoFactorAuth`, `realAuth` |
| **Invite-only**: only emails the administrator registered can sign in (stored lowercase, unique); unknown and deactivated emails get the same 401; no self-registration endpoint | 🔶 mock · ⛔ server + IdP must also refuse unknown accounts |
| Token handling for the real API: prefer an **HttpOnly, Secure, SameSite=Strict cookie** + anti-CSRF header (`X-CSRF-Token`, sent by `http-adapter.js` on every non-GET); if bearer tokens are used, keep them **in memory only**, never in `localStorage` | ✅ client side ready · ⛔ server |
| Session lifetime and revocation (logout, deactivated account, role change ends sessions) | 🔶 mock (480 min; a deactivated user's open session gets 401 on the next call) · ⛔ |
| **Idle sign-out after 30 minutes** without input (shared newsroom computers); open editors save first | ✅ (`APP_CONFIG.idleMinutes`) · ⛔ server idle timeout must also exist |
| Login rate limiting / lock-out, password reset | ⛔ `passwordReset` |
| **Fixed permission list** (`config/permissions.js` = contract `PermissionCode` enum, unit test); roles are data; effective permissions = active role + active direct grants, recomputed on every call (expiry needs no job); screens use `can(code)` only as convenience; direct links answer "no access" | ✅ UX · 🔶 mock enforces every call (`domain/access.js`) · ⛔ `serverPermissions` |
| **Dangerous permissions** (`user.manage`, `role.manage`, `article.delete.hard`) only in the Administrator role, never in another role, never granted directly; dropped from effective permissions outside that role even if stored data contains them | ✅ + 🔶 · ⛔ |
| Direct grants and removals need a reason; records are never deleted (who, when, why, expiry, removal); role permission edits and role changes need a reason and are audited with the number of people affected | ✅ + 🔶 · ⛔ |
| Reporters can read only their own stories: **404, not 403**, so other stories' existence is not revealed | 🔶 |
| Account guards: no self-role-change, no self-deactivation, the last **active** administrator keeps the role and stays active (invited administrators do not count); the Administrator role cannot be deactivated, nor a role people still have | ✅ + 🔶 (`domain/accounts.js`, `domain/access.js`) · ⛔ |
| Hard delete only for administrators, only through the API with a reason, refused for published stories and people with stories; **no button anywhere** | 🔶 · ⛔ |
| Feature-flag overrides from `localStorage` work **only in mock mode**; against the real API flags come from `GET /feature-flags` and the server refuses disabled features (501) | ✅ · ⛔ |

## 3. Unpublished content

| Control | State |
|---|---|
| Panel and public site are separate apps; the public site never reads panel data | ✅ |
| Publishing.Api must expose **only published, approved languages** (`publishedLanguages`) | ⛔ |
| `admin/dist` must not be deployed on the public host; serve it behind sign-in on its own origin (`admin.paranews.com`), `Cache-Control: no-store` for API responses (the client already sends `cache: 'no-store'`) | ⛔ deployment |
| Preview renders **saved** text inside the panel's origin, never via a public URL; links in the preview do nothing | ✅ |
| No machine translation: the Translate button is disabled; pasted tool translations are marked and need a native reviewer | ✅ `aiTranslation` |
| **No request to any other host**: no CDN, fonts, analytics, maps or translation services. A browser test fails if the panel calls any other host during the full newsroom journey | ✅ (test `e2e.test.mjs`) |

## 4. Confidential sources and journalist identities

| Control | State |
|---|---|
| Confidential sources (name + note) are a separate list, never published, never in the preview, never in Publishing.Api | ✅ · ⛔ Publishing.Api |
| **Visible only to editors, the chief editor and the story's author** (`source.confidential.view` + author). The mock removes them from every response for anyone else (**administrators included**: they run accounts, not stories), also from version snapshots; writes by such users cannot add, change or delete them | ✅ + 🔶 · ⛔ |
| **Closed until somebody presses "Show confidential sources"**; the answer of the story holds only its id. Every reading writes `source.view` to the audit log | ✅ + 🔶 · built in the Admin API |
| **Never written to browser storage**: crash-recovery copies leave confidential sources out (in mock mode the whole mock database is in `localStorage`, which is acceptable only for sample data) | ✅ |
| Crash-recovery copies are **per user** (`pn.admin.recovery.<userId>.…`): another account on the same computer never sees, restores or overwrites them; **signing out deletes them** after the last save (if that save fails, a manual sign-out stops and says why; the idle sign-out keeps the copy, losing text is worse) | ✅ |
| "Hide author name" for sensitive coverage: the preview omits the author; the panel still shows it to staff | ✅ · ⛔ Publishing.Api must omit it too |
| Audit log and version history are staff-only (`audit.view`, `version.view`) | 🔶 · ⛔ |
| Encrypt confidential sources at rest; keep them out of logs and readable backups | built in the Admin API (ADR 0007, 0008 there) |

## 5. XSS and rich text

| Control | State |
|---|---|
| One allow-list (`shared/sanitize-policy.json`) applied **on save and on render** with DOMPurify (`editor/sanitize.js`); links only `http(s)` / `mailto` with `rel="noopener noreferrer nofollow"`; images only from the media library (no remote, no `data:`) | ✅ · ⛔ server must apply the same list again on save **and** on publish |
| Paste from Word / Google Docs / web cleaned (`editor/paste.js`) before it reaches the document | ✅ |
| Panel templates escape by default (`html\`\`` in `ui/dom.js`); raw HTML only via `raw()` for trusted strings | ✅ |
| **Strict CSP** (`index.html`): `default-src 'self'`, no inline script or style, no `eval` (a browser test hit it: the CSP blocks string evaluation), `object-src 'none'`, `base-uri 'none'`. Preview page has its own CSP: `connect-src 'none'`, `form-action 'none'`, inline style *attributes* only for the public templates | ✅ meta tags · ⛔ send the same as HTTP headers, add `frame-ancestors 'self'` (cannot be set by meta), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, HSTS |
| Preview frame talks to the panel only via `postMessage` with origin **and** source checks | ✅ |
| Sub-resource integrity: all scripts are same-origin, versioned in the repo (`src/vendor/editor-vendor.js`), no CDN | ✅ |

## 6. Uploads

| Control | State |
|---|---|
| Browser checks: type **by file content** (magic bytes: JPEG / PNG / WebP; SVG and others refused), size ≤ 10 MB, width ≥ 800 px, Persian alt + caption + credit required | ✅ (`domain/media-rules.js`) |
| Saving stops at "Not connected yet": nothing is uploaded or faked | ✅ `fileStorage` |
| Server: re-check content type, re-encode, **strip EXIF/GPS** (location metadata can expose a reporter or source), virus scan, size limits, random storage names, serve from a cookie-less origin | ⛔ |

## 7. Privacy

- No analytics, tracking, fingerprinting or third-party scripts; no cookies are set by the panel in mock mode.
- Unpublished text never leaves the system (see §3); the future translation provider must be decided first (open question 2).
- Besides unsaved-text recovery copies (§4), `localStorage` holds only the UI language, dismissed hints and, in mock
  mode, developer flag overrides and the sample database.

## 8. Integrity: workflow, audit, versions

| Control | State |
|---|---|
| Every status change goes through `domain/workflow.js` (`checkTransition`), in the UI **and** the mock; four-eyes on approvals; corrections need a public note; breaking needs the chief's confirmation | ✅ + 🔶 · ⛔ |
| Optimistic concurrency (`If-Match` revision, 412) instead of silent overwrite | 🔶 · ⛔ |
| Audit log for every action (who, role, when, what, reason); versions are never rewritten or deleted (restore copies into a new version) | 🔶 · ⛔ append-only storage, no update/delete API |
| Mock-only limits: full browser storage answers **507 `storage_full`** and the change is not kept (no silent loss) | ✅ |

## 9. Not verified here (needs the real back end or a pen test)

Server authorisation for every operation, IDOR checks on every id, CSRF, session fixation, rate limits, upload
pipeline, HTTP security headers, backup access, log hygiene, dependency scanning in CI. Recommended: run OWASP ZAP and a
manual review against the .NET API once it exists; repeat the browser checks in `test/browser/` against it with
`apiMode: 'http'`.

## 10. Dependencies

See [LICENSES.md](../LICENSES.md). Shipped: TipTap 3.35.2 (MIT), DOMPurify 3.5.1. Build/test only: esbuild, Playwright,
axe-core. No secrets in the repository (checked with a pattern scan in phase 6); configuration values in
`app-config.js` are not secret.
