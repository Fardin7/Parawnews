# ParawNews admin panel (editor CMS), front end

The newsroom panel where reporters write, editors review and the chief editor confirms. Persian first (RTL), English UI too.
**Status: v0.13.1: all 6 phases + image resize, categories & content types, locations, dynamic roles & permissions, corrections with a second person and a note per language. Runs with the built-in mock or with the real Admin API (`backend/`).** See
[CHANGELOG](CHANGELOG.md), the phase plan below and the handover documents:

- [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md): each acceptance criterion of the brief and the test that proves it
- [docs/SECURITY.md](docs/SECURITY.md): security controls, what is built and what must be server-side (for Elena)
- [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md): WCAG 2.2 AA checklist
- [docs/OPEN-QUESTIONS.md](docs/OPEN-QUESTIONS.md): open questions and the defaults used meanwhile
- [docs/adr/](docs/adr/): decisions (0001–0008), [LICENSES.md](LICENSES.md): third-party code

## Run it locally

Needs Node 22+ (build and tests) and any static server.

```bash
cd admin
node build.mjs                        # -> admin/dist  ("built N files")
python -m http.server 8081 --bind 127.0.0.1 -d dist    # open http://localhost:8081
npm test                              # unit tests (node:test, no install needed)
npm run test:browser                  # browser tests (needs Playwright + Chromium, and axe-core for the a11y sweep)
```

Windows: `cd admin; node build.mjs; python -m http.server 8081 --bind 127.0.0.1 -d dist; start http://localhost:8081`

Sign in with any **sample account** on the login page (or type its email and any password). Use the **Demo role**
switcher in the yellow prototype bar to see what each role sees. **Reset sample data** restores the seed.

`dist/` is build output: edit `src/`, rebuild, and commit both (same rule as the public site).

### With the real Admin API

Start the API (see [backend/README.md](../backend/README.md)), then:

```bash
npm run build:api      # -> admin/dist-api, connected to http://localhost:5080 (other address: node build.mjs --api=https://...)
npm run serve:api      # http://localhost:8081 (as "localhost", not 127.0.0.1: the session cookie belongs to one site)
```

After a change of `contracts/openapi.yaml`: `npm install` once, then `npm run client` writes `src/js/api/client.generated.js` again.

### The editor bundle (TipTap + DOMPurify)

The editor libraries are bundled once into **`src/vendor/editor-vendor.js`**, which is committed. `node build.mjs`
only copies it, so building and running need **no `npm install`** (useful where the npm registry is blocked).
Only to change library versions:

```bash
npm install            # dev dependencies only (exact versions in package.json, see LICENSES.md)
npm run vendor         # esbuild -> src/vendor/editor-vendor.js (+ .meta.json size report, not shipped)
node build.mjs
```

### Browser tests

`test/browser/*.test.mjs` drive Chromium with Playwright: editor (paste from Word / Google Docs, ZWNJ and Persian
punctuation, mixed-direction text, autosave + crash recovery), workflow, languages, phase 5 screens, **e2e** (the full
newsroom journey across four roles, menus per role, **access** (invite, roles, direct grants, report, demo journalist), "Not connected yet" controls, sign-out and idle sign-out,
confidential sources, no request to another host) and **a11y** (axe-core on 148 views + keyboard-only use).
Playwright and axe-core are **not** npm dependencies here; install them once where the registry is reachable:
`npm i -g playwright axe-core && npx playwright install chromium` (set `NODE_PATH` to the global `node_modules` if
needed). **real-api** starts the Admin API itself and needs the .NET 10 SDK. Without them the browser tests (or only the axe sweep) are reported as skipped.

## How it is built

