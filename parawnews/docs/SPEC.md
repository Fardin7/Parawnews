# ParawNews front-end spec (v0.1)

This spec matches the code. Tokens live in `../shared/css/01-tokens.css` (shared with the admin panel since 2026-12-12), and every value below appears there under the same name.
`/en/styleguide.html` shows all the tokens and component states live.

---

## 1. Design tokens

### 1.1 Colour

Brand red is an **accent only**: links, primary buttons, section markers and map markers. It is never used for errors or for breaking news.

| Token | Value | Use |
|---|---|---|
| `--c-ink` | `#111111` | Headlines, primary text, footer background |
| `--c-text` | `#1F1F1F` | Body text |
| `--c-text-muted` | `#4D4D4D` | Meta, captions, hints |
| `--c-bg` | `#FFFFFF` | Page background |
| `--c-surface-alt` | `#F4F4F2` | Light grey bands, key-points box, newsletter |
| `--c-surface-sunk` | `#EDEDEB` | Image placeholders, disabled fills |
| `--c-border` | `#D9D9D6` | Decorative dividers only |
| `--c-border-strong` | `#767676` | Form-control borders (≥ 3:1) |
| `--c-brand` / `-hover` / `-active` | `#C8102E` / `#A50D26` / `#870A1F` | Accent |
| `--c-error` / `--c-error-bg` | `#A53A08` / `#FFF4ED` | Errors: burnt orange, always shown with an icon and text |
| `--c-success` / `--c-success-bg` | `#166534` / `#EEFAF1` | Confirmation messages |
| `--c-breaking-bg` / `--c-breaking` | `#1A1A1A` / `#F2A900` | Breaking ticker: dark bar with an amber label |
| `--c-focus` / `--c-focus-on-dark` | `#1F5BD8` / `#8DB4FF` | Focus ring (blue, so it differs from the brand red) |

### 1.2 Contrast ratios used (WCAG 2.2 AA, from `node tools/contrast.mjs`)

| Pair | Ratio | Requirement |
|---|---|---|
| Ink `#111` on white | 18.88:1 | text 4.5 ✔ |
| Ink on `#F4F4F2` | 17.15:1 | ✔ |
| Muted `#4D4D4D` on white / on `#F4F4F2` | 8.45 / 7.68:1 | ✔ |
| Brand red link on white / on `#F4F4F2` | 5.88 / 5.34:1 | ✔ |
| White on brand red (button) / on hover | 5.88 / 7.82:1 | ✔ |
| Error text on white / on error-bg | 6.54 / 6.05:1 | ✔ |
| Success on white | 7.13:1 | ✔ |
| `#111` on amber label | 9.40:1 | ✔ |
| White / `#D0D0D0` on ticker `#1A1A1A` | 17.40 / 11.28:1 | ✔ |
| Footer text `#E6E6E6` / `#BDBDBD` on `#111` | 15.13 / 10.05:1 | ✔ |
| Footer hover `#FF8A9A` on `#111` | 8.41:1 | ✔ |
| Focus ring `#1F5BD8` vs white | 5.92:1 | non-text 3:1 ✔ |
| Focus ring on dark `#8DB4FF` vs `#111` | 9.09:1 | ✔ |
| Form border `#767676` vs white | 4.54:1 | non-text 3:1 ✔ |
| Map marker red vs land `#FBFBFA` | 5.68:1 | non-text 3:1 ✔ |
| Disabled text `#6B6B6B` on `#EDEDEB` | 4.55:1 | exempt, but still passes |

Admin panel additions (checked by `admin/test/contrast.test.mjs`):

| Pair | Ratio | Requirement |
|---|---|---|
| Info `#173F94` on info-bg `#EEF3FD` / on white (in-review badge, hints) | 8.68 / 9.65:1 | ✔ |
| Success `#166534` on success-bg `#EEFAF1` (approved badge) | 6.65:1 | ✔ |
| White on success `#166534` (published badge) | 7.13:1 | ✔ |
| Ink on `#EDEDEB` (draft badge) | 16.11:1 | ✔ |
| "Not connected yet" text `#6B6B6B` on `#EDEDEB` | 4.55:1 | ✔ |
| `#555` / `#4D4D4D` on prototype bar `#FFFBEA` | 7.19 / 8.15:1 | ✔ |
| Breaking icon `#8A5A00` on white | 5.9:1 | non-text 3:1 ✔ |

### 1.3 Typography

| Role | Latin (EN/DE) | Persian (FA) |
|---|---|---|
| Interface, headlines | **Inter** (variable) | **Vazirmatn** (variable) |
| Article text | **Source Serif 4** (variable) | Vazirmatn |

All three fonts are self-hosted woff2 subsets under the SIL OFL 1.1 licence (in `assets/fonts/`). They load with `font-display: swap`, and each language preloads one file.
Persian uses one family for both roles, because Persian serif text faces read poorly on screens at small sizes.

The type scale is fluid with `clamp()`, from mobile at 360 px to desktop at 1280 px:

