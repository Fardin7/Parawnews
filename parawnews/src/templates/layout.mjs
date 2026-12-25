// Page shell: <head>, header, ticker, prototype bar, footer.
import { esc, html, icon, LANGS, I18N, SECTIONS, BREAKING, BREAKING_CONFIRMED, LOGO_MARK, LIVE, storyUrl } from './helpers.mjs';

const SITE = 'https://paranews.com'; // decided domain
// Strings main.js needs at runtime (shipped as inert JSON, CSP-friendly: no inline script execution)
const JS_KEYS = ['menu', 'close', 'errEmailRequired', 'errEmailInvalid', 'errNameRequired', 'errTopicRequired', 'errMessageRequired', 'errMessageShort', 'errConsent', 'searchResults', 'searchNone'];

/** Not every story exists in every language: then the switch leads to that language's front page. */
const pageIn = (ctx, l) => (ctx.langs.includes(l) ? ctx.page : 'index.html');

export function brand(ctx, { footer = false } = {}) {
  return html`<a class="brand" href="index.html">${LOGO_MARK}<span class="brand__word"><span class="brand__name" translate="no" lang="en">ParawNews</span><span class="brand__rule"></span></span><span class="vh"> – ${esc(ctx.t.home)}</span></a>`;
}

function langSwitch(ctx) {
  return html`<nav class="lang-switch" aria-label="${esc(ctx.t.langNav)}"><ul>${LANGS.map((l) => {
    const L = I18N[l];
    return `<li><a href="../${l}/${pageIn(ctx, l)}" lang="${l}" hreflang="${l}"${l === ctx.lang ? ' aria-current="true"' : ''}><span class="lang-short" aria-hidden="true">${esc(L.langShort)}</span><span class="lang-full">${esc(L.langName)}</span></a></li>`;
  })}</ul></nav>`;
}

function searchForm(ctx, id, block = false) {
  return html`<form class="search-form${block ? ' search-form--block' : ''}" role="search" action="search.html" method="get">
  <label class="vh" for="${id}">${esc(ctx.t.searchLabel)}</label>
  <input id="${id}" name="q" type="search" placeholder="${esc(ctx.t.searchPlaceholder)}" autocomplete="off" enterkeyhint="search">
  <button type="submit">${icon('search')}<span class="vh">${esc(ctx.t.search)}</span></button>
</form>`;
}

export function ticker(ctx) {
  if (!BREAKING_CONFIRMED) return ''; // unconfirmed breaking items never render
  const b = BREAKING[ctx.lang];
  return html`<section class="ticker" aria-labelledby="ticker-label">
  <div class="container ticker__inner">
    <span class="ticker__label" id="ticker-label">${esc(ctx.t.breaking)}</span>
    <time class="ticker__time" datetime="${BREAKING.published}">${esc(ctx.time(BREAKING.published))}</time>
    <p class="ticker__text" style="margin:0"><a href="${storyUrl(BREAKING)}">${esc(b.label)}</a> <span class="ticker__confirm">· ${esc(ctx.t.confirmedBy)} ${esc(BREAKING.confirmedBy)}</span></p>
    <button class="icon-btn" type="button" data-ticker-dismiss>${icon('close')}<span class="vh">${esc(ctx.t.dismiss)}</span></button>
  </div>
</section>`;
}

function header(ctx, current) {
  const t = ctx.t;
  return html`<header class="site-header">
  <div class="container site-header__bar">
    ${brand(ctx)}
    <div class="header-search">${searchForm(ctx, 'q-header')}</div>
    ${langSwitch(ctx)}
    <a class="btn btn--secondary btn--sm header-login" href="login.html">${icon('user')}${esc(t.login)}</a>
    <button class="icon-btn menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav">${icon('menu', { cls: 'icon-menu' })}${icon('close', { cls: 'icon-close' }).replace('<svg', '<svg hidden')}<span class="vh">${esc(t.menu)}</span></button>
  </div>
  <nav class="site-nav" id="site-nav" aria-label="${esc(t.mainNav)}">
    <div class="container">
      <ul class="site-nav__list">
        ${SECTIONS.map((s) => `<li><a href="categories.html#${s.id}">${esc(s.name[ctx.lang])}</a></li>`)}
        <li class="nav-sep"><a href="categories.html"${current === 'categories' ? ' aria-current="page"' : ''}>${esc(t.allCategories)}</a></li>
        <li><a href="map.html"${current === 'map' ? ' aria-current="page"' : ''}>${esc(t.map)}</a></li>
      </ul>
      <div class="site-nav__extra">
        ${searchForm(ctx, 'q-drawer', true)}
        <a class="btn btn--secondary" href="login.html">${icon('user')}${esc(t.login)}</a>
      </div>
    </div>
  </nav>
</header>`;
}