```
admin/
  build.mjs                 zero-dep build: shared tokens + src/css -> assets/css/admin.css, copies JS/fonts, writes seed
  src/index.html            app shell with a strict Content-Security-Policy (no inline script)
  src/css/                  02 base/controls, 03 frame (top bar, menu, login), 04 components, 05 list + editor
  src/js/main.js            boot, hash router (#/dashboard, #/articles, #/settings/audit ...), delegated events
  src/js/config/
    permissions.js          THE fixed permission list (code, area, dangerous, FA/EN/DE names), seed roles, can(),
                            ownership rules (pure, tested; same list as the contract's PermissionCode enum)
    feature-flags.js        THE central list of unfinished features (pure, tested)
    app-config.js           address of the Admin API (empty = mock), page size, autosave interval ...
  src/js/api/
    index.js                the only thing screens import for data
    mock-adapter.js         implements contracts/openapi.yaml on localStorage (simulates server checks + audit log)
    client.generated.js     every operation of the contract (generated: npm run client)
    http-adapter.js         sends them to the real Admin API: session cookie, anti-CSRF token, errors like the mock's
    seed.js                 builds demo data from parawnews/src/content (same stories as the public site)
    errors.js               RFC 9457 problem details (matches ASP.NET Core ProblemDetails)
  src/js/i18n/              fa.js (default), en.js, formatters (Solar Hijri dates for Persian via Intl)
  src/js/ui/                dom.js (escape-by-default templates, icons), components.js, shell.js
  src/js/screens/           login, dashboard, articles (list), article-new, article-edit (editor), article-workflow,
                            article-languages, article-breaking, article-preview, media, sections, users, settings
  src/js/preview/           frame.js (runs in preview.html with the public templates), preview-model.js (pure)
  src/js/editor/            editor.js (TipTap setup, lazy-loaded), nodes.js (Key points, Sources, resizable Figure, caret guard),
                            paste.js (Word/Docs/web clean-up), sanitize.js (DOMPurify + shared allow-list),
                            doc-model.js (editor document <-> API fields, pure), recovery.js (per-user crash copies)
  src/js/domain/            pure rules shared by screens and mock: article-rules, workflow, breaking, media-rules, accounts,
                            access (effective permissions, grants, expiry, dangerous permissions, role edits), taxonomy, places
  src/vendor/               editor-vendor.js: TipTap core + StarterKit + Placeholder + DOMPurify (built by npm run vendor)
  scripts/                  bundle-vendor.mjs, vendor-entry.js
  test/                     node:test unit tests; browser/ Playwright tests; fixtures/ (Word + Google Docs paste HTML)
  docs/                     ACCEPTANCE, SECURITY, ACCESSIBILITY, OPEN-QUESTIONS, adr/ (architecture decisions)
```

Shared with the public site: `../shared/css/01-tokens.css`, `../shared/fonts/`, `../shared/sanitize-policy.json`.
API contract: `../contracts/openapi.yaml`.

## The mock adapter

- All data lives in this browser's `localStorage` under `pn.admin.db.v1`; the session in `sessionStorage` (`pn.admin.session`).
- It behaves like the server will: checks the session on every call (401), checks the effective permissions (role + active
  direct grants, expiry checked on every call) (403), hides other
  reporters' articles (404), validates input (400 with field errors), checks revisions (412) and writes the audit log.
- Unfinished integrations answer **501 `not_connected`**. Nothing pretends to succeed. Changing feature flags through the API answers
  **501 `not_in_mock_yet`** (flags live in `feature-flags.js` in this stage). If the browser storage is full
  it answers **507 `storage_full`** and the change is not kept (mock only).
- Editors, the chief editor and the story's author learn that there is a confidential source; what it says comes only from `showConfidentialSources`, which writes to the audit log. The real API does the same.
- Nothing is sent over the network. For the real back end see "With the real Admin API" above. No screen changes.

## Feature flags ("Not connected yet")

Every unfinished feature is listed in `src/js/config/feature-flags.js` with `enabled: false` and renders through one
component (`notConnected()` in `ui/components.js`): grey, disabled, labelled **"Not connected yet"**, with a tooltip.
It stays keyboard-focusable so the tooltip is reachable; Escape closes the tooltip.

To enable a feature once its back end exists: set `enabled: true` in `feature-flags.js` (or serve it from
`GET /feature-flags`). For local experiments only (mock mode): `localStorage.setItem('pn.admin.flags', '{"aiTranslation":true}')`.

| Flag | Where it shows today |
|---|---|
| `realAuth` | Login: the mock-sign-in note; Users screen: "Real sign-in for these accounts" |
| `externalSignIn` | Login: "Sign in with Microsoft" (Microsoft chosen, not connected yet; works in the build for the real API) |
| `twoFactorAuth` | Login: two-factor authentication note (editors, chief editor, administrators) |
| `passwordReset` | Login: "Forgot password?" |
| `serverPermissions` | Prototype bar + Users and roles: "Server-side permission checks" / "Real enforcement on the server" |
| `emailNotifications` | Top bar: notifications bell |
| `aiTranslation` | Editor + language screens: "Translate from Persian" |
| `fileStorage` | Media library: "Save to the library" (after the upload checks), editor image picker |
| `scheduledPublishing` | Schedule dialog: automatic publishing at the time |
| `emailNotifications` | Also: Users and roles → Invite user, "Send invitation email" |

