# Admin panel changelog

Every decision, newest first, with the reason. Details of the architecture: [ADR 0001](docs/adr/0001-structure-contract-flags.md).

## v0.13.1 – 2026-12-25: the local web server answers only on this PC

- **`npm run serve` and `npm run serve:api` use `--bind 127.0.0.1`.** *Why:* the local sign-in accepts any password, and Python's web server is otherwise open to every
  device in the same network.

## v0.13.0 – 2026-12-23: confidential sources are opened on purpose

- **The panel only says that a story has confidential sources.** What they say appears after "Show confidential sources", in the editor and in the comparison of a
  correction, and every time is written to the audit log (`source.view`). *Why:* an open editor used to show a source to everybody looking at the screen, and nobody
  could find out later who had read it.
- **A save that did not open a source keeps it as it is** and sends only its id. A confidential source that is made public takes over nothing that was stored.
- The comparison of a correction cannot tell whether a closed source changed, so it says so and offers to open both sides. That writes two entries.
- Contract 0.13.0: new operation `showConfidentialSources`; `label` is missing in answers for a confidential source.
- *Fixed:* after a save, a new source could be sent once more as if it were new.
- *Tests:* 172 unit and 53 browser tests.

## v0.12.0 – 2026-12-23: one correction note per language

- **A correction asks for a note in every language whose text changes**, and readers see it only there. When only shared details change (sources,
  pictures), every public language needs one. *Why:* a Persian note used to appear under an English story that had not changed.
- Restoring an old version of a published story asks for the same notes. The preview shows only corrections of the chosen language.
- Browser data moves from schema 5 to 6: an old note is kept for every language that was public.
- The build also copies `site.json` of the public site for the preview.
- *Tests:* 170 unit and 52 browser tests. `real-api` now runs both APIs and follows a story from the panel to the built public site and off it again.

## v0.11.0 – 2026-12-23: corrections need a second person, connection to the Admin API

### Changed rules (Fardin's answers, 2026-12-23)
- **A correction of a published story waits for a second person** ([ADR 0008](docs/adr/0008-corrections-second-person.md)). One person
  writes it with a public note; any other editor or the chief editor compares before and after, then approves it or sends it back. Readers keep
  the old text until then, and the story is read-only meanwhile. The author can withdraw it. No exception for the chief editor.
  The Editor role gains `correction.approve`. *Why:* with a chief-only rule nobody could approve the chief's own corrections.
- **Changed Persian text reopens English and German.** Approved languages that are not public yet go back to review. Public ones stay
  public, are marked "needs checking", and a native reviewer confirms or corrects them.
- **Persian text is approved only by someone with Persian as a review language**, like the other two languages.
- Each role says whether it needs two-factor sign-in (stored, shown in the Roles tab; enforced by the Admin API).

### Connection to the Admin API (`backend/`)
- `npm run build:api` builds the panel for the real API into `dist-api/` (not committed). The build only fills in the address; no screen
  is different. `dist/` stays the demo with the mock.
- The list of operations is generated from `contracts/openapi.yaml` (`npm run client`); `http-adapter.js` only sends requests. *Why:* the
  hand-written adapter had already missed operations. A test fails when the generated file is older than the contract.
- Login: with the API on this computer an email form for sample accounts, otherwise the button "Sign in with Microsoft" (chosen on 2026-12-23; the disabled button of the demo changed from Google to Microsoft too). A refused
  sign-in is explained.
- Images in story text must have a path of the media library, no other address, as on the server.

- The panel tells the server at least every five minutes that somebody is working, because the server now ends unused sessions after 40 minutes.

### Fixed
- Leaving the language screen while it was still loading caused an error in the background.
- When the server cannot be reached at the start, the login page says so instead of staying empty.
- The mock no longer writes an invited person's address into the audit log.

### Contract 0.11.0
- New: `startSignIn`, `listPeople` (without addresses), `proposeCorrection`, `getCorrection`, `transitionCorrection`, `requiresTwoFactor`
  on roles, `pendingCorrection` and `needsCheck` on stories. A published story can no longer be changed with `saveTranslation`.
- Browser data moves from schema 4 to 5; demo work is kept.