function protoBar(ctx) {
  if (LIVE) return ''; // links to the sample pages
  const t = ctx.t, p = ctx.page;
  const link = (href, label) => `<a href="${href}"${p === href ? ' aria-current="page"' : ''}>${esc(label)}</a>`;
  return html`<aside class="proto-bar" aria-label="${esc(t.prototypeBar)}">
  <div class="container proto-bar__inner">
    <strong>${esc(t.prototypeBar)}:</strong>
    ${link('index.html', t.homeA)} ${link('home-b.html', t.homeB)} ${link('breaking.html', t.breakingState)} ${link('breaking-article.html', t.breakingArticle)} ${link('styleguide.html', t.styleguide)}
    <label><input type="checkbox" id="slot-toggle"> ${esc(t.showSlots)}</label>
  </div>
</aside>`;
}

function footer(ctx) {
  const t = ctx.t;
  const social = ['Mastodon', 'Instagram', 'Telegram', 'YouTube']; // placeholders, no embeds or trackers
  return html`<footer class="site-footer">
  <div class="container">
    <div class="footer-grid">
      <div class="footer-brand stack">${brand(ctx, { footer: true })}<p>${esc(t.footerTagline)}</p></div>
      <nav aria-labelledby="f-about"><h2 id="f-about">ParawNews</h2><ul>
        <li><a href="about.html">${esc(t.footerAbout)}</a></li>
        <li><a href="contact.html">${esc(t.footerContact)}</a></li>
        <li><a href="about.html#corrections">${esc(t.footerCorrections)}</a></li>
        <li><a href="privacy.html">${esc(t.footerPrivacy)}</a></li>
      </ul></nav>
      <nav aria-labelledby="f-lang"><h2 id="f-lang">${esc(t.footerLanguages)}</h2><ul>
        ${LANGS.map((l) => `<li><a href="../${l}/${pageIn(ctx, l)}" lang="${l}" hreflang="${l}">${esc(I18N[l].langName)}</a></li>`)}
      </ul></nav>
      <nav aria-labelledby="f-social"><h2 id="f-social">${esc(t.footerFollow)}</h2><ul>
        ${social.map((s) => `<li><a href="#" translate="no">${s} <span class="vh">(${esc(t.sample)})</span></a></li>`)}
      </ul></nav>
    </div>
    <div class="footer-bottom"><span>${esc(t.copyright)}</span>${LIVE ? '' : `<span>${esc(t.sampleBanner)}</span>`}</div>
  </div>
</footer>`;
}

export function layout(ctx, { title, desc, body, current = '', withTicker = false, canonicalPage }) {
  const t = ctx.t;
  const font = ctx.lang === 'fa' ? 'vazirmatn-arabic-wght-normal.woff2' : 'inter-latin-wght-normal.woff2';
  const jsStrings = Object.fromEntries(JS_KEYS.map((k) => [k, t[k]]));
  const page = canonicalPage || ctx.page;
  return html`<!doctype html>
<html lang="${ctx.lang}" dir="${ctx.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title ? `${title} – ParawNews` : 'ParawNews')}</title>
<meta name="description" content="${esc(desc || t.siteDescription)}">
<meta name="robots" content="noindex, nofollow"><!-- prototype: keep out of search engines -->
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="theme-color" content="#ffffff">
<link rel="canonical" href="${SITE}/${ctx.lang}/${page}">
${LANGS.filter((l) => ctx.langs.includes(l)).map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE}/${l}/${page}">`).join('\n')}
${ctx.langs.includes('en') ? `<link rel="alternate" hreflang="x-default" href="${SITE}/en/${page}">\n` : ''}<link rel="icon" href="../assets/img/favicon.svg" type="image/svg+xml">
<link rel="preload" href="../assets/fonts/${font}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../assets/css/main.css">
<meta property="og:site_name" content="ParawNews">
<meta property="og:title" content="${esc(title || 'ParawNews')}">
<meta property="og:locale" content="${t.locale.replace('-', '_')}">
<script type="application/json" id="pn-i18n">${JSON.stringify(jsStrings).replace(/</g, '\\u003c')}</script>
<script src="../assets/js/main.js" defer></script>
</head>
<body>
<a class="skip-link" href="#main">${esc(t.skip)}</a>
${LIVE ? '' : `<aside class="sample-banner" aria-label="${esc(t.sample)}">${esc(t.sampleBanner)}</aside>\n`}${withTicker ? ticker(ctx) : ''}
${header(ctx, current)}
<main id="main" class="page-main" tabindex="-1">
${body}
</main>
${protoBar(ctx)}
${footer(ctx)}
</body>
</html>
`;
}
