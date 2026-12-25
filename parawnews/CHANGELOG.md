# Changelog

A record of every decision, newest first. "Why" is noted so another developer can take the project over.

## v0.2.1 – 2026-12-25: shorter story addresses

- Built from the Public API, a story is now `article-5458f855e4.html` and no longer `article-article-5458f855e4.html`. *Why now:* addresses must not change
  after the site is online.

## v0.2.0 – 2026-12-23: the site can be built from the Public API
- `npm run build:live` reads the Public API of `backend/` and writes `dist-live/` (not committed) with the same templates as the sample site.
  *Why built and not loaded in the browser:* readers keep fast pages that work without JavaScript, also when the API is down
  (`backend/docs/adr/0005-public-content-and-site-build.md`).
- If the API cannot be read completely, the build stops with exit code 1 and the last good pages stay.
- The live site has no prototype bar, sample banner, style guide, Homepage B or "For you" strip (that strip is a fixed sample list). The ticker shows on
  the homepage when the chief editor confirmed an item. The newest story is the lead.
- Templates accept stories without picture, location or author, categories without stories, locations outside the sample map (list only), and stories
  that exist in one language only: the language switch then leads to the front page of the other language.
- `src/content/site.json` (`live: false`) and the text key `chiefEditor` are new. Both builds share `lib/site.mjs`.
- *Verified:* `dist/` is byte-identical (109 pages). 12 tests (`npm test`), 0 broken links on the live site, no sideways scrolling at 360 px.

## Unreleased – 2026-12-12: image size chosen in the admin editor
- `06-pages.css`: `.figure[data-width="20"]` … `"95"` (steps of 5) set the figure width in % of the text column,
  centred, from 600 px up. Phones keep full-width images. *Why:* editors can now resize images in the admin panel and
  the published page must show the same size. The attribute is allowed by `shared/sanitize-policy.json`.
- *Verified:* only `dist/assets/css/main.css` changes; all HTML pages are byte-identical.

## Unreleased – 2026-12-12: `articleView()` for the admin preview
- `pages.mjs`: the article page body moved into `articleView(ctx, story, view)`; `article()` calls it without options.
  The admin panel renders its preview with this same function (real body, public sources, byline or none, lead image
  or none), so the preview is the real page markup. Optional parts: no place, no standfirst, no image.
- *Verified:* rebuild gives a byte-identical `dist/` (git shows no change), and an admin unit test compares the output
  with the committed `dist/fa/article-c1.html`.
- *Rule:* `helpers.mjs` must keep loading JSON through its one `load()` line; the admin build swaps that line for a
  browser data module and stops with an error if it changes.

## Unreleased – 2026-12-12: tokens and fonts moved to `../shared/`
- `01-tokens.css` and the self-hosted fonts now live in `shared/` at the repo root, so the new admin panel (`admin/`) uses the same tokens instead of a copy. `build.mjs` reads them from there.
- *Verified:* a rebuild produces a byte-identical `dist/` (md5 of all 109 pages and assets compared before and after).

## v0.1.1 – 2026-11-12: topic illustrations
- The abstract placeholder images were replaced with **19 hand-crafted editorial illustrations**, one per story, each matching its caption: caravanserai library, cathedral concert, poetry stage, committee room, council budget, step-free polling station, freight terminal, citrus orchard, coworking office, handball, family run, wrestling academy, e-book app, school air sensor, cycling in the rain, bazaar bus line, river tree planting, Persian garden and power outage.
- *Why not stock photos:* this session's network allowlist blocks open-licence image sources (Openverse, Wikimedia). Illustrations also avoid licence, attribution and real-person issues, and they're tiny SVGs (about 3–55 KB).
- Each image still carries a "SAMPLE IMAGE" label, as the brief requires. Generator: `tools/make-illustrations.mjs`, which replaces `make-placeholders.mjs`.

## v0.1.0 – 2026-11-12: first front-end prototype

### Process
- Hedi chose to **build all pages now and include both homepage options**, instead of the strict staging in the brief. The homepage choice is still open, and both are live.
- Hedi chose a **self-contained SVG map** for the prototype. The real library is still open (SPEC §9).
- Delivery is a zip with run instructions.

### Architecture
- Plain HTML, CSS and JS, plus a zero-dependency Node generator (`build.mjs`). *Why:* the brief keeps the framework choice open, and templates written once per page meet "build each page once" without committing to a framework.
- One folder per language (`/en`, `/de`, `/fa`) with `hreflang`. Static HTML per language.
- CSS is split into numbered files and concatenated at build time, with no build tool.
- JS is progressive enhancement only. Every page and link works without JS.

### Design system
- Brand red `#C8102E` is used as an accent only. Errors use burnt orange `#A53A08`, and breaking news uses a dark bar with an amber label. *Why:* the brief says to keep red away from errors and alerts.
- The focus ring is blue `#1F5BD8`, so it's visible on red buttons and distinct from the brand.
- Fonts: Inter, Source Serif 4 and Vazirmatn, all self-hosted. *Why:* privacy (no third-party font requests) and good Persian rendering.
- The grid is 4/8/12 columns, with breakpoints at 600 and 1024 px, on a 4 px spacing scale.

### Components and pages
- Homepage A (lead + compact map), Homepage B (news-first + map band), the breaking state, the breaking article, the article (18 samples, one with a correction note), all sections, the full map with a list alternative, 6 place pages, About, Contact, Search (sample), Sign-in (design only), Privacy (placeholder) and the style guide.
- The breaking ticker renders only when an editor confirmation is present in the data. It doesn't scroll.
- The key-points box always comes first and is labelled "Written by the journalist". There's room for the phase-two AI draft.
- Ad and paywall slots are in the markup but hidden. `?slots=1` reveals them.

### QA fixes
- Form validation no longer runs on the first blur. Inserting the error message moved the submit button mid-click and swallowed the click.
- In the error state the select keeps its chevron (`background` was changed to `background-color`).
- The prototype banner moved into an `aside` landmark, and the map panel got a unique accessible name (axe `region` and `landmark-unique`).
- Persian timestamps use "به وقت تهران" instead of ICU's "(+۰۳:۳۰ گرینویچ)".
- Map labels: Kermanshah's label sits on the left so it doesn't collide with Tehran's marker.
- The logo mark no longer shrinks in the mobile header (`flex: none`).
