# Admin panel: open questions and the defaults used meanwhile

From the brief ("do not guess; ask Hedi"). None blocks phase 1 or 2. Each default is easy to change.

| # | Question | Owner | Default used now |
|---|---|---|---|
| 1 | TipTap licence check result | Priya | Core + free extensions are MIT (checked on npm, 2026-12-12); no Pro/Cloud extension will be used |
| 2 | Future translation provider: cost, privacy, where unpublished text is processed | Hedi, Elena | `aiTranslation` flag off; Translate button disabled "Not connected yet"; text never leaves the browser |
| 3 | Does the panel UI need English and German? | Hedi, Maria | Persian default + English; German can be added as `i18n/de.js` |
| 4 | Identity and login approach for the C# back end | Nadia, Elena | Contract supports bearer token (IdP) or HttpOnly cookie; mock login only |
| 5 | How many editors at once; laptops vs phones | Maria | Desktop-first; dashboard and review usable at 360 px; optimistic concurrency (412) instead of locking |
| 6 | Who the native reviewers for English and German are | Maria | Modelled as `reviewLanguages` per user; demo: Lena/Jonas (DE, EN), Maria (FA, EN) |
| 7 | Persian (Jalali) calendar for dates and pickers? | Maria, Lucas | Display in Jalali for the Persian UI via `Intl`; storage ISO UTC; date picker decision in phase 3 |