### Tests
168 unit and 52 browser tests pass. Four browser tests run the panel against the real Admin API. The accessibility check
finds nothing on any screen or dialog (Persian and English, 360 and 1366 px).

## Contract 0.10.1 – 2026-12-23 (no change to the panel)

- `contracts/openapi.yaml` was invalid YAML since v0.10.0 (two wrongly indented lines); fixed, together with texts that still
  named old permissions. The panel's tests read the file as text, so they did not notice; a back-end test now parses it.
- The contract says that approving the Persian text needs a native Persian reviewer (`not_native_reviewer`). The back end does this;
  the mock does not yet. Other differences: `backend/docs/OPEN-QUESTIONS.md`.

## v0.10.0 – 2026-12-20: dynamic roles, permissions and user access (addendum v4)

### Decisions
- **One fixed permission list** (27 codes, 7 areas: Articles, Translation, Breaking news, Media, Structure, Users and
  security, Audit) in `config/permissions.js`, with FA/EN/DE names and a `dangerous` flag; the contract's
  `PermissionCode` enum is the same list (unit test). Administrators combine permissions into roles; they cannot invent
  new ones. *Why:* Elena; one list for front end and .NET back end.
- **The proposed list plus four codes** (Fardin chose this): `correction.approve`, `workflow.override`,
  `breaking.withdraw`, `source.confidential.view`. *Why:* without them four v3 rules would disappear (chief approves
  corrections, chief four-eyes override, editors take items off the ticker, administrators do not see confidential
  sources). Old codes folded in: dashboard, own stories, media library and version history are open to every signed-in
  user; moving a story and restoring a version need `article.edit.any`; send back is `article.review`; bringing back an
  unpublished story is `article.unpublish`; flagging breaking news needs edit rights on the story; settings are
  `role.manage`; `record.hardDelete` → `article.delete.hard`; `section/contentType/place.manage` →
  `category/contenttype/location.manage`.
- **Roles are data**: seed roles Reporter, Editor, Chief editor, Administrator (same permissions as v0.9.0) plus roles
  the administrator creates (names FA/EN/DE, description, permanent id = slug). Each person has exactly **one role**.
  Roles are never deleted; a role that active or invited people have, and the Administrator role, cannot be deactivated.
- **Editing a role's permissions** opens "This changes permissions for N users" with what is added and removed and a
  required reason. Name-only edits save directly.
- **Dangerous permissions** `user.manage`, `role.manage`, `article.delete.hard`: Administrator role only (always kept),
  never for another role, never granted directly. Shown, but locked with an explanation. The rules drop them outside the
  Administrator role even if stored data contained them.
- **Direct permissions** per person: reason required, optional end date (end of that day, Tehran time; at most one
  year), shown apart from role permissions; removal needs a reason and keeps the record (who, when, why). Expired grants
  show as expired and stop counting at once. A permission the role already gives cannot be granted again.
- **Effective permissions = role + active direct grants**, computed by the server (the mock, on every call), returned in
  `user.permissions` and `GET /me/permissions`. Screens, buttons and menu items ask one helper: `can('code')` in
  `state.js`. *Never security:* real enforcement is server-side, not built yet (`serverPermissions`).
- **Invite-only access**: "Invite user" (email required, unique, stored lowercase; names; role). Status **invited →
  active** at the first sign-in → **deactivated** (reason; access stops at once, also an open session). Reactivation
  returns to active (or invited if never signed in). Role changes need a reason. The last **active** administrator can
  never be deactivated or lose the role. No delete, no self-registration.
- **Screens** (menu item renamed "Users and roles", the menu does not grow): tabs **Users** (list: name, email, role,
  status, has direct permissions; filters role / status / direct; search), **Roles**, **Direct grants** (report for
  regular review: person, permission, reason, end date, who granted it; filter by state and permission) and a
  **profile** page per person (account, role, "From role" locked, "Direct permissions" checklist, grant history,
  "Effective permissions"). The old account dialog is gone.
- **Login**: "Sign in with Google" visible, disabled, "Not connected yet" (new provider-neutral flag `externalSignIn`;
  the identity provider is still open), "Only invited accounts can sign in", and a display-only note that two-factor
  authentication is required for editors, chief editor and administrators (flag `twoFactorAuth`).
