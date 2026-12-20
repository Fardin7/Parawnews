# ADR 0001: Admin panel structure, API contract, feature flags, security baseline

- Status: accepted (Fardin, 2026-12-12). TipTap licence confirmation pending (Priya).
- Scope: admin panel front end, phase 1.

## 1. Separate `admin/` folder next to `parawnews/`

**Decision.** One repository, sibling folders: `parawnews/` (public site), `admin/` (panel), `shared/` (tokens, fonts,
sanitiser allow-list), `contracts/` (OpenAPI), later `backend/` (Admin.Api + Publishing.Api, one .NET solution).

**Why.** Security boundary (drafts, journalist identities and confidential sources never enter the public `dist/`;
the panel can be hosted behind an identity provider or VPN on its own). The public site stays zero-dependency, which
matters for speed and reachability in Iran; the panel's dependencies (TipTap, bundler) stay inside `admin/`. It mirrors
the planned back-end split: Admin.Api (writes, workflow, auth, audit) and Publishing.Api (read-only, cacheable,
published content only).

**Trade-offs.** Two builds. Tokens could drift, so they are moved (not copied) to `shared/`; the public build reads
them from there and its output was verified byte-identical. The editor preview will import the public templates
directly so it renders exactly like the site.

## 2. Contract-first REST API (`contracts/openapi.yaml`)

**Decision.** OpenAPI 3.1 for User, Role, Article, ArticleVersion, ArticleTranslation, Section, MediaAsset, Source,
AuditLogEntry, FeatureFlag (+ Session, Problem, paged envelopes, public read models). Screens call `src/js/api/` only.
Method names are the `operationId`s; a test asserts the mock implements every Admin.Api operation.

Conventions chosen to fit ASP.NET Core: RFC 9457 problem details, `If-Match` + integer `revision` for optimistic
concurrency (412), `page`/`pageSize` (max 100), ISO 8601 UTC times, `x-permission` per operation naming the same
permission strings as `permissions.js`, `x-feature-flag` on operations that are not connected yet (501).
Workflow transitions are a single `POST /articles/{id}/transitions` (action enum) so the server owns the state machine.

**Not decided here:** the .NET design, database, hosting, identity provider.

## 3. Mock adapter on localStorage

It simulates the server (session, permission checks, scoping, validation, revisions, audit log) so screens are built
against realistic responses and errors. It is not a security control. Seed data is generated from the public site's
sample content so both apps show the same stories.

## 4. Central feature flags

One frozen config (`feature-flags.js`); unknown flags are off (fail closed); precedence dev override > server value >
default. One UI component renders every unfinished feature identically: disabled (`aria-disabled`, still focusable),
grey, "Not connected yet", tooltip. Hidden or broken-looking unfinished features are not allowed. Enabling = flipping a
flag. The mock answers 501 `not_connected` for flagged operations.

## 5. Permissions

Role matrix + ownership rules in one pure module; the UI uses it to hide screens and actions (each role sees only its
own). Translation approval also requires native-reviewer status for that language (`user.reviewLanguages`).
Hard delete exists only for administrators and only as separate API operations, never on normal screens.
**Real enforcement: server-side, not built yet** (`serverPermissions` flag, shown in the prototype bar).

## 6. Security baseline (for Elena's review)

| Control | Phase 1 state |
|---|---|
| Strict CSP (`default-src 'self'`, no inline script, `object-src 'none'`, `base-uri 'none'`) | Built (meta). Production: send as header + `frame-ancestors 'none'` — server-side, not built yet |
| Escape-by-default templating (`html```), `raw()` only for trusted markup | Built |
| Rich-text sanitising on save and on render with one allow-list (`shared/sanitize-policy.json`) | Allow-list defined; DOMPurify wiring in phase 2; server-side sanitising not built yet |
| Sessions/tokens: designed for an identity provider; prefer HttpOnly SameSite=Strict cookie, else in-memory bearer | Mock token in sessionStorage only; real auth server-side, not built yet |
| No account enumeration on login / password reset | Built in mock + contract |
| Permission checks + reporter scoping (404 for others' drafts) | Simulated in mock; server-side, not built yet |
| Upload validation (type, size; server re-checks magic bytes, strips EXIF/GPS) | Contract defined; client checks phase 5; server-side, not built yet |
| Unpublished content never public: Publishing.Api exposes published, approved, non-confidential fields only | Contract defined; server-side, not built yet |
| Journalist identity and sources sensitive: `bylineHidden`, `confidential` sources, emails admin-only | Modelled in contract + seed |
| No secrets in repo, no analytics/tracking, no third-party requests, unpublished text never sent to external services | Built (nothing to configure; CSP blocks external connects) |
| Audit log append-only, written by the server for every state change | Mock writes it; server-side, not built yet |

## 7. Dependencies

Phase 1 has **no runtime or dev dependencies** (Node built-ins only). Approved for later phases, `admin/` only:
TipTap core + free extensions (MIT; no Pro/Cloud), esbuild (MIT), DOMPurify (MPL-2.0 OR Apache-2.0), Playwright
(Apache-2.0, tests only). Each will be listed with version and licence in `admin/LICENSES.md` when added.
