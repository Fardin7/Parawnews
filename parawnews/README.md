# ParawNews – front-end prototype (v0.1)

This is the first static front end for **ParawNews** (paranews.com), in English, German and Persian (RTL), for desktop, tablet and mobile.
It's plain HTML, CSS and a little JavaScript. There's no framework (the framework decision belongs to the expert meeting), there are no runtime dependencies, and there are no trackers.

> All articles, names, images and figures are **sample content**. The Persian and German text must be reviewed by a native speaker before publication.

## Run it locally

The built site is already in `dist/`. Serve that folder with any static server. Opening the files with `file://` also works, but a server is closer to production.

```bash
# Option 1 – Python (preinstalled on most machines)
python -m http.server 8080 -d dist        # then open http://localhost:8080

# Option 2 – Node
npx serve dist                             # or: npx http-server dist -p 8080
```

```powershell
# Windows PowerShell
cd parawnews; python -m http.server 8080 -d dist; start http://localhost:8080
```

The root page is a language chooser with shortcuts for reviewers.
The yellow **Prototype tools** bar on every page switches between Homepage A and Homepage B, the breaking state and the style guide, and can show the hidden ad/paywall slots. You can also show those slots on any page by adding `?slots=1` to the URL.

## Rebuild after editing (Node ≥ 18, no `npm install` needed)

```bash
node build.mjs            # regenerates dist/ (109 pages: 36 per language + root)
```

## Build the site with real stories

Start both APIs with the `shared` profile (see `../backend/README.md`), then:

```bash
npm run build:live        # reads http://localhost:5090/api/v1, writes dist-live/
npm test                  # tests of this build
```

Another API: `node build-live.mjs --api=https://<address>/api/v1` or the environment variable `PARAWNEWS_API`; another folder: `--out=`.
If the API cannot be read, nothing changes and the exit code is 1. All pages still carry `noindex` until the launch.

| You want to change… | Edit | Then |
|---|---|---|
| UI strings, About/Contact copy | `src/i18n/{en,de,fa}.json` | `node build.mjs` |
| Sample stories, sections, places, breaking item | `src/content/*.json` | `node build.mjs` |
| Markup of a page or component | `src/templates/pages.mjs`, `components.mjs`, `layout.mjs` | `node build.mjs` |
| Styles | `src/assets/css/0*.css` (concatenated in order into `main.css`) | `node build.mjs` |
| Behaviour | `src/assets/js/main.js` | `node build.mjs` |
| Sample images (hand-crafted SVG illustrations, one per story) | `tools/make-illustrations.mjs` | `node tools/make-illustrations.mjs && node build.mjs` |
| Map base / marker positions | `src/content/places.json` (lat/lon) | see `tools/make-map.mjs` header (needs 3 dev packages) |
| Contrast check | `tools/contrast.mjs` | `node tools/contrast.mjs` |

## Structure

```
build.mjs                 sample site: each template rendered once per language
build-live.mjs            the same site with the stories of the Public API
lib/                      site.mjs (pages + assets, both builds), public-api.mjs (reading), live-content.mjs (answers -> content files)
test/                     tests of the live build
src/templates/            helpers, layout (head/header/footer), components, pages
src/i18n/                 en / de / fa UI strings (dir, locale, time zone per language)
src/content/              sample data (stories, sections, places, authors, breaking)
src/assets/css|js|img     site CSS (02-06), JS, SVG map + sample images
../shared/css, ../shared/fonts   design tokens (01-tokens.css) + self-hosted fonts (OFL), shared with ../admin
tools/                    asset generators + contrast checker (dev only)
docs/                     SPEC, homepage options, assumptions & open questions
dist/                     built site, ready to serve
```

## Pages (per language: `/en/`, `/de/`, `/fa/`)

| Page | File |
|---|---|
| Homepage – Option A (lead + compact map side by side) | `index.html` |
| Homepage – Option B (news-first, wide map band) | `home-b.html` |
| Breaking-news state (homepage with ticker) | `breaking.html` |
| Breaking-news article (timestamps, editor confirmation, sources) | `breaking-article.html` |
| Article (18 sample stories) | `article-<id>.html` (correction example: `article-e1.html`) |
| All sections | `categories.html` |
| Full map + list alternative | `map.html` (deep link: `map.html#place=tehran`) |
| Place pages (6) | `place-<id>.html` |
| About, Contact, Privacy (placeholder), Sign-in (design only), Search (sample) | `about.html`, `contact.html`, `privacy.html`, `login.html`, `search.html` |
| Style guide (tokens + component states) | `styleguide.html` |

## Docs

- `docs/SPEC.md`: design tokens, contrast ratios, components and states, breakpoints, RTL, accessibility, performance, privacy, ad and paywall slots, and map options.
- `docs/HOMEPAGE-OPTIONS.md`: Option A and Option B, with their trade-offs.
- `docs/ASSUMPTIONS-AND-QUESTIONS.md`: everything assumed and everything that still needs a decision.
- `CHANGELOG.md`: a log of the decisions made.

## Verification done

- **Accessibility:** axe-core checks (WCAG 2.0/2.1/2.2 A and AA plus best practices) on 43 page variants, in all three languages and at desktop and 360 px widths, found 0 violations. Automated checks don't replace a manual screen-reader pass; see the open questions.
- **Layout:** no horizontal scroll at 360 px on any audited page.
- **Links and requests:** 0 broken internal links. There are 0 third-party requests: fonts are self-hosted and nothing loads from a CDN.
- **Contrast:** every text and UI pair meets WCAG AA (`node tools/contrast.mjs`).