| Token | Mobile → desktop | Use |
|---|---|---|
| `--fs-3xl` | 28 → 42 px | Lead headline, article H1 |
| `--fs-2xl` | 24 → 32 px | Section titles |
| `--fs-xl` | 20 → 24 px | Standfirst, panel titles |
| `--fs-body` | 18 → 20 px (FA 17 → 19) | Article text |
| `--fs-lg` | 17 → 19 px | Card headlines |
| `--fs-md` | 16 px | UI base |
| `--fs-sm` / `--fs-xs` | 14 / 13 px | Meta / labels |

Line height is 1.2 for headlines, 1.6 for UI and 1.65 for article text.
**Persian is more generous:** 1.5 for headlines, 1.85 for UI and 2.0 for article text. Persian also drops letter-spacing, uppercase and italics, which have no meaning in Persian script.
Article text width is capped at `--measure: 42rem`, about 70 characters per line.

### 1.4 Spacing, grid, radius

- **Spacing** is on a 4 px base: `--sp-1…9` = 4, 8, 12, 16, 24, 32, 48, 64, 96 px.
- **Grid:** 4 columns on mobile, 8 on tablet and **12 on desktop**. The gap is 16/24/32 px. The container maxes out at 1240 px, and the side gutter is 16/24/32 px.
- **Radius** is 4, 6 or 10 px. **Touch targets** are at least `--tap: 44px`, and every interactive element on touch devices meets it.

## 2. Breakpoints

| Name | Range | Layout |
|---|---|---|
| Mobile | `< 600px` | 4 columns. Menu drawer. The map panel becomes a bottom sheet. Card rails scroll horizontally. |
| Tablet | `600–1023px` | 8 columns. Menu drawer. Section blocks use 2 columns. |
| Desktop | `≥ 1024px` | 12 columns. Inline nav row, search and sign-in in the header. The map panel sits beside the map. |

The CSS is mobile-first: every `min-width` query adds layout on top of the mobile base.

## 3. Components and states

All interactive components have **default, hover, focus-visible, active and disabled** states, and form fields add an **error** state. The style guide page shows each of them.

| Component | Notes |
|---|---|
| Button (`.btn--primary`, `--secondary`, `--ghost`, `--sm`) | 44 px minimum height. Disabled uses `disabled`, or `aria-disabled` when it must stay focusable (as on the follow buttons). |
| Link | Underline offset; thicker underline on hover |
| Form field (`.input`, `.select`, `.textarea`, `.check`) | Label always visible, no placeholder-only labels. In the error state: 2 px border, tinted fill, an icon and a message linked through `aria-describedby`, and an error summary that receives focus when the form is submitted. |
| Card (default, compact, text) | One link per card (the headline). The whole card is clickable through a stretched pseudo-element, and the focus ring wraps the card. |
| Tag / section marker | Red, uppercase in Latin scripts and normal case in Persian |
| Header | Mobile: logo, language switcher, menu button. Desktop: logo, search, language switcher, sign-in, then a row of sections. |
| Footer | About, contact, corrections, privacy, language links, social placeholders |
| Ticker | Dark bar with an amber label, time and "confirmed by". No animation, so no marquee. Can be dismissed. Renders **only** when `confirmedBy` and `confirmedAt` are set. |
| Map panel | Desktop: inline panel. Mobile (< 600px): bottom sheet. Escape closes it, focus moves to the panel heading and goes back to the trigger on close. |
| Key-points box | Always first, before the image and the text. Shows "Written by the journalist". |
| Sources box | On every article. Numbered list. |
| Follow placeholder | Topic and region buttons, `aria-disabled`, with an explanatory note |
| Correction note | A dated note above the key points when an article has been corrected |
| Placeholder note | Dashed box marking a prototype stand-in, for example personalisation |

## 4. RTL (Persian)

- Every template is written once, and `<html lang dir>` switches the direction.
- Layout uses only **logical properties**: `margin-inline`, `padding-inline`, `inset-inline-start` and `border-inline-start`. `text-align: start` is implied.
- Icons that imply direction (`.icon--dir`: arrows, back) mirror with `scaleX(-1)` under `[dir=rtl]`. Icons without a direction, such as search, close and pin, don't mirror.
- **Things that deliberately do not mirror:** the **map**, because geography is fixed (markers use physical `left`/`top`), and the **logo/wordmark**, which stays a Latin "ParawNews" (`translate="no"`).
- Email inputs are `dir="ltr"` in every language.
- **Dates:** Persian uses the Solar Hijri calendar with Persian digits through `Intl` (`fa-IR`) and the label "به وقت تهران". English and German use Europe/Berlin time with CET/MEZ (CEST/MESZ in summer).
- German strings run 20–30 % longer than English ones. The nav wraps instead of breaking, buttons grow, and every layout was checked at 360 px with no horizontal scroll.

## 5. Accessibility

- **Structure:** landmarks (`header`, `nav` ×3 with labels, `main`, `aside`, `footer`), one `h1` per page and an ordered heading hierarchy.
- **Navigation aids:** a skip link to `#main`, a visible blue focus ring on everything, and `prefers-reduced-motion` support (no motion at all when set).
- **Images:** all images have alt text, prefixed "Sample illustration:". The decorative map base and the icons are `aria-hidden`.
- **Map:**
  - Full map: the markers are real `<button>`s with names and story counts.
  - Compact map: the chips are the keyboard and screen-reader path, and the small markers are pointer-only shortcuts.
  - Every page with a map links to `map.html`, which carries a complete **list alternative**: every place with all its headlines.
  - Each place also has its own page, so everything works without JavaScript.
