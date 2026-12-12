# Admin panel: acceptance criteria and where they are proven

From the brief (Definition of done + Acceptance criteria). "Unit" = `npm test` (node:test), "Browser" = `npm run
test:browser` (Playwright + Chromium; axe-core for the accessibility sweep). Status for v0.6.0, 2026-12-12.

| # | Criterion | Status | Proof |
|---|---|---|---|
| 1 | A reporter can write a Persian article with summary, images, sources, section and location, and submit it for review; autosave works | ✅ | Browser `e2e`: newsroom journey step 1 (Key points, lead image, public + confidential source, section, place with coordinates); `editor`: autosave without a version + crash recovery; Unit `editor-rules`, `mock-editor` |
| 2 | An editor can approve, send back with a comment, schedule, publish and unpublish (with reason) in the mock | ✅ | Browser `e2e` steps 2, 3, 4, 6; `workflow` (schedule refuses the past, cancel schedule, unpublish reason, back to draft); Unit `workflow` (transition table, preconditions) |
| 3 | Persian, English and German each have their own status and approval; nothing is publishable without approval | ✅ | Browser `e2e` step 3 (writer cannot approve own text; native reviewer approves), step 4 (German not started cannot be chosen); `languages`; Unit `translations`, `workflow` |
| 4 | The Translate button is visible, disabled, labelled "Not connected yet", with a tooltip; all other unfinished features follow the same rule via the central feature flags | ✅ | Browser `e2e`: every `[data-nc]` control on five screens is `aria-disabled`, labelled, with a tooltip; clicking Translate changes nothing; Unit `feature-flags`. Phones keep the top-bar bell (phase 6 fix) |
| 5 | Editing a published story forces a correction note and shows "corrected on <date>" | ✅ | Browser `e2e` step 5; `workflow` (no autosave in correction mode); the public template shows "Corrected on <date>" (sample `article-e1`), and the preview uses the same template |
| 6 | Breaking news shows in the ticker only after chief editor confirmation (mock) | ✅ | Browser `phase5` breaking lane; Unit `breaking` (`tickerItem`: confirmed AND live in that language) |
| 7 | Every action appears in the audit log; any version can be restored | ✅ | Browser `e2e` step 7 (11 action types for one story, audit screen filtered by story) and step 6 (version restore); `workflow` (audit filters, version view + restore) |
| 8 | Pasting from Word keeps paragraphs and links and drops messy styling; mixed Persian/English text displays correctly | ✅ | Browser `editor` (real Word + Google Docs fixtures, ZWNJ, Persian punctuation, mixed-direction paragraphs); Unit `editor-rules` |
| 9 | The role switcher shows each role seeing only its own screens and actions | ✅ | Browser `e2e`: menu per role + direct links to other screens answer "no access"; Unit `permissions` |
| 10 | First-time user can create and submit an article without help (usability check with Maria's team) | ⏳ | Needs people. Supports: one primary "New article" button, first-time hints, error summary with links, readiness checklist. To do with Maria's team |
| 11 | The OpenAPI contract exists and the mock adapter implements it | ✅ | `contracts/openapi.yaml` (Redocly lint: valid); Unit `mock-adapter` contract conformance (the mock exposes every Admin.Api operationId) |

## Definition of done

| Item | Status | Where |
|---|---|---|
| Code and automated tests pass (workflow, roles, feature flags; RTL and paste) | ✅ | 109 unit + 38 browser tests (see README "Verified in phase 6") |
| No secrets in the repo; dependencies and licences listed | ✅ | Pattern scan in phase 6 found none; [LICENSES.md](../LICENSES.md) |
| README: run locally, how the mock adapter works, how to enable a feature flag | ✅ | [README.md](../README.md) |
| Short ADR with the decisions (TipTap, contract, feature flags, security notes) | ✅ | [docs/adr/](adr/) 0001–0006, [SECURITY.md](SECURITY.md) |
| Editor: resize an inserted image (drag handle + keyboard buttons), public page shows the size | ✅ | `test/figure.test.mjs`, `test/browser/editor.test.mjs` "Image size" |
| Accessibility checklist completed | ✅ | [ACCESSIBILITY.md](ACCESSIBILITY.md) (open items: screen reader sessions, usability check) |

## Privacy check (brief: no tracking; unpublished text never leaves the system)

Browser `e2e`: during the whole newsroom journey (write, review, translate, publish, preview, correct, unpublish) the
panel makes **no request to any other host**.
