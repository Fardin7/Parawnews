# Admin panel: open questions and the defaults used meanwhile

From the brief ("do not guess; ask Hedi"). None blocks the first version. Each default is easy to change.

| # | Question | Owner | Default used now |
|---|---|---|---|
| 1 | TipTap licence check result | Priya | Core + free extensions are MIT (checked on npm, 2026-12-12); no Pro/Cloud extension will be used |
| 2 | Future translation provider: cost, privacy, where unpublished text is processed | Hedi, Elena | `aiTranslation` flag off; Translate button disabled "Not connected yet"; text never leaves the browser |
| 3 | Does the panel UI need English and German? | Hedi, Maria | Persian default + English; German can be added as `i18n/de.js` |
| 4 | Identity and login approach for the C# back end | Nadia, Elena | Built in v0.11.0: OpenID Connect + HttpOnly cookie in the Admin API; the provider is Microsoft (question 29) |
| 5 | How many editors at once; laptops vs phones | Maria | Desktop-first; dashboard and review usable at 360 px; optimistic concurrency (412) instead of locking |
| 6 | Who the native reviewers for English and German are | Maria | Modelled as `reviewLanguages` per user; demo: Lena (FA, DE, EN), Jonas (DE, EN), Maria (FA, EN) |
| 7 | Persian (Jalali) calendar for dates and pickers? | Maria, Lucas | Display in Jalali for the Persian UI via `Intl`; storage ISO UTC; scheduling uses the native date-time field (Gregorian) with a live Jalali preview underneath. A Jalali picker would need a library or custom widget: kept as is for v0.6 (accessible native field), decision with Maria + Lucas |
| 8 | Must the chief approve corrections before they go live? | Maria | **Answered (Fardin, 2026-12-23):** a second person must approve, any other editor or the chief; nobody approves their own (v0.11.0, ADR 0008) |
| 9 | Should restoring an unpublished story go back to draft or straight to review? | Maria | Back to draft (Persian approval is reset), so a person checks it again |
| 10 | May an editor publish a story they edited themselves? | Maria | Yes for publish/schedule; only *approve* has the four-eyes rule (chief can override) |
| 11 | May the person who last edited a translation approve it? | Maria | No (four-eyes); the chief can override. With only two German reviewers, one writes and the other approves |
| 12 | Must a pasted tool translation be marked, and does it need extra checks? | Hedi, Maria | Writer ticks "pasted from a translation tool"; the reviewer sees a warning and confirms a native check, like for every approval |
| 13 | Does the ticker show a confirmed item before the story is published? | Maria | No: the ticker shows it only when confirmed AND the story is live in that language, so it never links to a missing page |
| 14 | May the chief confirm a breaking item she flagged herself? | Maria | Yes (she is the final check); the audit log records both steps |
| 15 | Who may take an item off the ticker? | Maria | Editors and the chief, with a reason (fast safety action); confirming stays chief only |
| 16 | Upload limits: types, size, minimum width | Hedi, Lucas | JPEG / PNG / WebP, 10 MB, at least 800 px wide (`APP_CONFIG.media`); server re-checks and strips EXIF/GPS |
| 17 | What does the public site do with a deactivated section? | Hedi | Admin side: not selectable for new stories, existing stories keep it; public behaviour decided with the back end |
| 18 | When may an account be hard-deleted (e.g. data-protection request)? | Hedi, Nadia | Only by the administrator through the API with a reason; refused while the person has stories (deactivate instead) |
| 19 | How long may a panel session stay idle, and should it warn first? | Elena, Maria | Front end signs out after 30 minutes without input (open work saved first), no warning yet; the server ends unused sessions after 40 minutes (v0.11.0) |
| 20 | May administrators read confidential sources? | Maria, Elena | No: only editors, the chief editor and the story's author (`source.confidential.view`) |
| 21 | Who may create/edit categories and content types? | Maria, Hedi | Chief editor + administrator (`category.manage`, `contenttype.manage`); editors read-only. Since v0.10.0 the administrator can change this in the Roles tab |
| 22 | May a category or content type ever be deleted? | Hedi | No screen deletes; deactivate instead (stories keep it). A cleanup API for never-used items can come with the back end |
| 23 | How does the public site show subcategories and new categories (pages, menus, URLs)? | Hedi | Not decided; admin stores the tree + slugs, preview shows the category path |
| 24 | Should content types change how a story looks on the public site (label, layout)? | Hedi | Not yet: stored and filterable in the panel only |
| 25 | Should locations be nested (country › province › city) instead of a flat list with a region label? | Hedi, Maria | Flat list + optional region text per language; easy to extend later |
| 26 | How does the public map show locations outside the sample map (e.g. outside Iran/Europe) and new ones? | Hedi | Admin stores lat/long (+ x/y on the sample map or null); shown once the real map library is chosen (SPEC §9) |
| 27 | Who may add locations: also editors/reporters on the fly while writing? | Maria | Chief editor + administrator only (`location.manage`); others pick from the list; can be granted per role or directly since v0.10.0 |
| 28 | Final permission list | Maria | The addendum's proposed list + `correction.approve`, `workflow.override`, `breaking.withdraw`, `source.confidential.view` (Fardin, 2026-12-20), 27 codes; changing it means one constants file + the contract enum |
| 29 | Identity provider for sign-in: Google or a dedicated identity | Hedi, Elena | **Answered (Fardin, 2026-12-23): Microsoft Entra ID.** Not connected yet, see backend/README.md. Demo: "Sign in with Microsoft" shown disabled, "Not connected yet", behind the provider-neutral flag `externalSignIn` |
| 30 | Do reporters get a lighter login than editors? | Elena, Hedi | Not decided; the login note says two-factor authentication is required for editors, chief editor and administrators (display only, `twoFactorAuth`) |
| 31 | Which permissions may carry an expiry date? | Elena | Every direct grant may have one (optional, at most one year, ends at the end of the chosen day, Tehran time); role permissions never expire |
| 32 | Should invitations be sent by email, and should an invitation expire? | Hedi, Elena | No email yet (`emailNotifications`); an invited account stays invited until the first sign-in or deactivation |
