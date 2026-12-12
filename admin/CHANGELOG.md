# Admin panel changelog

Every decision, newest first, with the reason. Details of the architecture: [ADR 0001](docs/adr/0001-structure-contract-flags.md).

## v0.2.0 – 2026-12-12: phase 2, articles list + editor

### Decisions
- **TipTap 3 open-source core only** (MIT: core, StarterKit, Placeholder; ProseMirror underneath). No Pro extensions,
  no collaboration, no cloud. *Why:* brief; mature RTL support via the `textDirection` option.
- **Vendored bundle** `src/vendor/editor-vendor.js` (esbuild, ~138 KB gzip), committed, lazy-loaded only on the editor
  route. *Why:* the local machine cannot reach the npm registry; the other screens stay light.
- **Key points and public sources are part of the writing surface** (custom nodes) but saved as structured fields.
  Key points = exactly 3 lines (schema-enforced; Enter moves to the next line). *Why:* reporters write them in flow,
  the public template and API need fields.
- **Confidential sources live only in the side panel**, never in the text, never in public output.
- **Images only from the media library** (pasted images are dropped; upload is "Not connected yet", needs file storage).
- **One sanitiser allow-list** (`shared/sanitize-policy.json`) used by DOMPurify on paste, on save and on load; the
  .NET back end must apply the same list server-side. Links: http(s)/mailto only, forced `rel="noopener noreferrer nofollow"`.
- **Paste clean-up keeps structure, drops styling**: paragraphs, h2/h3, bold/italic, lists (incl. Word's fake lists),
  links, direction; drops fonts, colours, sizes, classes, Office markup, tables (cell text kept), scripts, images.
  Text nodes are never rewritten, so ZWNJ (نیم‌فاصله) and «»،؛؟ survive.
- **Per-paragraph direction** (RTL/LTR buttons) for English quotes inside Persian text.
- **Autosave every 5 s** while there are changes, visible status line; autosave does not create a version, a manual
  Save does (with a diff summary). **Crash recovery**: every change is copied to this browser's localStorage until the
  server confirms; on reopen the editor offers Restore / Discard. A stale revision (412) stops autosave and says so.
- **Submit for review is wired now** (draft → in review, Persian → awaiting review) with a readiness checklist and an
  error summary; the full workflow (approve, send back, schedule, publish, unpublish) is phase 3.
- **Published stories open read-only** in the editor; editing them needs a correction (phase 3). Moving a story to
  another section (max two) works at any status for editors, from the list.
- **CSP stays strict**: TipTap's injected `<style>` is turned off (`injectCSS: false`) and its base CSS lives in
  `05-editor.css`.

### Built
- Articles list `#/articles`: search, filters (section, status, language status, author, date range), sort, pagination,
  filters in the URL (back button works), mobile card layout, "Change section" dialog.
- New article `#/articles/new` (section, optional second section, map place) → editor.
- Editor `#/articles/:id`: headline with counter, toolbar (undo/redo, H2/H3, paragraph, bold, italic, link, lists,
  quote, image from library, RTL/LTR), side panel (readiness, sections, place + coordinates, hide byline, breaking flag,
  deadline, lead image, confidential sources, language status + disabled Translate button, version history).
- Mock: `updateArticle`, `saveTranslation` (approved text edited → back to draft), `transitionArticle: submit`
  (422 with field errors), `listVersions`, `getVersion`. No-op saves do not bump the revision.

### Fixed
- English UI on phones scrolled sideways (app grid used `1fr` instead of `minmax(0, 1fr)`; demo role select too wide;
  brand name now visually hidden below 420 px). Persian hid the same overflow off-screen to the left.
- Typing after End in an empty Key points line jumped to the Sources box (Chromium + floated placeholder): placeholder
  is now absolutely positioned and a caret guard keeps the caret inside a line.

## v0.1.0 – 2026-12-12: phase 1, foundation

### Decisions (approved by Fardin)
- **Separate `admin/` folder** next to `parawnews/`, with `shared/` (tokens, fonts, sanitiser allow-list) and
  `contracts/` (OpenAPI) at the repo root; room for `backend/` later. *Why:* security boundary, public site stays
  zero-dependency, matches the planned Admin.Api / Publishing.Api split.
- **Tokens and fonts moved, not copied**, to `shared/`. Public `dist/` verified byte-identical after the move.
- **Vanilla JS screens, no UI framework.** TipTap (phase 2) is a library, not a framework.
- **Persian is the default UI language; English UI included.** All strings in `src/js/i18n/` (open question 3 still with Hedi/Maria).
- **Dates** stored as ISO UTC, shown with the Solar Hijri calendar in the Persian UI via `Intl` (no library; open question 7).

### Built
- `contracts/openapi.yaml` (OpenAPI 3.1): all ten entities, workflow transitions, per-language translation transitions,
  versions + restore, media, audit log, feature flags, public read endpoints for Publishing.Api. Lints clean.
- Mock adapter on localStorage implementing the contract: session (401), permissions (403), reporter scoping (404),
  validation (400), revisions (412), audit log, 501 for unfinished features. Seeded from the public sample stories
  plus 7 in-progress Persian stories (overdue, in review, scheduled, breaking awaiting confirmation, unpublished with
  reason, sent back with comment, approved with German awaiting review).
- Role/permission matrix with ownership and native-reviewer rules; menu limited to six items, filtered per role.
- Central feature flags + the single "Not connected yet" component (disabled, grey, tooltip, keyboard reachable).
- Login (design complete, mock auth, validation + error summary, sample accounts), app shell (top bar, menu drawer on
  mobile, language switch FA/EN), prototype bar (demo role switcher, server-side checks "Not connected yet", reset data).
- Dashboard / task board per role: editor and chief see "Waiting for my review", "Overdue", "Scheduled", "Breaking";
  reporters see their drafts, sent-back stories with the editor's comment, overdue, in review; administrators see
  recent activity. One primary button "New article". First-time dismissible hint.
- Settings: planned features table (administrator) and audit log with pagination (editor, chief, administrator).
- Strict CSP, escape-by-default templates, shared sanitiser allow-list.

### Verified
- 51 unit tests pass (`npm test`). axe-core 0 violations (FA/EN, 360 px and desktop). No horizontal scroll at 360 px.

### Not yet (later phases)
- Articles list and editor (2), workflow actions (3), language tabs (4), breaking lane, media, sections, users, preview (5),
  Playwright tests and final docs (6). Those menu items open a calm placeholder that names the phase.