## Users, roles and permissions (v0.10.0)

- **Invite-only.** Only email addresses the administrator registered can sign in (Users and roles → Invite user). The
  account is **Invited** until the first sign-in, then **Active**. No self-registration. **Deactivate** (reason
  required) stops access at once; accounts are never deleted on a screen.
- **One role per person.** A role is a set of permissions from the **fixed list** in `config/permissions.js` (27 codes
  in 7 areas). Administrators create and edit roles (Roles tab) but cannot invent permissions. Editing a role's
  permissions asks for confirmation: "This changes permissions for N users" (reason required).
- **Direct permissions** on top of the role (user profile): tick a permission, give a reason and an optional end date.
  Removing one also needs a reason; the record stays. Expired grants show as expired. The **Direct grants** tab lists
  everyone with direct permissions for regular review.
- **Effective permissions** = role + active direct grants. The server (today the mock) computes them and returns them
  as `user.permissions` and `GET /me/permissions`; screens ask one helper, `can('code')` in `state.js`.
- **Dangerous permissions** (`user.manage`, `role.manage`, `article.delete.hard`) belong to the Administrator role only:
  visible but locked for other roles and for direct grants. The last active administrator keeps the role and stays active.
- Every change is in the audit log with who, when and why (`user.invite`, `user.role`, `user.deactivate|activate`,
  `role.create|update|activate|deactivate`, `permission.grant|revoke`).

| Role | Sample account | Sees |
|---|---|---|
| Reporter | Neda Karimi, Arash Rostami | Dashboard (own drafts, sent back, overdue), Articles (own), Media |
| Reporter + 1 direct permission | Kian (sample) | Same as a reporter, plus **Archive / restore** in the media library (`media.manage`, ends in 30 days) |
| Editor | Lena Hoffmann (reviews FA, DE, EN), Jonas Weber (DE, EN) | + review queue, scheduled, breaking, Categories, types & locations (read-only), Audit log |
| Chief editor | Maria (FA, EN) | Everything an editor sees + breaking confirmation, corrections, override, manage categories, content types + locations |
| Administrator | System administrator | Users and roles, Categories, types & locations (manage), Settings (flags), Audit log, hard delete (never on normal screens); no confidential sources |

The role switcher in the yellow bar lists one account per role plus every demo account with direct permissions
("Reporter +1 direct · Kian"). Permission checks in the browser are UX only. **The Admin API enforces them; with the mock they are only simulated.**

## Phase plan

1. ✅ API contract, mock adapter, roles, feature flags, shell, login, dashboard, settings
2. ✅ Article list (filters, search, pagination, two sections) and the TipTap editor (lazy-loaded), paste cleanup, autosave + recovery
3. ✅ Workflow transitions, send back, schedule, unpublish with reason, corrections, version history + restore, audit filters
4. ✅ Language tabs with per-language status and approval, side-by-side review, disabled Translate button
5. ✅ Breaking lane with chief confirmation, media library, sections, users, preview with the public templates
6. ✅ Hardening (sign-out, recovery copies, idle sign-out, confidential sources, error handling), end-to-end and
   accessibility tests, security notes, accessibility checklist, acceptance map, licence list
7. ✅ (v0.8.0) Categories with nested subcategories (3 levels, FA/EN/DE names, slugs, reorder, deactivate) and dynamic
   content types (News, Article, Report + your own) with a type selector in the editor and a type filter in the list
8. ✅ (v0.9.0) Locations you can add yourself (FA/EN/DE names, region, slug, latitude/longitude, reorder,
   deactivate), used by the new-story form, the editor and a location filter in the list
9. ✅ (v0.10.0) Dynamic roles and permissions: fixed permission list, roles you define, direct grants with reason and
   expiry, effective permissions, direct grants report, invite-only accounts, sign-in button "Not connected yet" (Microsoft since v0.11.0)
