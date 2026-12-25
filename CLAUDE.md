# CLAUDE.md — ParawNews front end

Read this first. It exists so a new session does not have to re-explore the repo.
**Keep it current:** every change that adds or alters a feature, page, convention or command must update the relevant section below and add a line to the [Feature log](#feature-log) in the same commit.

## 1. Project in one paragraph

ParawNews (brand spelling fixed, domain **paranews.com**, no tagline — "Voice of Kermanshah" is removed) is a professional multi-section news site for readers in Iran, Germany and worldwide. Sections: Politics, Economy, Culture, Sports, Tech, Local/Regional. This repo is the **first front-end release** (v0.1.x): static HTML/CSS/minimal JS in **English, German (LTR) and Persian (RTL)**, desktop/tablet/mobile, hosted locally. Signature feature: an **interactive map** where clicking a place shows its local stories. Brand owner/client: Hedi. Principles: trust first, calm, no ads shown, no autoplay, WCAG 2.2 AA, no analytics/tracking.

**Admin panel (editor CMS)** lives in `admin/` (v0.13.x, all 6 phases done + image resize + categories/content types + locations + dynamic roles/permissions + corrections with a second person and a note per language; runs with the mock or the real Admin API): Persian-first newsroom panel for reporters, editors, chief editor (Maria) and administrators, with a mock data layer and a client generated from `contracts/openapi.yaml` for the C#/.NET back end in `backend/`. Brief + phase plan: `admin/README.md`, decisions: `admin/docs/adr/`, handover: `admin/docs/{ACCEPTANCE,SECURITY,ACCESSIBILITY}.md`.

**Back end** lives in `backend/` (v0.4.x, all 4 phases done: shared core, complete Admin API with sign-in, read-only Public API from which the public site is built, SQL Server with encryption, accounts, backup and threat model; not installed on a server yet; Microsoft Entra ID chosen as identity provider but not connected): .NET 10, Admin API + Public API on one core. Read `backend/README.md`, then `backend/docs/{adr,OPEN-QUESTIONS.md,THREAT-MODEL.md}` and `backend/database/README.md`. Every phase needs Fardin's approval of its plan first.

**Out of scope for now:** analytics, paywall logic, AI summaries, TTS, automatic translation, live blog. **Framework choice is open** (decided in a separate expert meeting) — do not introduce one without asking.

## 2. Repo layout

Monorepo with sibling folders (decided 2026-12-12): `parawnews/` public site, `admin/` editor panel, `shared/` tokens + fonts + sanitiser allow-list, `contracts/` OpenAPI, `backend/` .NET solution.

```
shared/css/01-tokens.css   design tokens (moved here from parawnews/src/assets/css; both builds concatenate it first)
shared/fonts/              self-hosted Inter, Source Serif 4, Vazirmatn (OFL), copied into each dist
shared/sanitize-policy.json  rich-text allow-list for front end (DOMPurify) and .NET back end
contracts/openapi.yaml     REST contract (OpenAPI 3.1) for User, Role, Permission, UserPermissionGrant, Article, Correction, ArticleVersion, ArticleTranslation, Section (category tree), ContentType, Place (locations),
                           MediaAsset, Source, AuditLogEntry, FeatureFlag + publishing endpoints; redocly.yaml = lint config
admin/                     see the admin/ block below
```

```
parawnews/
  build.mjs              zero-dep static generator: renders every template once per language -> dist/
  build-live.mjs         same site from the Public API (backend/) -> dist-live/ (not committed); all or nothing
  lib/                   site.mjs (assets + page list, both builds), public-api.mjs (reads the API, retries), live-content.mjs (pure: answers -> content files)
  test/                  node:test of the live build with a stand-in API
  package.json           scripts only (build, build:live, test, serve, contrast, images); NO dependencies, no npm install needed
  README.md              run/edit instructions, page list, verification done
  CHANGELOG.md           detailed decision log (newest first, with "why")
  docs/SPEC.md           tokens, contrast ratios, type scale, breakpoints, component states, RTL, a11y,
                         perf, privacy, ad/paywall slots (§8), map library options (§9), phase-2 swap-in points (§10)
  docs/HOMEPAGE-OPTIONS.md      Option A vs B + trade-offs (choice still open)
  docs/ASSUMPTIONS-AND-QUESTIONS.md  14 assumptions + 23 open questions
  src/templates/
    helpers.mjs          loads i18n + content JSON; makeCtx(lang,page) -> {t, tr(), dateLong/Short, time, secName, placeName, author...};
                         esc/html/fill helpers; inline SVG icon set (icon(name,{dir:true}) mirrors in RTL); LOGO_MARK
    layout.mjs           <head>, header (logo, nav, search, lang switch, login), ticker, footer, prototype tools bar,
                         layout() page shell; JS_KEYS = i18n strings exposed to main.js
    components.mjs       card, lead, slot (hidden ad/paywall), mapCompact/mapFull/placeList, forYou strip,
                         sectionBlock, newsletter
    pages.mjs            homeA, homeB, article, breakingArticle, categories, mapPage, placePage, about, contact,
                         search, login, privacy, styleguide, hub (root language chooser)
  src/i18n/{en,de,fa}.json      all UI strings + lang, dir, locale, timeZone, tzLabel; About/Contact copy
  src/content/
    stories.json         18 sample stories {id, section, place, lead?, corrected?, published, author, readMin, en/de/fa:{headline,standfirst,keyPoints,caption,correction?}};
                         body text + sources come from shared i18n templates (e.g. t.sourceTpl), not per story
    sections.json        6 sections {id, name{}, desc{}}
    places.json          6 places (berlin, cologne, munich, kermanshah, tehran, shiraz) {lat, lon, x, y (% on SVG map), name{}, region{}}
    site.json            {live:false}; the live build writes true -> no prototype bar, sample banner, sample-only pages or "For you"
    authors.json, breaking.json (one item; shown ONLY if confirmedBy + confirmedAt are set)
  src/assets/css/02-base … 06-pages.css   concatenated after ../shared/css/01-tokens.css into dist/assets/css/main.css
  src/assets/js/main.js  progressive enhancement only: mobile menu, ticker dismiss, map panel/bottom sheet
                         (+ #place=<id> deep link), form validation, sample search, ?slots=1 toggle, follow button
  src/assets/img/        logo-mark.svg, favicon.svg, map-base.svg, samples/<storyId>.svg (generated illustrations)
  tools/                 dev-only: contrast.mjs (WCAG check), make-illustrations.mjs, make-map.mjs (needs 3 dev pkgs, see header)
  dist/                  BUILT OUTPUT, committed. Never edit by hand — edit src/ and rebuild.
```

```
admin/
  build.mjs              zero-dep build -> admin/dist (shared tokens + src/css -> assets/css/admin.css; copies JS, fonts,
                         public sample images; writes dist/js/api/seed-content.js from parawnews/src/content; PREVIEW: copies
                         parawnews/src/templates -> dist/js/preview/tpl/*.js with helpers' readFileSync line swapped for a
                         generated data.js (build fails if that line changes) + parawnews/dist/assets -> dist/preview/site/assets)
  package.json           scripts: build, serve (port 8081), build:api + serve:api (dist-api/, real API, not committed), client, test, test:browser, vendor; Node >= 22; devDeps (exact) only to
                         rebuild the vendor bundle - build/run/test need NO npm install
  LICENSES.md            third-party versions + licences (TipTap MIT, DOMPurify MPL/Apache, esbuild MIT)
  scripts/               bundle-vendor.mjs + vendor-entry.js -> src/vendor/editor-vendor.js (committed, lazy-loaded);
                         generate-api-client.mjs: contracts/openapi.yaml -> src/js/api/client.generated.js (committed; run after every contract change)
  README.md / CHANGELOG.md / docs/adr/0001-*.md … 0008-corrections-second-person.md / docs/OPEN-QUESTIONS.md
  docs/ACCEPTANCE.md (criterion -> test), docs/SECURITY.md (controls: built / mock / server-side), docs/ACCESSIBILITY.md (WCAG 2.2 AA)
  src/index.html         SPA shell, strict CSP meta (no inline script)
  src/preview.html       preview iframe page (own CSP: inline style ATTRIBUTES allowed for the public templates, scripts 'self')
  src/css/02-05*.css     admin base/controls, frame (top bar, menu, login), components (badges, board, "Not connected yet"),
                         05-editor (list, dialogs, editor, toolbar, ProseMirror base CSS because injectCSS is off for CSP)
  src/js/main.js         boot, hash router (ROUTES table: route -> nav item, permission, screen), delegated events
  src/js/config/         permissions.js (FIXED PERMISSION_LIST of 27 codes + areas + dangerous flag, SEED_ROLES, can(user,code) on
                         user.permissions, NAV, canEditArticle/canSeeConfidential/canApproveTranslation), feature-flags.js
                         (CENTRAL list of unfinished features), app-config.js (API_BASE_URL empty = mock, filled in by `build.mjs --api=`; sizes, intervals)
  src/js/api/            index.js (only data import for screens), mock-adapter.js (localStorage, simulates server:
                         401/403/404/400/412, audit log, 501 not_connected), http-adapter.js (real Admin API: cookie, X-CSRF-Token in memory) + client.generated.js, seed.js, errors.js
  src/js/i18n/           fa.js (default), en.js (same keys), index.js (t(), Jalali dates via Intl fa-IR)
  src/js/ui/             dom.js (html`` ESCAPES by default, raw() for trusted; icons), components.js (badges,
                         notConnected(), hint(), pager, toast), shell.js (top bar, menu, prototype bar + role switcher)
  src/js/state.js        signed-in user + lookups (people, roles, sections, places, contentTypes), UI language; can(code) = THE screen permission helper; roleName; sectionPath/sectionOptions/typeName/typeOptions/placeOptions/placeLabelOf for pickers
  src/js/screens/        login, dashboard (task board per role), articles (list, filters in hash query, move-section dialog),
                         article-new, article-edit (editor; render() returns a cleanup the router calls; stale screens are discarded),
                         article-workflow (action buttons, status notices, workflow/correction/version dialogs, history list),
                         article-languages (#/articles/<id>/lang/<en|de>: side-by-side translation + per-language review, languageTabs()),
                         article-corrections (notice, before/after dialog: approve, send back, withdraw),
                         article-breaking (editor side box: flag + ticker text, chief confirm dialog, remove-from-ticker dialog),
                         article-preview (#/articles/<id>/preview?lang=&device=: iframe of preview.html, FA/EN/DE, desktop/phone),
                         media (#/media: grid, details/edit/archive, upload checks -> "Not connected yet"), sections
                         (#/sections categories tree + #/sections/types content types + #/sections/places locations: create/edit dialog, up/down reorder,
                         (de)activate; chief + admin manage, editors read-only), users (#/users admin: create, role, review languages, deactivate; no delete),
                         users (#/users list + invite, #/users/<id> profile: role, From role, Direct permissions checklist with grant/remove
                         dialogs, Effective permissions; #/users/roles roles + confirm "changes permissions for N users"; #/users/grants report),
                         settings (planned features, audit log with URL filters), placeholder
  src/js/preview/        frame.js (runs in preview.html: getArticle via api, sanitise, render with tpl/pages.js articleView,
                         swap document, run public main.js, block links), preview-model.js (pure Article -> public story)
  src/js/editor/         editor.js (TipTap setup), nodes.js (keyPoints x3, sources, figure with resize node view + setFigureWidth, caret guard), paste.js (Word/Docs
                         clean-up, never touches text nodes), sanitize.js (DOMPurify + shared policy), doc-model.js (pure), recovery.js
                         (crash copies keyed pn.admin.recovery.<userId>.<id>[.<lang>], no confidential sources, purgeRecovery at sign-out)
  src/js/domain/         article-rules.js: validateForReview, LIMITS, diffSummary; workflow.js: TRANSITIONS table, WF_LIMITS,
                         availableActions, checkTransition (four-eyes, preconditions), checkCorrectionNote, corrections.js (one open proposal, who may decide), liveLanguages/isLive,
                         TR_TRANSITIONS + checkTranslationTransition (native reviewer, own_text); article-rules validateTranslation
                         (pure; used by UI AND mock); figure.js (image widths: normWidth, stepWidth, dragWidth, presets); breaking.js (confirmChecks, checkBreakingConfirm/Withdraw, tickerState,
                         tickerItem, TICKER_MAX 90); media-rules.js (sniffImageType magic bytes, validateMediaFile/Meta);
                         accounts.js (normEmail, validateUserInput, checkAccountReason, checkAccountChange: self_lockout, last_admin);
                         access.js (effectivePermissions, permissionSources, grantState/expiryFromDate, checkGrant/checkGrantRemoval,
                         validateRoleInput, checkRoleDeactivate, roleChange, reactivatedStatus); taxonomy.js (categories +
                         content types: MAX_DEPTH 3, slugify, validateTermInput, checkParent, isSelectable, treeOrder, pathName,
                         movedOrder, checkReorder); places.js (locations: validatePlaceInput, parseCoord (Persian digits),
                         mapPosition (lat/lon -> % on the sample SVG map or null), placeRecord, placeLabel)
  test/                  node:test: permissions, feature-flags, mock-adapter (+ contract conformance), mock-editor, editor-rules,
                         workflow, translations, breaking, media, accounts, access, preview, hardening, figure, taxonomy, places, corrections, http-adapter, i18n, contrast; test/browser/ real-api (panel -> both APIs -> built public site, needs .NET SDK) + Playwright editor + taxonomy + access +
                         workflow + languages + phase5 + e2e (journey, roles, nc controls, sign-out, idle, no external requests) + a11y (axe-core
                         sweep, keyboard) (harness.mjs serves dist, records page.errors + page.external; skipped if Playwright/axe-core missing);
                         test/fixtures/ Word + Google Docs paste HTML
  dist/                  BUILT OUTPUT, committed (same rule as the public site)
```

```
backend/                 .NET 10 solution (ParawNews.slnx); versions in Directory.Packages.props; warnings are errors
  src/ParawNews.Core/    no web, no database: Common/ (Language, LocalizedText, Violation/DomainException), Security/ (Permissions = 27 codes,
                         SeedRoles, Actor, SecretBox = AES-256-GCM), Entities/, Publishing/ (IPublishedContent + everything that may leave the house), Abstractions/ (repositories, IAuditLog append + read only, IRichTextSanitizer),
                         Rules/ (pure; C# twin of admin/src/js/domain), Services/ (load, check, change, version, audit, save)
  src/ParawNews.Data/    ParawNewsDbContext (refuses changes to audit log and versions), Configurations/, Repositories/, Seed/;
                         Migrations/ (SQL Server), DatabaseTarget.cs = the only place that names an engine (ConnectionStrings:ParawNews = SQL Server;
                         in Development also memory or the SQLite file of Database:File); EncryptionSettings/EncryptionRenewal, ServerSetup (health, quiet EF log); Repositories/PublishedContent.cs = the ONE reader of public content
  src/ParawNews.Admin.Api/   port 5080, fallback policy = closed, all 57 operations: Endpoints/ (address + permission + service call),
                         Contract/ (DTOs + mapping), Security/ (cookie session, OpenID Connect, policies, CSRF, limits, headers, PolicySanitizer, SessionKeys), Http/ (JSON, problems, RequestLog),
                         Development/ (sign-in without password + sample-data.json; Debug builds only)
  src/ParawNews.Public.Api/  port 5090, five GET operations under /api/v1/public; registers no repository and no service that writes; 60 s answer cache
  src/ParawNews.Maintenance/   command line for the server: new-key, first-admin, renew-encryption, backup, decrypt-backup
  database/              01-tables.sql (generated from the migrations), 02-accounts.sql (rights of both APIs, by hand), README.md (install, update, keys, backup, restore)
  tests/ParawNews.SqlServer.Tests/  every Core test again + migrations, accounts, encryption, backup on a real SQL Server; skipped without PARAWNEWS_TEST_SQLSERVER
  tests/ParawNews.Core.Tests/  Newsroom.cs = test newsroom on an in-memory database; PanelParityTests compares with fixtures/js-rules.json
  tests/ParawNews.Admin.Api.Tests/  running API; every call checked against contracts/openapi.yaml (Newsroom.cs = factory + Person helper)
  tests/ParawNews.Data.Tests/  mapping on SQLite in memory, both hosts
  tests/ParawNews.Public.Api.Tests/  Site.cs (newsroom + running API on one SQLite file), visibility and leak tests, contract
  tools/export-js-rules.mjs    panel rules -> tests/fixtures/js-rules.json; export-sample-data.mjs: panel seed -> Development/sample-data.json
```

## 3. What is built (v0.1.1) vs not

**Built** — per language under `dist/{en,de,fa}/` (36 pages each, 109 total incl. root hub):
- Homepage **Option A** `index.html` (lead + compact map side by side) and **Option B** `home-b.html` (news-first, wide map band). Both live; the choice is open.
- Breaking state `breaking.html` (homepage + dark/amber ticker) and `breaking-article.html` (timestamped updates, editor confirmation, sources).
- `article-<id>.html` ×18 (Key points box first, byline, corrected-on note on `article-e1`, captions/credits, sources box, follow-story placeholder, related).
- `categories.html`, `map.html` (full map + list alternative, keyboard accessible), `place-<id>.html` ×6.
- `about.html`, `contact.html` (validation states, not wired), `search.html` (client-side over sample headlines), `login.html` (design only), `privacy.html` (placeholder), `styleguide.html` (tokens + component states).
- Hidden ad/paywall slots in markup; reveal with `?slots=1` or the prototype tools bar.
- Verified: axe-core 0 violations on 43 variants, no horizontal scroll at 360 px, 0 broken links, 0 third-party requests.

**Admin panel — built (phase 1, v0.1.0):** contract, mock adapter + seed (public stories + 7 in-progress Persian demo stories), roles/permissions + six-item menu per role, central feature flags + "Not connected yet" component, login (mock), shell with FA/EN switch and demo role switcher, dashboard task board per role, settings (planned features, audit log). 51 unit tests, axe 0 violations (FA/EN, 360 px + desktop).
**Admin panel — built (phase 2, v0.2.0):** articles list (search, filters, sort, pagination, change section), new article, TipTap editor (Key points box, sources box, toolbar, per-paragraph RTL/LTR, link + media-library image, Word/Docs paste clean-up, sanitiser, autosave 5 s + crash recovery, readiness checklist, submit for review, confidential sources panel, read-only published). 64 unit + 7 browser tests, axe 0 violations (FA/EN, 360 px + desktop).
**Admin panel — built (phase 3, v0.3.0):** workflow bar in the editor (approve, send back with comment, schedule + cancel, publish chosen languages, unpublish with reason, back to draft), four-eyes rule, approved-text edit returns to review, corrections on published stories (note required, no autosave, corrections list), version history view + restore (copy into a new version), audit log filters (person, action, story, dates; in the URL). Auto-publish at the scheduled time is "Not connected yet". 75 unit + 15 browser tests, axe 0 violations (FA/EN, 360 px + desktop).
**Admin panel — built (phase 4, v0.4.0):** language tabs (links with status + Live mark), side-by-side language screen (Persian original read-only + English/German editor, source names), per-language request review / approve (native reviewer, confirmation, four-eyes on text) / send back, "pasted from a tool" origin, publish languages later, corrections only for live languages, dashboard links per waiting language, Translate button disabled "Not connected yet". 82 unit + 20 browser tests, axe 0 violations (FA/EN, 360 px + desktop).
**Admin panel — built (phase 5, v0.5.0):** breaking box in the editor (flag + ticker text fa/en/de, no correction note on published stories; chief confirms with a check; text change resets confirmation; editors/chief "Remove from ticker" with reason; ticker shows only confirmed + live-in-that-language items), dashboard ticker states; media library (search, archived view, alt/caption per language + credit, archive/restore, upload checks by file content/size/width/required text that stop at "Not connected yet"); sections (counts linking to filtered list, admin-only activate/deactivate); users (admin: create without invitation, role, review languages, deactivate, self-lockout + last-admin guards; hard delete only via API, no screen); preview with the public templates (desktop/phone, FA/EN/DE). Save-during-autosave race fixed. 104 unit + 26 browser tests, axe 0 violations (68 views).
**Admin panel — built (phase 6, v0.6.0):** hardening (per-user crash copies without confidential sources, deleted at sign-out; sign-out/role switch save first and stop if that fails; idle sign-out 30 min; confidential sources only for editors/chief/author, not admins; global error handler; mock 507 storage_full; HTTP adapter CSRF header + timeout; flag overrides mock-only), e2e + axe/keyboard browser tests, SECURITY/ACCESSIBILITY/ACCEPTANCE docs, ADR 0006. Fixed: phone login sideways scroll, hidden top-bar bell on phones, stale editor render error. 109 unit + 38 browser tests, axe 0 violations (148 views).
**Admin panel — built (v0.7.0):** image resizing in the editor: select an image, drag the corner handle (5 % steps, 20–100 %) or use toolbar buttons smaller / larger / full width (25/50/75/100 %), size badge + screen-reader announcement; stored as `data-width` on `<figure>`; the public site and preview show the same size (full width on phones). 113 unit + 39 browser tests.
**Admin panel — built (v0.8.0):** categories & content types (menu "Categories & types"): category tree up to 3 levels with FA/EN/DE names, permanent id = first slug, editable slug, move under another parent (cycle/depth checks), up/down reorder, (de)activate (inactive hides the subtree from pickers, stories keep it; last active one protected); content types seeded News/Article/Report, add/rename/reorder/(de)activate; editor "Content type" box + path-labelled category pickers, new-story type choice, list type filter/column, category filter includes subcategories; chief + admin manage (`category.manage`, `contenttype.manage`); browser data migrated schema 1 -> 2. 126 unit + 42 browser tests, axe 0 violations.
**Admin panel — built (v0.9.0):** dynamic locations (third tab "Locations", menu "Categories, types & locations"): FA/EN/DE names, optional region per language, slug (= permanent id), latitude/longitude (Persian digits accepted) with an "inside/outside the sample map" hint, up/down reorder, (de)activate (stories keep it; last active protected); editing updates the copy on every story; pickers show active locations with region; list location filter; story location is classification (no correction note); chief + admin manage (`place.manage`); browser data migrated schema 2 -> 3. 135 unit + 43 browser tests, axe 0 violations.
**Admin panel — built (v0.10.0):** dynamic roles and permissions (menu "Users and roles", tabs Users / Roles / Direct grants + profile page): fixed list of 27 permission codes in 7 areas (proposed list + correction.approve, workflow.override, breaking.withdraw, source.confidential.view); roles as data (seed reporter/editor/chief/admin, create with FA/EN/DE names, edit with "This changes permissions for N users" confirmation, (de)activate, no delete); one role per user + direct grants with reason and optional expiry, removal with reason, expired shown; effective permissions = role + active grants (mock computes, `GET /me/permissions`, `can(code)` in state.js); dangerous user.manage/role.manage/article.delete.hard locked to the Administrator role; invite-only users (invited → active → deactivated, reasons, last active admin protected); direct grants report; login "Sign in with Google" disabled "Not connected yet" + invite-only text + 2FA note; demo journalist Kian (+media.manage) in the role switcher; audit events for all of it; browser data migrated schema 3 -> 4. 154 unit tests pass; browser + axe tests written (43 + 6 access) but not yet run on this machine (Playwright/axe-core not installed); manual check in a browser: grant, role confirm, report, Kian vs Neda archive, FA/EN, 375 px.
**Admin panel — built (v0.11.0):** corrections of published stories are proposals a second person approves (any other editor or the chief, never the author; story read-only and public text unchanged meanwhile; send back, continue, withdraw); changed Persian text reopens approved EN/DE and marks live ones "needs checking" (confirm button); Persian approval needs `fa` review language; roles carry `requiresTwoFactor`; generated API client, `npm run build:api` for the real Admin API, login for local API / "Sign in with Microsoft", activity report to the server; browser data schema 4 -> 5. 168 unit + 52 browser tests, axe 0 violations.
**Admin panel — built (v0.12.0):** one public correction note per changed language (only shared details changed = every live language), same for restoring; preview shows the note of its language; browser data schema 5 -> 6. 170 unit + 52 browser tests.
**Admin panel — built (v0.13.0):** confidential sources stay closed until "Show confidential sources" is pressed (editor and correction comparison); every reading writes `source.view` to the audit log; an unopened source is sent as `{id, confidential}` and kept. 172 unit + 53 browser tests.
**Back end — run locally (phase 5, v0.5.0):** both APIs, panel and public site on Fardin's Windows PC with SQL Server 2025 Express (`localhost\SQLEXPRESS`), three test stories; steps in `backend/docs/LOCAL-SETUP.md`. Not a server setup: sign-in without a password.
**Back end — built (phase 4, v0.4.0):** SQL Server (2025 Express assumed) with migration and scripts, not applied anywhere; one database account per API; confidential sources and staff addresses encrypted with replaceable keys; `showConfidentialSources` with audit entry; maintenance tool; logs without personal data, `X-Request-Id`, `/health/ready`, encrypted session keys; threat model waiting for Elena. **Before go-live:** German server, Microsoft tenant, two people who keep the keys, independent access test (list in `backend/docs/THREAT-MODEL.md` §7).
**Back end — built (phase 3, v0.3.0):** Public API (stories paged, story, breaking, category tree, locations) with one visibility rule, 410 for taken-down and 404 for drafts; shared SQLite file for development (launch profile `shared`); public site built from it (`npm run build:live` in `parawnews/`, v0.2.0 there); 203 tests. Unpublishing takes effect with the next site build + up to 60 s.
**Back end — built (phase 2, v0.2.0):** Admin API with all admin operations; sign-in with Microsoft Entra ID (standard OpenID Connect, one tenant; `amr` = two factors, `xms_edov` = confirmed address, `oid` = permanent id; all in `Security/ExternalSignIn.cs`), sessions end after 40 min without use / 8 h, invite-only, two-factor per role, development sign-in that cannot run in production; policies from the 27 codes, deny by default; server-side sanitiser; upload checks then 501; rate limits, CORS, CSRF, security headers; 181 tests incl. contract comparison. **Not built:** connection to Microsoft (app registration), file storage, email.
**Back end — built (phase 1, v0.1.0):** all domain rules and services behind interfaces, EF Core mapping, seed (roles, permissions, 6 categories, 3 types, 6 locations, feature flags; no accounts), both hosts with `/health`, 99 tests incl. parity with the panel's rules. Differs from the mock on purpose: approving Persian needs `fa` in the reviewer's review languages.
**Admin panel — not built (needs a decision or people):** Microsoft connection, storage, email, translation, screen-reader + usability sessions (see `admin/docs/ACCEPTANCE.md`).

**Not built / open:** real map library + tiles (SPEC §9; current map is a self-contained SVG), homepage A/B decision, per-section pages with pagination, real personalisation (strip fakes reader place/topic per language), newsletter double opt-in, Impressum, real social links, any backend wiring. See `docs/ASSUMPTIONS-AND-QUESTIONS.md`.

## 4. Conventions (must follow)

- **Static + framework-neutral.** Plain HTML/CSS/JS, templates as JS tagged-template functions. No runtime deps, no CDN, no third-party requests (also matters for reachability in Iran).
- **One template per page, rendered per language.** Never hand-write a page per language. New page = function in `pages.mjs` + a `page(...)` line in `build.mjs` + strings in all three i18n files.
- **All user-visible text via i18n** (`ctx.tr('key', vars)` / `ctx.t`). Add every new key to `en`, `de` **and** `fa`. Strings needed in JS go in `JS_KEYS` (`layout.mjs`). DE/FA text is placeholder pending native review; German runs 20–30% longer — don't let buttons/menus break.
- **RTL:** `dir` attribute on `<html>`; CSS logical properties only (`margin-inline`, `padding-inline`, `inset-inline`, `text-align: start`); directional icons via `icon(name, {dir:true})`. Persian uses Vazirmatn, Solar Hijri dates, Persian digits, Tehran time (`tzLabel`).
- **Escape** content with `esc()` when interpolating data.
- **Design tokens** in `01-tokens.css`: ink `#111`, brand red `#C8102E` **accent only** (links, buttons, section markers), error burnt orange `#A53A08`, breaking = dark bar + amber label, focus ring blue `#1F5BD8`. Any new colour pair must pass `node tools/contrast.mjs` and be added to SPEC §1.2.
- **Layout:** 4/8/12-col grid, breakpoints **600 px** and **1024 px**, mobile-first, 4 px spacing scale, touch targets ≥ 44 px.
- **A11y:** landmarks, heading order, skip link, visible focus, alt text, reduced-motion, full keyboard (map + language switcher). Map always has the list alternative.
- **JS is progressive enhancement**; every page and link works without it.
- **No analytics/tracking scripts**, no autoplay, no visible ads. Images are sample illustrations labelled "SAMPLE IMAGE"; never copy real articles/photos.
- **Admin panel:** screens get data ONLY via `admin/src/js/api` (method names = OpenAPI operationIds; keep the contract and the mock in sync, a test enforces it). Every permission check goes through `config/permissions.js`; every unfinished feature through `feature-flags.js` + `notConnected()` (never hide it, never fake success). UI strings in `i18n/fa.js` AND `en.js`. Use `html```/`raw()` from `ui/dom.js` (escapes by default). No hard delete on normal screens. Unpublished text never goes to an external service.
- **Admin workflow:** every status change goes through `domain/workflow.js` (`checkTransition`), in the UI and the mock alike; add new actions to `TRANSITIONS` + the contract enum + i18n `wf.*`. English/German statuses change only via `TR_TRANSITIONS` (`transitionTranslation`); only approved languages publish, and `publishedLanguages` decides which are live (correction mode). Published stories change only via `proposeCorrection` (a note per changed language, `noteLanguages`) + approval by a second person (`domain/corrections.js`, no override); never rewrite or delete versions.
- **Images in articles:** width only as `data-width` 20–95 (steps of 5) on `<figure>` — keep `shared/sanitize-policy.json`, `editor/sanitize.js` `isFigureWidth`, `admin/src/css/05-editor.css` and `parawnews/src/assets/css/06-pages.css` in step (`test/figure.test.mjs` checks). Never inline styles.
- **Admin editor:** rich text only through `editor/sanitize.js` (policy in `shared/sanitize-policy.json`); paste through `editor/paste.js`; never edit `src/vendor/` by hand (`npm run vendor`); keep CSP strict (no inline style/script, `injectCSS: false`). Review rules live in `domain/article-rules.js` so UI and mock agree.
- **Admin breaking / media / accounts:** ticker confirmation only through `confirmBreaking` (chief) and removal through `withdrawBreaking` (reason); rules in `domain/breaking.js`. Media text/upload rules in `domain/media-rules.js`; uploads never fake success (`fileStorage`). Account guards in `domain/accounts.js`. Hard delete exists only as admin API calls with a reason — never add a button for it.
- **Admin hardening:** unsaved-text copies only via `editor/recovery.js` (never confidential sources); screens with unsaved state export `flush()` so sign-out can save first; confidential sources only where `canSeeConfidential` (mock redacts); keep the panel free of requests to other hosts (e2e test fails otherwise) and run the axe sweep (`a11y.test.mjs`) for new screens/dialogs (add them to its PLAN).
- **Admin permissions:** permission codes only from `PERMISSION_LIST` in `config/permissions.js` (= contract `PermissionCode` enum; test); never check role names in screens or rules, check codes via `can(code)` (state.js) or `can(user, code)`; rules in `domain/access.js` + `domain/accounts.js` (UI and mock); dangerous codes stay Administrator-only; grants/removals/role edits/role changes/deactivation need a reason and are audited; never delete grants, roles or users.
- **Admin categories / content types:** rules only in `domain/taxonomy.js` (UI and mock); never delete, only deactivate; ids never change after creation (slug may); category pickers use `sectionOptions()` + `sectionPath()` (selectable + already-chosen) and type pickers `typeOptions()`; article `typeId`, `sectionIds` and `place` are classification (no correction note). Mock DB schema is 6 — bump it with a migration step in `api/seed.js` `migrateDb` (chained 1 -> … -> 6), never a silent reseed.
- **Admin locations:** rules only in `domain/places.js` (reuses taxonomy name/slug rules); same never-delete / permanent-id rules; pickers use `placeOptions()` + `placeLabelOf()`; a location edit refreshes `article.place` copies; `x`/`y` on the sample map come from `mapPosition()` (fitted to `parawnews/tools/make-map.mjs`; update both if the map extent changes).
- **Admin preview:** must use the public templates (`articleView` in `parawnews/src/templates/pages.mjs`); `article()` output must stay byte-identical (unit test). Keep `helpers.mjs`'s single `load()` line or update `admin/build.mjs`. Preview reads SAVED data only; confidential sources and hidden bylines never appear.
- **Back end:** rules only in `Core/Rules` + `Core/Services`, never in a controller or in `ParawNews.Data`; every service method takes the `Actor` first; check permission codes, not role names; refuse with `Violation` codes from the contract; every write is audited, without email addresses or confidential sources. A rule change in the panel or the back end is made in both (`node backend/tools/export-js-rules.mjs`, then `dotnet test`). Contract first: change `contracts/openapi.yaml`, then `Endpoints/` + `Contract/`, the mock, and `npm run client` in `admin/`; every endpoint gets `.Needs(code)` or `.ForEveryoneSignedIn()`. After a change of the panel's seed: `node backend/tools/export-sample-data.mjs`. No secrets in the repo; no package with a commercial licence.
- **Confidential sources and staff addresses:** stored only sealed (`SourceVault`, `EmailVault`); the DbContext refuses a readable confidential source. Read only through `ConfidentialSourceService`, which writes the audit entry first. The Public API never gets a key.
- **Database:** a model change needs a migration, a new `01-tables.sql`, and new tables a line in `02-accounts.sql` (`backend/database/README.md`); the SQL Server tests check it. Nothing applies migrations by itself. Never log exception messages or values (`Http/RequestLog.cs`).
- **Published content:** the rule is only in `Core/Rules/PublicationRules.cs`; never add a query on stories to the Public API outside `PublishedContent.cs`. Public templates must also work with live data: story without picture/place/author, missing language, empty category; use `storyUrl`, `imgUrl`, `imgAlt`, `hasImage`, and keep `dist/` unchanged unless the design changes.
- **Editorial rules in code:** breaking ticker renders only when editor-confirmed and is hidden otherwise; Key points box labelled "Written by the journalist" (AI draft is phase 2, not built).

## 5. Run / build

```bash
cd parawnews
node build.mjs                          # Node >= 18, regenerates dist/ (expect "built 109 pages")
python -m http.server 8080 -d dist      # or: npx serve dist  -> http://localhost:8080
npm run build:live && npm test          # site from the Public API (backend/ running with the shared profile) -> dist-live/; tests
node tools/contrast.mjs                 # WCAG contrast check
node tools/make-illustrations.mjs && node build.mjs   # regenerate sample images
```
Windows: `cd parawnews; python -m http.server 8080 -d dist; start http://localhost:8080`.

Admin panel:
```bash
cd admin
node build.mjs                          # Node >= 22, regenerates admin/dist
python -m http.server 8081 -d dist      # http://localhost:8081 (pick a sample account; demo role switcher in the yellow bar)
npm test                                # node:test unit tests
npm run test:browser                    # browser tests (needs global playwright + chromium + axe-core; NODE_PATH = global node_modules)
npm run build:api && npm run serve:api  # the panel with the real Admin API (start backend/ first), http://localhost:8081
npm install && npm run client           # after a change of contracts/openapi.yaml
npm install && npm run vendor           # ONLY to change TipTap/DOMPurify versions (rebuilds src/vendor/editor-vendor.js)
npx @redocly/cli@1 lint ../contracts/openapi.yaml --config ../contracts/redocly.yaml
```
Back end (.NET 10 SDK):
```bash
cd backend
dotnet test
dotnet run --project src/ParawNews.Admin.Api    # http://localhost:5080/health, sample accounts, any password   (Public.Api: 5090)
dotnet run --project src/ParawNews.Admin.Api --launch-profile shared    # both APIs on backend/.data/parawnews.db; Admin first, then Public.Api
```
Tests on SQL Server: set `PARAWNEWS_TEST_SQLSERVER` (and `PARAWNEWS_TEST_BACKUPS`), see `backend/README.md`; works with the Docker image `mcr.microsoft.com/mssql/server:2025-latest`.

Always rebuild and commit `dist/` together with `src/` changes (a rebuild of an unchanged `src/` produces no diff).

## 6. Workflow for future changes

1. Read this file, then only the files the change touches (use the map in §2).
2. Edit `src/` (and docs if behaviour/tokens change), run `node build.mjs`, check the page in EN, DE and FA (RTL) at 360 px and desktop.
3. Update: §3 here if built/not-built changes, `parawnews/CHANGELOG.md`, `admin/CHANGELOG.md` or `backend/CHANGELOG.md` (detail + why, bump version in `package.json` for releases), and the Feature log below (one line).

## Feature log

Newest first. One line per feature/change: `date · version · what · where`. Details go in `parawnews/CHANGELOG.md`.

- 2026-12-25 · backend v0.5.0 · Tests never use the database from a developer's user secrets · `backend/tests/{NoLocalDatabase.cs,Directory.Build.props}`, `admin/test/browser/real-api.test.mjs`
- 2026-12-25 · backend v0.5.0 · Both APIs warn at the start when they are not connected to SQL Server · `backend/src/ParawNews.Data/DatabaseTarget.cs`
- 2026-12-25 · parawnews v0.2.1 · Live story addresses without a doubled "article-" · `parawnews/lib/live-content.mjs`
- 2026-12-25 · backend v0.5.0, admin v0.13.1 · First run on a Windows PC with SQL Server Express, local setup guide, user secrets for the Public API, local web servers bound to 127.0.0.1 · `backend/docs/LOCAL-SETUP.md`, `backend/src/ParawNews.Public.Api/`, `admin/package.json`
- 2026-12-23 · backend v0.4.0 · SQL Server with migration and accounts, encryption of confidential sources and staff addresses, maintenance tool with encrypted backup, logs and health, threat model; contract 0.13.0 · `backend/{database,docs/THREAT-MODEL.md,src/ParawNews.Maintenance,src/ParawNews.Data,tests/ParawNews.SqlServer.Tests}`
- 2026-12-23 · admin v0.13.0 · Confidential sources closed until opened, with audit entry · `admin/src/js/{screens/article-edit.js,screens/article-corrections.js,domain/article-rules.js,api/*}`
- 2026-12-23 · backend v0.3.0, parawnews v0.2.0 · Public API with only published, approved content; public site built from it; shared development database; contract 0.12.0 · `backend/src/ParawNews.Public.Api/`, `backend/src/ParawNews.Data/Repositories/PublishedContent.cs`, `parawnews/{build-live.mjs,lib,test}`
- 2026-12-23 · admin v0.12.0 · One correction note per changed language · `admin/src/js/{domain/corrections.js,screens/article-corrections.js,api/*}`
- 2026-12-23 · backend v0.2.0 · Admin API: all admin operations, sign-in with Microsoft (OpenID Connect) or development accounts, policies, sanitiser, hardening, 181 tests · `backend/src/ParawNews.Admin.Api/`, `backend/tests/ParawNews.Admin.Api.Tests/`
- 2026-12-23 · admin v0.11.0 · Corrections approved by a second person, EN/DE reopened when Persian changes, generated client + build for the real API; contract 0.11.0 · `admin/src/js/{domain/corrections.js,screens/article-corrections.js,api/*}`, `contracts/openapi.yaml`
- 2026-12-23 · backend v0.1.0 · Back end phase 1: shared core with all domain rules, EF Core model, seed, two API hosts, 99 tests; contract 0.10.1 (was invalid YAML) · `backend/`, `contracts/openapi.yaml`
- 2026-12-20 · admin v0.10.0 · Dynamic roles + fixed permission list, direct grants with reason/expiry, effective permissions, invite-only users, grants report, Google sign-in "Not connected yet", demo journalist · `admin/src/js/{config/permissions.js,domain/access.js,screens/users.js,api/*}`, `contracts/`
- 2026-12-20 · admin v0.9.0 · Dynamic locations: add/edit/reorder/deactivate places with FA/EN/DE names, region and lat/long; pickers + list filter · `admin/src/js/{domain/places.js,screens/sections.js,api/*}`, `contracts/`
- 2026-12-19 · admin v0.8.0 · Categories with nested subcategories (3 levels) + dynamic content types (News/Article/Report + own), editor type selector, list type filter · `admin/src/js/{domain/taxonomy.js,screens/sections.js,api/*}`, `contracts/`
- 2026-12-12 · admin (unreleased) · Persian administrator role label "مدیر سامانه" -> "تیم فنی" · `admin/src/js/{i18n/fa.js,api/seed.js}`
- 2026-12-12 · admin v0.7.0 · Resize images in the editor (drag handle + keyboard size buttons), `data-width` on figures, public CSS shows the size · `admin/src/js/{editor/nodes.js,domain/figure.js,screens/article-edit.js}`, `shared/sanitize-policy.json`, `parawnews/src/assets/css/06-pages.css`
- 2026-12-12 · admin v0.6.0 · Admin panel phase 6: hardening (recovery copies, sign-out flush, idle sign-out, confidential-source redaction, error handling), e2e + accessibility tests, security/accessibility/acceptance docs · `admin/src/js/{editor/recovery.js,main.js}`, `admin/test/browser/{e2e,a11y}.test.mjs`, `admin/docs/`, `contracts/`
- 2026-12-12 · admin v0.5.0 · Admin panel phase 5: breaking lane (chief confirm, withdraw, ticker rules), media library, sections, users, preview with public templates (`articleView`, public dist byte-identical) · `admin/src/js/{screens,domain,preview}`, `admin/src/preview.html`, `parawnews/src/templates/pages.mjs`, `contracts/`
- 2026-12-12 · admin v0.4.0 · Admin panel phase 4: language tabs, side-by-side translation screen, per-language approval by native reviewers, publish languages later · `admin/src/js/screens/article-languages.js`, `admin/src/js/domain/workflow.js`, `contracts/`
- 2026-12-12 · admin v0.3.0 · Admin panel phase 3: workflow actions + dialogs, four-eyes, corrections, version view/restore, audit filters; fixed source-label loss on save · `admin/src/js/domain/workflow.js`, `admin/src/js/screens/article-workflow.js`, `contracts/`
- 2026-12-12 · admin v0.2.0 · Admin panel phase 2: articles list, new article, TipTap editor (paste clean-up, sanitiser, autosave + recovery, submit for review), vendor bundle · `admin/src/js/{editor,domain,screens}`, `admin/src/vendor`
- 2026-12-12 · admin v0.1.0 · Admin panel phase 1: admin/ folder, shared/ tokens+fonts (public dist byte-identical), OpenAPI contract, mock adapter, roles, feature flags, login, dashboard, settings/audit · `admin/`, `shared/`, `contracts/`
- 2026-12-12 · — · Added this CLAUDE.md (project context, file map, conventions) · `CLAUDE.md`
- 2026-11-12 · v0.1.1 · 19 hand-crafted SVG story illustrations replace abstract placeholders · `tools/make-illustrations.mjs`, `src/assets/img/samples/`
- 2026-11-12 · v0.1.0 · First prototype: all pages ×3 languages, homepage A+B, SVG map, design system, docs · whole repo