- **Demo**: new sample account **Kian** (reporter + direct `media.manage` for 30 days, "covering the photo desk"); he sees
  Archive / Restore in the media library, which a normal reporter does not. The role switcher lists one account per role
  plus accounts with direct permissions ("Reporter +1 direct · Kian"). Arash has an expired grant for the report.
- **Audit**: `user.invite`, `user.firstSignIn`, `user.role`, `user.deactivate`, `user.activate`, `role.create`,
  `role.update` (with added / removed / affected users), `role.activate`, `role.deactivate`, `permission.grant`,
  `permission.revoke`, each with who, when and the reason; new filter groups in the audit screen.
- **Contract** (OpenAPI 0.10.0): `listPermissions`, `createRole`, `updateRole` (`PATCH /roles/{id}`), `inviteUser`
  (replaces `createUser`), `listUserGrants`, `addPermissionGrant`, `removePermissionGrant`
  (`POST …/permission-grants/{id}/removal`), `listPermissionGrants` (report), `getMyPermissions` (`GET /me/permissions`);
  schemas `Permission`, `PermissionCode`, `PermissionArea`, `Role`, `RoleInput`, `RolePatch`, `UserStatus`,
  `UserPermissionGrant`, `GrantInput`, `MyPermissions`; `User.roleId` + `status`; `RoleId` is now a slug pattern;
  `x-permission` values renamed to the fixed list.
- **Media**: editing alt text / caption / credit is allowed with `media.upload` or `media.manage` (before: upload only),
  so a "manage the library" permission really manages it.
- **Browser data migrated** schema 3 → 4 (`role` → `roleId`, status, roles, grants, Kian); nothing is wiped.
- Rules in `domain/access.js` (new) and `domain/accounts.js` (pure; screen and mock). ADR 0007.
- Windows fixes: `build.mjs` and the i18n test resolved paths with `URL.pathname` (gave `C:\C:\…` on Windows); now `fileURLToPath`. The contract test tolerates CRLF line endings.
- Verified: 154 unit tests pass (`npm test`). Browser tests (new `test/browser/access.test.mjs`, a11y PLAN extended) are written but not run yet on this machine (Playwright + axe-core not installed). Checked by hand in a browser: direct grant with reason, role edit confirmation ("3 users"), grants report, audit entries, Kian sees Archive and Neda does not, Persian + English, 375 px without sideways scroll, no console errors.

## v0.9.0 – 2026-12-20: dynamic locations

### Decisions
- **Locations are managed like categories.** New third tab **"Locations"** in the menu item, renamed
  **"Categories, types & locations"**. *Why:* Fardin asked to add any location he needs instead of the six fixed
  sample places, "exactly same as category".
- **Each location has:** a name in **Persian, English and German (all required)**, an optional **region / country**
  per language (shown next to the name in pickers: "Kermanshah (Iran)"), a **slug** (filled in from the English name,
  the slug at creation becomes the permanent id) and **latitude + longitude** (decimal degrees, -90..90 / -180..180,
  stored with at most 6 decimals). Persian digits and a decimal comma are accepted when typing. *Why:* locations feed
  the public map, so coordinates are required; region avoids confusion between places with the same name.
- **Flat list, no nesting.** Region is a text label, not a parent location. *Why:* the map needs points, and the
  stories-by-place pages work per point; a province/country tree can come later if Hedi wants it (OPEN-QUESTIONS 25).
- **Create, rename, fix coordinates, reorder (up/down), (de)activate; never delete.** Same rules as categories: an
  inactive location cannot be chosen for stories, stories that have it keep it; the last active location cannot be
  switched off (409 `last_active`). Audit `place.create|update|reorder|activate|deactivate`.
- **Editing a location updates every story that uses it** (stories keep a copy of name + coordinates for the map;
  the copy is refreshed). The dialog says how many stories that affects. *Why:* fixing a wrong coordinate should move
  all its stories on the map, not only new ones.
- **Who manages: chief editor and administrator** (new `place.manage`). Editors see the tab read-only.
- **Story location is classification**, like category and type: editors may change it at any status, **no correction
  note** on published stories (before v0.9.0 a place change on a published story needed one).
