# ADR 0006: Hardening, end-to-end and accessibility tests, handover docs

Status: accepted (phase 6, 2026-12-12)

## Context
Phase 6 of the brief: Playwright tests (RTL, paste, end-to-end), accessibility checklist, security notes, licence
list. The panel runs on a mock back end in the browser, so "hardening" means: no data loss, no leak of unpublished text
or confidential sources on shared newsroom computers, clean failure when something breaks, and a client that is ready
for the real .NET API's security model. A review of the phase 1–5 code found these gaps:

1. Crash-recovery copies of unsaved text were keyed by story only: a second account on the same computer was offered
   the first person's unsaved text (and could save it), and the copies stayed after signing out.
2. Recovery copies contained confidential source names and notes in plain `localStorage`.
3. Signing out (or switching the demo role) while an editor had unsaved changes lost the last edits: the save started
   after the session had ended.
4. Administrators received confidential sources with every story, although they manage accounts, not stories.
5. Errors in async click handlers failed silently; a full browser storage made saves fail with a generic message.
6. A stale editor render (the same story opened twice quickly) could crash with a console error.
7. The login page scrolled sideways on phones; the top-bar "Not connected yet" bell was hidden below 600 px (the brief:
   never hide an unfinished feature).
8. The HTTP adapter (future API) had no anti-CSRF header and no timeout.

## Decision
- **Recovery copies** (`editor/recovery.js`): key `pn.admin.recovery.<userId>.<storyId>[.<lang>]`, read only by the
  same user, **never contain confidential sources** (restore keeps the server's list), write failures (quota) ignored.
  Pre-0.6 copies without an owner are deleted at the next sign-out.
- **Sign-out sequence** (button, role switch, idle): ask the open screen to `flush()` (save now); if that fails, a manual
  sign-out **stops with a message** (e.g. a correction still needs its note) and the role switcher stays on the current
  user; otherwise sign out and **delete the user's recovery copies**. The idle sign-out goes ahead even if the save
  failed but keeps the copy (losing text is worse than a copy on the computer).
- **Idle sign-out after 30 minutes** without input (`APP_CONFIG.idleMinutes`), notice on the login page. Front-end
  courtesy for shared computers; the real session lifetime and idle timeout are server-side.
- **Confidential sources only for editors, the chief editor and the author** (new permission
  `source.confidential.view` + author rule, `canSeeConfidential`). The mock strips them from `getArticle` and version
  snapshots for everyone else; writes by such users keep the stored list. The editor hides the box. Contract updated.
- **Fail loudly, not silently:** global `unhandledrejection` handler (toast, or back to sign-in on 401); mock answers
  **507 `storage_full`** when browser storage is full (change not kept); login button cannot be double-submitted.
- **Stale renders** of the editors stop after the lazy editor import if the screen was replaced.
- **HTTP adapter:** `X-CSRF-Token` on every non-GET (from `getCsrfToken()`), 15 s timeout → `network` problem,
  `cache: 'no-store'`, `redirect: 'error'`. Feature-flag overrides from `localStorage` only in mock mode.
- **Layout fixes:** login card column `minmax(0, 1fr)` and wrapping "Not connected yet" block buttons; phones keep the
  bell icon-only with the tooltip opening towards the page.
- **Tests added:** `test/hardening.test.mjs` (5 unit tests), `test/browser/e2e.test.mjs` (7: full newsroom journey
  across four roles mapped to the acceptance criteria, role menus + blocked links, every "Not connected yet" control,
  sign-out + recovery, blocked sign-out, idle sign-out with a fake clock, no confidential sources for the
  administrator; plus "no request to any other host"), `test/browser/a11y.test.mjs` (axe sweep of 37 views × fa/en ×
  360/1366 px + keyboard-only test). axe-core is resolved like Playwright (global install), never shipped.
- **Docs:** `docs/SECURITY.md` (controls: built / simulated / server-side not built), `docs/ACCESSIBILITY.md`
  (WCAG 2.2 AA checklist), `docs/ACCEPTANCE.md` (each criterion → test), LICENSES updated.

## Consequences
- Signing out on a shared computer leaves no unsaved story text behind (unless the last save failed during an idle
  sign-out, where the copy is kept on purpose and offered only to the same person).
- An unsaved correction can block a manual sign-out; the message says what to do. Closing the tab still works (the
  browser's own "leave page?" prompt appears).
- Administrators can no longer read confidential sources in the panel; if Maria decides otherwise, add `A` to
  `source.confidential.view` (open question 20).
- The test suite needs Playwright, Chromium and axe-core for the browser part; without them those tests are skipped and
  the unit tests still run (the device without npm access reports them as skipped).