- **Language switcher:** a plain list of links with `lang` and `hreflang`. The current language has `aria-current`. On mobile the native name stays readable to screen readers.
- **Forms:**
  - Validation runs on submit, then re-checks a field as you fix it.
  - It doesn't validate on the first blur. That would insert an error above the button in the middle of a click and swallow the click; this bug was found and fixed during QA.
- **Automated check:** axe-core (WCAG 2.2 AA plus best practices) found **0 violations** on 43 page variants.
- **Still to do manually:** NVDA/JAWS/VoiceOver passes, especially for Persian, and testing with real users.

## 6. Performance

- **Zero dependencies at runtime:** one CSS file (about 50 KB unminified, about 10 KB gzipped) and one JS file (about 10 KB), with `defer`.
- **Images:** every image carries `width`/`height` (no layout shift). The hero image has `fetchpriority="high"`, and images below it have `loading="lazy"`.
- **Production images:** use AVIF/WebP with `srcset`/`sizes` from an image pipeline. The SVG illustrations are only for the prototype.
- **Fonts:** variable woff2 subsets with `unicode-range`, so a German reader never downloads the Arabic-script glyphs and vice versa.
- **Static HTML per language:** fast first paint, good for SEO, and works on poor connections, which matters for readers in Iran.

## 7. Privacy (by design)

- **No** analytics, tracking, cookies, `localStorage` or third-party requests. Fonts are self-hosted; there's no Google Fonts or CDN.
  This matters in Germany in particular: courts there have treated loading Google Fonts from Google's servers as a GDPR issue.
- Forms never send anything (`preventDefault`). The contact form shows a consent checkbox and a privacy note.
- Every page has `noindex, nofollow` while the site is a prototype. **Remove this before launch.**
- The search page builds its results with DOM APIs and `textContent`, so a query string can never be injected as HTML.

## 8. Ad and paywall slots (prepared, not shown)

Each slot is marked up with an HTML comment and is `display:none` with `aria-hidden="true"`. Add `?slots=1` to any URL, or use the prototype bar toggle, to make them visible for review.

| Slot id | Type | Where |
|---|---|---|
| `home-after-hero` | Ad | Homepage A and B, after the hero row |
| `home-mid-sections` | Ad | Homepage A, between the 3rd and 4th section blocks |
| `article-after-p2` | Paywall | Article body, after paragraph 2, where a metered or soft paywall would cut in |
| `article-end` | Ad | After the sources box, before related stories |

**Rule proposal:** never put a slot above the key points or inside the breaking ticker, and never on the breaking-news article.

## 9. Map: library and tiles (decision open, not chosen)

The prototype uses an **offline SVG**: Natural Earth land outlines, which are **public domain**, with **no country borders**, plus HTML buttons.
It makes no third-party requests and costs nothing. Options for the real map:

| Option | Licence and cost | Pros | Cons |
|---|---|---|---|
| **MapLibre GL JS + self-hosted vector tiles** (for example a Protomaps PMTiles extract of OSM, served from our own storage or CDN, such as Azure Blob with range requests behind Front Door) | Library BSD-3. OSM data ODbL, which requires attribution. Cost is only storage and egress. | No third-party calls, so it's privacy-friendly and works where foreign tile CDNs are throttled. Styling fully matches the brand. RTL labels are supported through the `mapbox-gl-rtl-text` plugin. | Someone has to build and update the tile extract. About 200 KB of JS. |
| **Leaflet + a raster tile provider** | Leaflet BSD-2. Tiles depend on the provider. | Simplest, very small (about 40 KB), and its keyboard support is mature. | Raster tiles are less crisp and harder to style. They need a provider. |
| **Commercial (MapTiler, Stadia, Mapbox)** | Free tiers with usage caps, then pay per map load. Mapbox GL JS v2+ is proprietary. | Hosted and quick to start | Recurring cost, a third-party request (consent or legal check needed), and reachability from Iran isn't guaranteed |
| **OSM's own tile server (tile.openstreetmap.org)** | Free, but its usage policy forbids heavy or commercial use and it has no SLA | — | **Not suitable** for production |
| Google Maps | Paid per load | Familiar | Cost, privacy and consent burden; avoid |

**Recommendation for discussion:** MapLibre with a self-hosted PMTiles extract covering Europe and the Middle East. Check current pricing and licence terms before deciding, because they change.
**Border depiction is an editorial decision** (see the open questions).

## 10. Swap-in points for later phases

The code marks each of these with a comment:

- `PERSONALISATION HOOK` (personalised strip)
- `BACK-END HOOK` (contact form)
- `SLOT …` (ads and paywall)
- The phase-two note in `keyPoints()` (an AI-drafted summary with editor approval would only change the "by" line)
- The `BREAKING_CONFIRMED` gate (editorial workflow)