- **Pickers:** new story + editor show only active locations (plus the story's current one, marked inactive), in the
  chosen order, with region. **Articles list:** new "Place on the map" filter (`?place=`).
- **Sample map position:** the dialog says whether the point is inside the current sample SVG map. The server stores
  `x`/`y` (percent on the sample map, fitted exactly to the six seed places) or `null` when outside. *Why:* the public
  prototype map is a fixed SVG; the real map library (SPEC §9) will replace this and show any point.
- **Preview** takes location names from the panel, so new locations show in the preview. Public site output unchanged.
- **Browser data migrated** schema 2 → 3 (places get slug/active/order/revision); nothing is wiped.
- **Contract:** `listPlaces` (now in the contract, was mock-only), `createPlace`, `updatePlace` (`PATCH /places/{id}`),
  `reorderPlaces` (`PUT /place-order`); `Place`, `PlaceInput`, `PlacePatch`, `PlaceId`; `place` filter on
  `listArticles`; `place` audit entity. Redocly lint passes.
- Rules in `domain/places.js` (pure; reuses `validateTermInput` from `domain/taxonomy.js`). Tests: 135 unit (+9),
  43 browser (+1; axe sweep covers the Locations tab and dialogs).

## v0.8.0 – 2026-12-19: categories with subcategories + dynamic content types

### Decisions
- **Sections became an editable category tree.** The menu item "Sections" is now **"Categories & types"** (two tabs).
  Categories can have subcategories **up to three levels** (category › subcategory › sub-subcategory). Each has a name in
  **Persian, English and German (all required)**, a **slug** (lowercase Latin, digits, hyphens; filled in from the English
  name until edited) and a position. *Why:* Fardin asked to add and edit categories and subcategories. Three levels
  covers "Politics › Iran › Tehran" without turning pickers into a maze.
- **The slug at creation becomes the permanent id.** Renaming or changing the slug later keeps the id, so stories,
  filters and links don't break; only the web address changes.
- **Create, rename, move under another parent, reorder (up/down buttons) and (de)activate.** Moves are refused when they
  would create a loop or go deeper than three levels (the subtree moves along). Reordering uses buttons, not drag, so it
  works by keyboard (WCAG 2.5.7); focus stays on the button.
- **Nothing is deleted, only deactivated** (existing convention: no hard delete on screens). An inactive category and
  everything under it cannot be chosen for stories; stories that already have it keep it and may keep it when edited.
  The last active top-level category / the last active content type cannot be switched off (409 `last_active`).
- **Who manages them: chief editor and administrator** (`section.manage` changed from administrator-only to
  chief + admin; new `contentType.manage`, same roles). Editors see both tabs read-only. *Why:* categories are an
  editorial decision; the coordinator brief suggested chief/admin. Easy to change in `config/permissions.js`.
- **Content types are a list you can grow.** Seeded **News (خبر / Nachricht), Article (مقاله / Artikel), Report
  (گزارش / Bericht)**; chief/admin add more (e.g. Interview), rename, reorder, (de)activate. Every story has exactly one
  type (`typeId`); new stories default to the first active type (News).
- **Editor:** new "Content type" box above the categories; category pickers show the full path ("Politics › Iran").
  **New story** form asks for the type first. **Articles list:** "Type" filter + column; the category filter now
  **includes subcategories**. Changing a story's type or category is classification, not text: allowed for editors at any
  status without a correction note (same rule as moving sections); audit `article.changeType`.
- **Sample data:** two subcategories under Politics (Iran, Germany); a few stories typed Report/Article. Browser data from
  v0.7 is **migrated** (schema 1 → 2), not wiped, so demo work kept in the browser survives.
- **Preview:** the public sample data knows only the six sections, so the preview tag shows the panel's category path for
  subcategories and new categories. Public site output is unchanged.
- **Contract:** `createSection`, `reorderSections` (`PUT /section-order`), `listContentTypes`, `createContentType`,
  `updateContentType`, `reorderContentTypes` (`PUT /content-type-order`); `SectionPatch` gets `slug` + `parentId`;
  `SectionId` is now a slug pattern instead of a fixed list; `typeId` on articles; `type` filter on `listArticles`;
  `contentType` audit entity. Redocly lint passes.
- Rules in `domain/taxonomy.js` (pure, used by the screen and the mock). Tests: 126 unit (+13), 42 browser (+3; axe sweep
  covers the new screens and dialogs, FA/EN, 360 px + desktop, 0 violations).

## Unreleased – 2026-12-12: Persian name of the administrator role
- Persian label "مدیر سامانه" renamed to **"تیم فنی"** (role name, sample account name, sections hint, last-admin
  error, reworded to "دست‌کم یک عضو فعال تیم فنی باید بماند."). *Why:* Fardin's request. English/German unchanged.

## v0.7.0 – 2026-12-12: resize images in the editor

### Decisions
- **Images can be resized after inserting them.** Select the image (click it, or move onto it with the arrow keys),
  then drag the corner handle, or use the new toolbar buttons "smaller" (−), "larger" (+) and "full width" (100%).
  The buttons step through 25 / 50 / 75 / 100 %; dragging gives 5 % steps between 20 % and 100 %. A badge on the
  image shows the current size; the buttons announce it to screen readers. Undo/redo works. *Why:* Fardin asked to
  adjust the size of an image in the text box; keyboard buttons keep it usable without a mouse (WCAG 2.5.7 Dragging).
- **Width is a percent of the text column, stored as `data-width="N"` on `<figure>`** (no attribute = full width).
  *Why:* the CSP forbids inline styles, and a percent works at every screen width; pixel sizes would break on phones.
- **Only 20–95 in steps of 5 is allowed** (`shared/sanitize-policy.json` + a check in `editor/sanitize.js`).
  *Why:* a closed list means the style sheets have a rule for every value and nothing else can get through.
- **The public site respects the size** (`parawnews/src/assets/css/06-pages.css`: same values, centred) from 600 px up;
  **on phones images stay full width** so they don't become tiny. The preview uses the public style sheet, so it shows
  the same result. Free TipTap only (own node view, no Pro extension, no new dependency).
- Test fix: the "Mixed Persian/English" browser test clicked the toolbar and typed at once; under load the text could
  land in the Sources box (this also happened on v0.6.0). The test now clicks into the new line before typing.
- Tests: `test/figure.test.mjs` (4 unit tests: steps, presets, drag maths, policy and both style sheets agree) and a
  browser test (keyboard, drag, undo/redo, save, reload, preview desktop + phone). 113 unit + 39 browser tests pass.

## v0.6.0 – 2026-12-12: phase 6, hardening, end-to-end + accessibility tests, security notes

Architecture: [ADR 0006](docs/adr/0006-hardening-tests-handover.md). First complete version of the panel front end.

### Decisions
- **Unsaved-text recovery copies belong to one person** (key includes the user id) and **never contain confidential
  sources**. *Why:* newsroom computers are shared; before, a second account was offered the first person's text.
- **Signing out saves first, then deletes your recovery copies.** If the save fails (for example a correction still needs
  its note), signing out stops and says why; the demo role switcher behaves the same. *Why:* the last edits were lost.
- **Idle sign-out after 30 minutes** without input; open work is saved first; the login page says why.
- **Confidential sources only for editors, the chief editor and the story's author** (new permission
  `source.confidential.view`); administrators no longer receive them (also not in version snapshots). *Why:* brief:
  sources are sensitive; administrators manage accounts, not stories.
