# CLAUDE.md — ParawNews front end

Read this first. It exists so a new session does not have to re-explore the repo.
**Keep it current:** every change that adds or alters a feature, page, convention or command must update the relevant section below and add a line to the [Feature log](#feature-log) in the same commit.

## 1. Project in one paragraph

ParawNews (brand spelling fixed, domain **paranews.com**, no tagline — "Voice of Kermanshah" is removed) is a professional multi-section news site for readers in Iran, Germany and worldwide. Sections: Politics, Economy, Culture, Sports, Tech, Local/Regional. This repo is the **first front-end release** (v0.1.x): static HTML/CSS/minimal JS in **English, German (LTR) and Persian (RTL)**, desktop/tablet/mobile, hosted locally. Signature feature: an **interactive map** where clicking a place shows its local stories. Brand owner/client: Hedi. Principles: trust first, calm, no ads shown, no autoplay, WCAG 2.2 AA, no analytics/tracking.

**Out of scope for now:** backend, auth, admin/CMS, analytics, paywall logic, AI summaries, TTS, automatic translation, live blog. **Framework choice is open** (decided in a separate expert meeting) — do not introduce one without asking.

## 2. Repo layout

Everything lives in `parawnews/` (repo root holds only this file and `.gitignore`).

```
parawnews/
  build.mjs              zero-dep static generator: renders every template once per language -> dist/
  package.json           scripts only (build, serve, contrast, images); NO dependencies, no npm install needed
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
    authors.json, breaking.json (one item; shown ONLY if confirmedBy + confirmedAt are set)
  src/assets/css/01-tokens … 06-pages.css   concatenated in filename order into dist/assets/css/main.css
  src/assets/js/main.js  progressive enhancement only: mobile menu, ticker dismiss, map panel/bottom sheet
                         (+ #place=<id> deep link), form validation, sample search, ?slots=1 toggle, follow button
  src/assets/img/        logo-mark.svg, favicon.svg, map-base.svg, samples/<storyId>.svg (generated illustrations)
  src/assets/fonts/      self-hosted Inter, Source Serif 4, Vazirmatn (OFL, licences included)
  tools/                 dev-only: contrast.mjs (WCAG check), make-illustrations.mjs, make-map.mjs (needs 3 dev pkgs, see header)
  dist/                  BUILT OUTPUT, committed. Never edit by hand — edit src/ and rebuild.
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
- **Editorial rules in code:** breaking ticker renders only when editor-confirmed and is hidden otherwise; Key points box labelled "Written by the journalist" (AI draft is phase 2, not built).

## 5. Run / build

```bash
cd parawnews
node build.mjs                          # Node >= 18, regenerates dist/ (expect "built 109 pages")
python -m http.server 8080 -d dist      # or: npx serve dist  -> http://localhost:8080
node tools/contrast.mjs                 # WCAG contrast check
node tools/make-illustrations.mjs && node build.mjs   # regenerate sample images
```
Windows: `cd parawnews; python -m http.server 8080 -d dist; start http://localhost:8080`.
Always rebuild and commit `dist/` together with `src/` changes (a rebuild of an unchanged `src/` produces no diff).

## 6. Workflow for future changes

1. Read this file, then only the files the change touches (use the map in §2).
2. Edit `src/` (and docs if behaviour/tokens change), run `node build.mjs`, check the page in EN, DE and FA (RTL) at 360 px and desktop.
3. Update: §3 here if built/not-built changes, `parawnews/CHANGELOG.md` (detail + why, bump version in `package.json` for releases), and the Feature log below (one line).

## Feature log

Newest first. One line per feature/change: `date · version · what · where`. Details go in `parawnews/CHANGELOG.md`.

- 2026-12-12 · — · Added this CLAUDE.md (project context, file map, conventions) · `CLAUDE.md`
- 2026-11-12 · v0.1.1 · 19 hand-crafted SVG story illustrations replace abstract placeholders · `tools/make-illustrations.mjs`, `src/assets/img/samples/`
- 2026-11-12 · v0.1.0 · First prototype: all pages ×3 languages, homepage A+B, SVG map, design system, docs · whole repo
