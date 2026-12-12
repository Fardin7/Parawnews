# Admin panel: open questions and the defaults used meanwhile

From the brief ("do not guess; ask Hedi"). None blocks phases 1–4. Each default is easy to change.

| # | Question | Owner | Default used now |
|---|---|---|---|
| 1 | TipTap licence check result | Priya | Core + free extensions are MIT (checked on npm, 2026-12-12); no Pro/Cloud extension will be used |
| 2 | Future translation provider: cost, privacy, where unpublished text is processed | Hedi, Elena | `aiTranslation` flag off; Translate button disabled "Not connected yet"; text never leaves the browser |
| 3 | Does the panel UI need English and German? | Hedi, Maria | Persian default + English; German can be added as `i18n/de.js` |
| 4 | Identity and login approach for the C# back end | Nadia, Elena | Contract supports bearer token (IdP) or HttpOnly cookie; mock login only |
| 5 | How many editors at once; laptops vs phones | Maria | Desktop-first; dashboard and review usable at 360 px; optimistic concurrency (412) instead of locking |
| 6 | Who the native reviewers for English and German are | Maria | Modelled as `reviewLanguages` per user; demo: Lena/Jonas (DE, EN), Maria (FA, EN) |
| 7 | Persian (Jalali) calendar for dates and pickers? | Maria, Lucas | Display in Jalali for the Persian UI via `Intl`; storage ISO UTC; scheduling uses the native date-time field (Gregorian) with a live Jalali preview underneath. A Jalali picker would need a library or custom widget: decide in phase 6 |
| 8 | Must the chief approve corrections before they go live? | Maria | No: a correction goes live at once with a public note and is logged; `correction.approve` exists in the role matrix (chief only) for when this is decided |
| 9 | Should restoring an unpublished story go back to draft or straight to review? | Maria | Back to draft (Persian approval is reset), so a person checks it again |
| 10 | May an editor publish a story they edited themselves? | Maria | Yes for publish/schedule; only *approve* has the four-eyes rule (chief can override) |
| 11 | May the person who last edited a translation approve it? | Maria | No (four-eyes); the chief can override. With only two German reviewers, one writes and the other approves |
| 12 | Must a pasted tool translation be marked, and does it need extra checks? | Hedi, Maria | Writer ticks "pasted from a translation tool"; the reviewer sees a warning and confirms a native check, like for every approval |