- **Errors are never silent:** a global handler shows a message (or returns to sign-in when the session ended); a full
  browser storage answers "storage full, change not kept"; the sign-in button cannot be pressed twice.
- **API client ready for the real back end:** anti-CSRF header on every change, 15-second timeout ("server could not
  be reached"), no caching, no redirects. Developer flag overrides apply only to the mock.
- **Phones keep the "Not connected yet" bell** in the top bar (icon only) instead of hiding it. *Why:* Hedi's rule.

### Fixed
- Login page scrolled sideways on phones (long "Not connected yet" buttons now wrap).
- Opening the same story twice quickly could leave a console error (stale editor render).
- The "Signed out" notice could be cleared by a second render of the login page.
- Removed a leftover from phase 5 in crash recovery (old breaking check box).

### Tests and docs
- 5 new unit tests (`hardening`), 12 new browser tests: `e2e` (full newsroom journey across four roles mapped to the
  acceptance criteria, menus per role, every "Not connected yet" control, sign-out, idle sign-out, confidential
  sources, no request to any other host) and `a11y` (axe-core on 148 views + keyboard-only test).
- New: `docs/SECURITY.md`, `docs/ACCESSIBILITY.md`, `docs/ACCEPTANCE.md`, ADR 0006. LICENSES lists axe-core.

## v0.5.0 – 2026-12-12: phase 5, breaking lane, media library, sections, users, preview

Architecture: [ADR 0005](docs/adr/0005-breaking-media-admin-preview.md).

### Decisions
- **Breaking-news box in the editor:** flag + ticker text (Persian required, English/German optional, 90 characters),
  saved on its own, no correction note needed on a published story. *Why:* fast lane; ticker text is not story text.
- **Chief editor confirms** after checking text, time and sources (check box). Preconditions: Persian ticker text and a
  public source. Changing the ticker text resets the confirmation. *Why:* brief: nothing in the ticker without Maria.
- **"Remove from ticker"** (editors + chief, reason, audit) instead of unticking a confirmed item; the story stays.
- **The ticker shows an item only when it is confirmed and the story is live in that language** (with ticker text in
  that language). Dashboard shows "Waiting for chief editor / Confirmed, shows once published / In the ticker" and a
  "Check and confirm" link for the chief.
- **Media library screen:** grid, search, archived view, details with alt text / caption per language + credit;
  archive and restore, never delete. Administrators can archive but not edit text; reporters edit text but not archive.
- **Upload checks in the browser** (type by file content, size <= 10 MB, width >= 800 px, Persian alt + caption +
  credit) with a local preview; saving stops at "Not connected yet" (`fileStorage`) and says the image was not saved.
- **Sections screen:** six sections, published / taken off / in-progress counts linking to the filtered list; only the
  administrator activates or deactivates (confirm dialog). Inactive sections cannot be chosen for new stories.
- **Users screen (administrator):** filters, create account (no invitation email: "Not connected yet"), change role,
  review languages, deactivate/reactivate. You cannot change your own role or deactivate yourself; the last active
  administrator stays. No delete on the screen; hard delete exists only as an administrator API call with a reason.
- **Preview** from the Persian editor and the language screens: the public site's own templates and CSS in a frame,
  desktop or phone, Persian / English / German with the right direction; public sources only, hidden byline stays
  hidden; pending edits are saved first. Public site output is unchanged (byte-identical).
- **Fixed:** clicking Save while an autosave was running did nothing; it now saves right after. The editor bar no
  longer slides under the top bar when the page scrolls.

### Verified
- `npm test`: 104 unit tests (adds breaking rules + mock, media rules + mock, accounts/sections/hard delete, preview
  mapping + public byte identity).
- `npm run test:browser`: 26 browser tests (adds 6: breaking flag → chief confirm → withdraw, published-story flag,
  media edit/archive/upload checks, sections, users, preview language + phone width).
- axe-core: 0 violations and no sideways page scroll on 68 views (breaking box + dialogs, dashboard, media + dialogs,
  sections, users + dialogs, preview; Persian and English; 360 px and 1366 px). Redocly lint: valid.

## v0.4.0 – 2026-12-12: phase 4, language versions and per-language approval

Architecture: [ADR 0004](docs/adr/0004-language-versions.md).

### Decisions
- **Language tabs are links** (Persian source, English, German) on the Persian editor and the language screen, each
  with its own status chip and a "Live" mark. *Why:* each language has its own status and approval (brief).
- **Side-by-side language screen** `#/articles/<id>/lang/<en|de>`: Persian original read-only next to the translation
  on wide screens; on phones the original starts folded. *Why:* reviewers compare sentence by sentence.
- **Per-language workflow:** Request review → Approve (native reviewer, with a "I compared it with the Persian
  original" confirmation) or Send back (comment). The person who last edited a translation cannot approve it (chief
  can override). *Why:* human, native approval before publishing; no self-approval.
- **"Pasted from a translation tool"** checkbox records the origin and shows a warning; still needs normal approval.
- **Translations have key points + body; source names are translated in a small form** (sources are set once in
  Persian). Confidential sources are never translated.
- **"Publish languages…"** adds a language approved after the story went live. Only live languages need a correction
  note; a live language cannot be sent back. *Why:* adding a German version later is not a correction.
- **Dashboard:** the review list links each waiting language straight to its side-by-side screen.
- **Translate from Persian** stays visible, disabled, "Not connected yet" (flag `aiTranslation`).
- Audit log: translation entries link to their language screen; filtering by story id includes its languages.
- Demo data: texts awaiting review get a sample body.

### Verified
- `npm test`: 82 unit tests (adds per-language rules, codes, live languages, full mock paths).
- `npm run test:browser`: 20 browser tests (adds 5: tabs + side by side + disabled Translate, write/request/approve
  with four-eyes and confirmation, native-reviewer limits + send back, publish languages later + live correction,
  translation autosave + recovery).
- axe-core: 0 violations on the language screens (draft, awaiting review, live/correction, dialogs), Persian editor,
  dashboard, audit; Persian and English; 360 px and 1366 px. No horizontal page scroll, no console errors.

## v0.3.0 – 2026-12-12: phase 3, workflow, corrections, versions, audit filters

Architecture: [ADR 0003](docs/adr/0003-workflow-corrections-versions.md).

### Decisions
- **One transition table** in `src/js/domain/workflow.js`, used by the editor (which buttons to show) and by the mock
  (what to refuse). *Why:* UI and server rules cannot drift; the .NET back end ports one table.
- **Workflow actions in the editor bar:** Approve, Send back (comment required), Schedule (native date-time field plus
  a Jalali preview), Cancel schedule, Publish (choose approved languages, Persian locked on), Unpublish (reason
  required), Back to draft. Dialogs validate before calling the server; server errors land in the same field.
- **Four-eyes rule:** you cannot approve your own story; the chief can override. *Why:* basic newsroom control.
- **`unschedule` action added** to the contract. *Why:* moving a time should not need a send-back to the reporter.
- **Editing approved Persian text sends the story back to review** (schedule cleared, audit `article.reopened`), with
  a warning on approved stories before you type. *Why:* what is published must be what was approved.
- **Corrections on published stories:** no autosave; "Save correction…" asks for a public note (≥ 10 chars), goes
  live at once, appears in the "Corrections (n)" list and as "corrected on", writes a `correction` version and an
  audit entry. Chief approval of corrections is not enforced yet (open question 8).
- **Version history with view + restore:** the side panel lists versions (newest first, refreshed after each save);
  "View" shows the sanitised snapshot; "Restore" copies it into a new version (never deletes history) and keeps the
  status; on a published story it needs a correction note.
- **Unpublished stories show the reason**; "Back to draft" reopens them for editing.
- **Scheduling is stored but auto-publish is "Not connected yet"** (needs the back-end scheduler), labelled next to
  the scheduled time.
- **Audit log filters:** person, action (grouped: article, translation, version, session, or one action), story id,
  date range (local days → UTC), with result count and paging; filters live in the URL.
- **Demo data:** approved demo stories without their own body get a sample body so readiness checks pass.

### Fixes found while testing
- Saving from the Persian editor dropped the English and German labels of public sources (and made a needless
  version on every autosave). Labels are now merged per language; the rule is in the contract.
- A screen that was still loading could draw into a page you had already left (fast clicks after a workflow action).
  The router now discards stale screens and stops their timers.
- Version numbers and correction counts now use Persian digits in the Persian UI.

### Verified
- `npm test`: 75 unit tests (adds workflow table per role, four-eyes, input limits, full mock path, server refusals,
  corrections, version restore, audit filters, source-label merge).
- `npm run test:browser`: 15 browser tests (adds 8 workflow tests).
- axe-core: 0 violations on the editor in every status and in all six dialogs, audit log (plain + filtered),
  dashboard and list; Persian and English; 360 px and 1366 px. No horizontal page scroll, no console errors.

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