10. ✅ (v0.11.0) Corrections approved by a second person, English/German reopened when Persian changes, connection to the Admin API
11. ✅ (v0.12.0) One public correction note per changed language
12. ✅ (v0.13.0) Confidential sources stay closed until somebody opens them; every reading is in the audit log

Signing out saves open work first and deletes your unsaved-text copies; after 30 minutes without input the panel signs
out by itself (`APP_CONFIG.idleMinutes`).

## Verified in phase 6

- `npm test`: 109 unit tests pass (adds recovery copies per user, confidential-source rules and redaction, storage full).
- `npm run test:browser`: 38 browser tests pass (adds the end-to-end journey, role menus, "Not connected yet" controls,
  sign-out / idle sign-out, confidential sources, no third-party requests, axe sweep of 148 views, keyboard-only use).
- axe-core: 0 violations and no sideways scroll on 148 views (login, every screen and dialog of every role; Persian and
  English; 360 px and 1366 px). Found and fixed: sideways scroll on the phone login page.
- Redocly lint: contract valid. Public site: rebuild gives no change. Pattern scan: no secrets in the repository.

## Verified in phase 5

- `npm test`: 104 unit tests pass (adds breaking rules + mock confirm/withdraw/ticker feed, media checks by file
  content + mock edit/archive/upload, accounts + sections + hard delete guards, preview mapping, and a check that the
  public article pages are byte-identical to the committed `parawnews/dist`).
- `npm run test:browser`: 26 browser tests pass (adds breaking lane, media library, sections, users, preview).
- axe-core: 0 violations, no horizontal page scroll, no console errors on 68 views (Persian and English; 360 px and
  1366 px), including every new dialog and the preview screen.

## Verified in phase 4

- `npm test`: 82 unit tests pass (adds per-language workflow rules, native reviewers, four-eyes on text, live
  languages and "publish languages", mock paths incl. corrections on a live language and source-name translation).
- `npm run test:browser`: 20 browser tests pass (adds language tabs + side-by-side view + disabled Translate button,
  write English → request review → native approval, German reviewer limits + send back, publish a language later +
  correction on a live language, translation autosave + crash recovery).
- axe-core: 0 violations on the language screens and dialogs, the Persian editor, dashboard and audit log; Persian
  and English; 360 px and 1366 px. No horizontal page scroll, no console errors.

## Verified in phase 3

- `npm test`: 75 unit tests pass (adds the workflow table per role, four-eyes rule, input limits, the full mock path,
  server refusals 400/403/409/412/422, corrections, version restore, audit filters, source-label merge).
- `npm run test:browser`: 15 browser tests pass (adds: actions per status, send back with comment reaching the
  reporter, schedule past/future + cancel, publish languages + unpublish reason + back to draft, correction with note
  and no autosave, version view + restore, audit filters, four-eyes refusal).
- axe-core: 0 violations on the editor (in review, approved, scheduled, published, unpublished) and the send back,
  schedule, publish, unpublish, correction and version dialogs; audit log plain and filtered; dashboard; list.
  Persian and English; 360 px and 1366 px. No horizontal page scroll, no console errors.

## Verified in phase 2

- `npm test`: 64 unit tests pass (adds editor document mapping, review rules, diff summaries, mock update/save/
  autosave/submit/scoping/correction_required).
- `npm run test:browser`: 7 browser tests pass (Word paste, Google Docs paste, mixed Persian/English with per-paragraph
  direction, Key points lines, autosave without a version + crash recovery, reporter create → submit, reporter scoping).
- axe-core: 0 violations on the list (incl. move-section dialog), new article and editor (draft, in review, published
  read-only) as reporter and editor; Persian and English; 360 px and 1366 px. No horizontal scroll, no console errors.

## Verified in phase 1

- `npm test`: 51 tests pass (permissions, feature flags, mock adapter incl. contract conformance, i18n parity, contrast).
- axe-core: 0 violations on login (incl. error state), all four role dashboards, settings, audit log, placeholder;
  Persian and English; 360 px and 1366 px.
- No horizontal scroll at 360 px. No console errors. No third-party requests (CSP `default-src 'self'`).
- `contracts/openapi.yaml`: valid (`npx @redocly/cli@1 lint contracts/openapi.yaml --config contracts/redocly.yaml`).
