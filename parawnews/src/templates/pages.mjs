// Page templates. Each is written once and rendered for en / de / fa.
import { esc, html, icon, fill, STORIES, SECTIONS, PLACES, BREAKING, I18N, byPlace, bySection, storyUrl, imgUrl, imgAlt, LIVE } from './helpers.mjs';
import { layout } from './layout.mjs';
import { card, lead, slot, mapCompact, mapFull, placeList, forYou, sectionBlock, newsletter } from './components.mjs';

const LEAD = () => STORIES.find((s) => s.lead) ?? STORIES[0]; // undefined: no story in this language yet

/* ======================= Homepage A: lead + compact map side by side ======================= */
export function homeA(ctx, { breaking = false } = {}) {
  const L = LEAD();
  const body = html`<div class="container">
  <h1 class="vh">ParawNews – ${esc(ctx.t.home)}</h1>
  <div class="grid hero">
    <div class="lg-span-8">${L ? lead(ctx, L) : ''}</div>
    <div class="lg-span-4">${mapCompact(ctx)}</div>
  </div>
  ${slot(ctx, 'ad', 'home-after-hero')}
  ${forYou(ctx, { excludeId: L?.id })}
  ${SECTIONS.slice(0, 3).map((s) => sectionBlock(ctx, s))}
  ${slot(ctx, 'ad', 'home-mid-sections')}
  ${SECTIONS.slice(3).map((s) => sectionBlock(ctx, s))}
</div>
${newsletter(ctx)}`;
  return layout(ctx, { title: breaking ? ctx.t.breakingState : '', body, withTicker: breaking || LIVE, current: 'home', canonicalPage: 'index.html' });
}

/* ======================= Homepage B: news-first, wide map band ======================= */
export function homeB(ctx) {
  const L = LEAD();
  const latest = STORIES.filter((s) => s.id !== L?.id).slice(0, 4);
  const body = html`<div class="container">
  <h1 class="vh">ParawNews – ${esc(ctx.t.home)}</h1>
  <div class="grid hero">
    <div class="lg-span-8">${L ? lead(ctx, L) : ''}</div>
    <section class="lg-span-4" aria-labelledby="top-title">
      <h2 class="top-list__head" id="top-title">${esc(ctx.t.latest)}</h2>
      <div class="top-list">${latest.map((s, i) => card(ctx, s, { variant: i === 0 ? 'default' : 'text', h: 3 }))}</div>
    </section>
  </div>
  ${slot(ctx, 'ad', 'home-after-hero')}
  <section class="hero-b__band section--band" style="margin-inline:calc(-1 * var(--gutter));padding-inline:var(--gutter);border-radius:var(--radius-lg)" aria-labelledby="band-title">
    <div class="section-head" style="border-top:0;padding-top:0;margin-bottom:0"><h2 id="band-title">${esc(ctx.t.mapTitle)}</h2><a class="more-link" href="map.html">${esc(ctx.t.exploreMap)} ${icon('arrow', { dir: true })}</a></div>
    <p class="muted" style="margin:var(--sp-2) 0 0">${esc(ctx.t.mapIntro)}</p>
    ${mapFull(ctx, 'band-map', { defaultPlace: 'kermanshah', withChips: true })}
  </section>
  ${forYou(ctx, { excludeId: L?.id })}
  <div class="blocks-2col">${SECTIONS.map((s) => sectionBlock(ctx, s, { compact: true }))}</div>
</div>
${newsletter(ctx)}`;
  return layout(ctx, { title: ctx.t.homeB, body, current: 'home' });
}

/* ======================= Article ======================= */
function sourcesBox(ctx, items) {
  return html`<section class="sources" aria-labelledby="sources-title">
  <h2 id="sources-title">${icon('doc')}${esc(ctx.t.sources)}</h2>
  <p>${esc(ctx.t.sourcesNote)}</p>
  <ol>${items.map((x) => `<li>${esc(x)}</li>`)}</ol>
</section>`;
}
function keyPoints(ctx, points) {
  // Launch: written/approved by the journalist. Phase two may add an AI draft + editor approval
  // here — keep the box and its label; only the "by" line would change.
  return html`<section class="key-points" aria-labelledby="kp-title">
  <div class="key-points__head"><h2 id="kp-title">${esc(ctx.t.keyPoints)}</h2><span class="key-points__by">${icon('edit')} ${esc(ctx.t.keyPointsNote)}</span></div>
  <ul>${points.map((p) => `<li>${esc(p)}</li>`)}</ul>
</section>`;
}
function figure(ctx, s, L) {
  return html`<figure class="figure figure--wide">
  <img src="${imgUrl(s)}" alt="${esc(imgAlt(ctx, s))}" width="1600" height="900" fetchpriority="high" decoding="async">
  <figcaption><span>${esc(L.caption)}</span><span class="credit">${esc(ctx.t.imageCredit)}</span></figcaption>
</figure>`;
}
function figureOf(img) {
  return html`<figure class="figure figure--wide">
  <img src="${esc(img.url)}" alt="${esc(img.alt)}" width="1600" height="900" decoding="async">
  <figcaption><span>${esc(img.caption)}</span><span class="credit">${esc(img.credit)}</span></figcaption>
</figure>`;
}
function follow(ctx, s) {
  return html`<section class="follow" aria-labelledby="follow-title">
  <h2 id="follow-title">${icon('bell')} ${esc(ctx.t.follow)}</h2>
  <div class="follow__btns">
    <button class="btn btn--secondary btn--sm" type="button" aria-disabled="true" aria-describedby="follow-note" data-follow>${esc(ctx.tr('followTopic', { topic: ctx.secName(s.section) }))}</button>
    ${s.place ? html`<button class="btn btn--secondary btn--sm" type="button" aria-disabled="true" aria-describedby="follow-note" data-follow>${esc(ctx.tr('followRegion', { place: ctx.placeName(s.place) }))}</button>` : ''}
  </div>
  <p id="follow-note" tabindex="-1">${esc(ctx.t.followNote)}</p>
</section>`;
}
function related(ctx, s) {
  const rel = STORIES.filter((x) => x.id !== s.id && (x.section === s.section || (s.place && x.place === s.place))).slice(0, 3);
  if (!rel.length) return '';
  return html`<section class="related" aria-labelledby="rel-title">
  <div class="section-head"><h2 id="rel-title">${esc(ctx.t.related)}</h2></div>
  <div class="section-block__grid">${rel.map((x) => card(ctx, x))}</div>
</section>`;
}

export function article(ctx, s) {
  return articleView(ctx, s, s.view);
}

/**
 * The article page from a story object. `v` lets the admin panel's preview render a story that is not in the
 * sample content (real body, sources, byline, image) with the SAME markup; with no `v` the output is the
 * public sample page, byte for byte.
 * v: { bodyHtml (sanitised), sources [string], author (display name or null = hidden byline), image {url, alt, caption, credit} | null }
 */
export function articleView(ctx, s, v = {}) {
  const L = s[ctx.lang];
  const place = s.place ? ctx.place(s.place) : null;
  const sources = v.sources ?? ctx.t.sourceTpl.map((x) => fill(x, { place: place.name[ctx.lang] }));
  const author = 'author' in v ? v.author : ctx.author(s.author);
  const paras = v.bodyHtml == null ? null : v.bodyHtml;
  const body = html`<div class="container">
<article class="article" aria-labelledby="article-title">
  <header class="article__header">
    <a class="tag" href="categories.html#${s.section}" style="width:fit-content">${esc(ctx.secName(s.section))}${place ? ` · ${esc(place.name[ctx.lang])}` : ''}</a>
    <h1 class="article__title" id="article-title">${esc(L.headline)}</h1>
    ${L.standfirst ? html`<p class="article__standfirst">${esc(L.standfirst)}</p>` : ''}
    <div class="article__meta">
      ${author ? html`<span>${esc(ctx.t.by)} <strong>${esc(author)}</strong></span>` : ''}
      <span>${esc(ctx.t.published)}: <time datetime="${s.published}">${esc(ctx.dateLong(s.published))}</time></span>
      <span>${esc(ctx.tr('minRead', { n: ctx.num(s.readMin) }))}</span>
    </div>
    ${s.corrected ? html`<p class="correction" style="margin:0">${icon('info')}<span><strong>${esc(ctx.tr('correctedOn', { date: ctx.dateLong(s.corrected) }))}.</strong> ${esc(L.correction)}</span></p>` : ''}
    ${keyPoints(ctx, L.keyPoints)}
  </header>
  ${'image' in v ? (v.image ? figureOf(v.image) : '') : figure(ctx, s, L)}
  <div class="prose">
    ${paras ?? html`${ctx.t.sampleBody.slice(0, 2).map((p) => `<p>${esc(p)}</p>`)}
    ${slot(ctx, 'paywall', 'article-after-p2')}
    ${ctx.t.sampleBody.slice(2).map((p) => `<p>${esc(p)}</p>`)}`}
  </div>
  ${follow(ctx, s)}
  ${sourcesBox(ctx, sources)}
  ${slot(ctx, 'ad', 'article-end')}
</article>
${related(ctx, s)}
</div>`;
  return layout(ctx, { title: L.headline, desc: L.standfirst, body });
}

/* ======================= Breaking article ======================= */
export function breakingArticle(ctx) {
  const b = BREAKING, L = b[ctx.lang];
  const body = html`<div class="container">
<article class="article" aria-labelledby="article-title">
  <header class="article__header">
    <span class="developing">${esc(ctx.t.breaking)}</span>
    <h1 class="article__title" id="article-title">${esc(L.headline)}</h1>
    <p class="article__standfirst">${esc(L.standfirst)}</p>
    <div class="article__meta">
      <span>${esc(ctx.t.by)} <strong>${esc(ctx.author(b.author))}</strong></span>
      <span>${esc(ctx.t.published)}: <time datetime="${b.published}">${esc(ctx.dateLong(b.published))}</time></span>
      <span>${esc(ctx.t.updatedAt)}: <time datetime="${L.updates[0].t}">${esc(ctx.time(L.updates[0].t))}</time></span>
    </div>
    <p class="confirm-line" style="margin:0">${icon('check')} ${esc(ctx.t.confirmedBy)} ${esc(b.confirmedBy)}, <time datetime="${b.confirmedAt}">${esc(ctx.time(b.confirmedAt))}</time></p>
    ${keyPoints(ctx, L.keyPoints)}
  </header>
  <section aria-labelledby="updates-title">
    <h2 id="updates-title" style="font-size:var(--fs-xl);margin-top:var(--sp-5)">${esc(ctx.t.liveUpdates)}</h2>
    <ol class="timeline" reversed>${L.updates.map((u) => `<li><time datetime="${u.t}">${esc(ctx.time(u.t))}</time><p style="margin:0">${esc(u.text)}</p></li>`)}</ol>
  </section>
  ${figure(ctx, b, L)}
  <div class="prose">${ctx.t.sampleBody.slice(0, 2).map((p) => `<p>${esc(p)}</p>`)}</div>
  ${sourcesBox(ctx, b.sources.map((x) => x[ctx.lang]))}
</article>
</div>`;
  return layout(ctx, { title: L.headline, desc: L.standfirst, body, withTicker: true });
}

/* ======================= All sections ======================= */
export function categories(ctx) {
  const body = html`<div class="container">
  <header class="page-head"><h1>${esc(ctx.t.categoriesTitle)}</h1><p>${esc(ctx.t.categoriesIntro)}</p></header>
  <ul class="cat-grid">${SECTIONS.map((sec) => {
    const latest = bySection(sec.id)[0];
    return html`<li class="cat" id="${sec.id}"><h2>${esc(sec.name[ctx.lang])}</h2><p>${esc(sec.desc[ctx.lang])}</p>
${latest ? `      <p class="tag tag--neutral" style="margin:var(--sp-2) 0 0">${esc(ctx.tr('latestIn', { section: sec.name[ctx.lang] }))}</p>\n      ${card(ctx, latest, { h: 3 })}` : ''}</li>`;
  })}</ul>
</div>`;
  return layout(ctx, { title: ctx.t.categoriesTitle, body, current: 'categories' });
}

/* ======================= Full map ======================= */
export function mapPage(ctx) {
  const body = html`<div class="container">
  <header class="page-head"><h1>${esc(ctx.t.mapTitle)}</h1><p>${esc(ctx.t.mapIntro)}</p></header>
  ${mapFull(ctx, 'full-map')}
  <section class="section" aria-labelledby="list-title">
    <div class="section-head"><h2 id="list-title">${esc(ctx.t.locationsList)}</h2></div>
    ${placeList(ctx)}
  </section>
</div>`;
  return layout(ctx, { title: ctx.t.mapTitle, body, current: 'map' });
}

/** The region is optional: without it the comma before it goes too. */
const placeIntro = (ctx, p) => fill(p.region[ctx.lang] ? ctx.t.placeIntro : ctx.t.placeIntro.replace(/[,،]\s*\{region\}/, ''), { place: p.name[ctx.lang], region: p.region[ctx.lang] });

export function placePage(ctx, p) {
  const stories = byPlace(p.id);
  const body = html`<div class="container">
  <a class="more-link" href="map.html#place=${p.id}">${icon('back', { dir: true })} ${esc(ctx.t.backToMap)}</a>
  <header class="page-head"><h1>${esc(ctx.tr('placeTitle', { place: p.name[ctx.lang] }))}</h1><p>${esc(placeIntro(ctx, p))}</p></header>
  <div class="section-block__grid">${stories.map((s) => card(ctx, s, { h: 2, standfirst: true }))}</div>
</div>`;
  return layout(ctx, { title: ctx.tr('placeTitle', { place: p.name[ctx.lang] }), body, current: 'map' });
}

/* ======================= About ======================= */
export function about(ctx) {
  const t = ctx.t;
  const body = html`<div class="container">
  <header class="page-head"><h1>${esc(t.aboutTitle)}</h1><p>${esc(t.aboutIntro)}</p></header>
  <nav aria-label="${esc(t.aboutTitle)}"><ul class="toc">${t.aboutSections.map((s) => `<li><a href="#${s.id}">${esc(s.h)}</a></li>`)}</ul></nav>
  ${t.aboutSections.map((s) => html`<section class="about-section" id="${s.id}" aria-labelledby="${s.id}-h"><h2 id="${s.id}-h">${esc(s.h)}</h2><div class="prose">${s.p.map((x) => `<p>${esc(x)}</p>`)}</div></section>`)}
</div>`;
  return layout(ctx, { title: t.aboutTitle, body, current: 'about' });
}

/* ======================= Contact ======================= */
export function contact(ctx) {
  const t = ctx.t;
  const err = `<div class="error-summary" data-error-summary tabindex="-1" role="alert" hidden><h2>${icon('alert')} ${esc(t.formErrorsTitle)}</h2><ul></ul></div>`;
  const body = html`<div class="container">
  <header class="page-head"><h1>${esc(t.contactTitle)}</h1><p>${esc(t.contactIntro)}</p></header>
  <div class="contact-layout">
    <form class="form-card" data-validate novalidate action="#" method="post" aria-labelledby="form-title">
      <h2 id="form-title" class="vh">${esc(t.contactTitle)}</h2>
      ${err}
      <div class="field"><label class="field__label" for="c-name">${esc(t.formName)}</label><input class="input" id="c-name" name="name" autocomplete="name" data-rule="name"></div>
      <div class="field"><label class="field__label" for="c-email">${esc(t.formEmail)}</label><input class="input" id="c-email" name="email" type="email" autocomplete="email" inputmode="email" dir="ltr" data-rule="email"></div>
      <div class="field"><label class="field__label" for="c-topic">${esc(t.formTopic)}</label>
        <select class="select" id="c-topic" name="topic" data-rule="topic"><option value="">${esc(t.topicChoose)}</option><option value="general">${esc(t.topicGeneral)}</option><option value="tip">${esc(t.topicTip)}</option><option value="correction">${esc(t.topicCorrection)}</option></select></div>
      <div class="field"><label class="field__label" for="c-msg">${esc(t.formMessage)}</label><textarea class="textarea" id="c-msg" name="message" data-rule="message"></textarea></div>
      <div class="field"><div class="check"><input type="checkbox" id="c-consent" name="consent" data-rule="consent"><label for="c-consent">${esc(t.formConsent)}</label></div></div>
      <p class="privacy-note" style="margin-top:var(--sp-4)">${icon('lock')}<span>${esc(t.formPrivacy)} <a href="privacy.html">${esc(t.footerPrivacy)}</a></span></p>
      <div class="form-actions"><button class="btn btn--primary" type="submit">${esc(t.formSend)}</button>
      <p class="form-status form-status--ok" data-form-status role="status" tabindex="-1" hidden>${icon('check')}${esc(t.formOk)}</p></div>
      <!-- BACK-END HOOK: not wired. Needs spam protection, consent logging and a secure route for sensitive tips. -->
    </form>
    <aside class="contact-routes" aria-label="${esc(t.contactTitle)}">${t.contactRoutes.map((r) => `<div class="route"><h2>${esc(r.h)}</h2><p>${esc(r.p)}</p></div>`)}</aside>
  </div>
</div>`;
  return layout(ctx, { title: t.contactTitle, body, current: 'contact' });
}

/* ======================= Search (sample, client-side) ======================= */
export function search(ctx) {
  const index = STORIES.map((s) => ({ h: s[ctx.lang].headline, s: s[ctx.lang].standfirst, sec: ctx.secName(s.section), place: s.place ? ctx.placeName(s.place) : '', date: ctx.dateShort(s.published), url: storyUrl(s) }));
  const body = html`<div class="container">
  <header class="page-head"><h1>${esc(ctx.t.searchTitle)}</h1><p>${esc(ctx.t.searchHint)}</p></header>
  <form class="search-form search-form--block" role="search" action="search.html" method="get" style="max-width:36rem">
    <label class="vh" for="search-page-q">${esc(ctx.t.searchLabel)}</label>
    <input id="search-page-q" name="q" type="search" placeholder="${esc(ctx.t.searchPlaceholder)}">
    <button type="submit">${icon('search')}<span class="vh">${esc(ctx.t.search)}</span></button>
  </form>
  <p id="search-summary" role="status" style="margin-top:var(--sp-4)"></p>
  <ul class="results" id="search-results"></ul>
  <script type="application/json" id="search-index">${JSON.stringify(index).replace(/</g, '\\u003c')}</script>
</div>`;
  return layout(ctx, { title: ctx.t.searchTitle, body });
}

/* ======================= Login (design-only stub) ======================= */
export function login(ctx) {
  const t = ctx.t;
  const body = html`<div class="container" style="max-width:28rem">
  <header class="page-head"><h1>${esc(t.loginTitle)}</h1></header>
  <p class="placeholder-note">${icon('info')}<span>${esc(t.loginNote)}</span></p>
  <form action="#" aria-describedby="login-note">
    <div class="field"><label class="field__label" for="l-email">${esc(t.formEmail)}</label><input class="input" id="l-email" type="email" dir="ltr" disabled></div>
    <div class="field"><label class="field__label" for="l-pass">${esc(t.password)}</label><input class="input" id="l-pass" type="password" disabled></div>
    <div class="form-actions"><button class="btn btn--primary btn--block" type="button" disabled>${esc(t.loginBtn)}</button></div>
  </form>
</div>`;
  return layout(ctx, { title: t.loginTitle, body });
}

/* ======================= Privacy (placeholder) ======================= */
export function privacy(ctx) {
  const t = ctx.t;
  const note = { en: 'The privacy notice will be written after the legal review of analytics and consent. This prototype sets no cookies, loads no third-party scripts or fonts, and sends no form data.', de: 'Die Datenschutzerklärung wird nach der rechtlichen Prüfung von Analyse und Einwilligung verfasst. Dieser Prototyp setzt keine Cookies, lädt keine Skripte oder Schriften von Drittanbietern und versendet keine Formulardaten.', fa: 'اطلاعیهٔ حریم خصوصی پس از بررسی حقوقی دربارهٔ آمار بازدید و رضایت کاربر نوشته می‌شود. این نسخهٔ آزمایشی هیچ کوکی‌ای ذخیره نمی‌کند، هیچ اسکریپت یا قلمی از سرویس‌های دیگر بارگذاری نمی‌کند و هیچ دادهٔ فرمی ارسال نمی‌کند.' }[ctx.lang];
  const body = html`<div class="container"><header class="page-head"><h1>${esc(t.footerPrivacy)}</h1></header><p class="placeholder-note">${icon('lock')}<span>${esc(note)}</span></p></div>`;
  return layout(ctx, { title: t.footerPrivacy, body });
}

/* ======================= Style guide ======================= */
export function styleguide(ctx) {
  const t = ctx.t;
  const sw = [['--c-ink', '#111111', 'Headlines / text'], ['--c-text-muted', '#4D4D4D', 'Meta, captions'], ['--c-surface-alt', '#F4F4F2', 'Light grey background'], ['--c-bg', '#FFFFFF', 'Background'],
    ['--c-brand', '#C8102E', 'Accent: links, buttons, markers'], ['--c-brand-hover', '#A50D26', 'Accent hover'], ['--c-error', '#A53A08', 'Errors (not brand red)'], ['--c-success', '#166534', 'Success'],
    ['--c-breaking-bg', '#1A1A1A', 'Breaking bar'], ['--c-breaking', '#F2A900', 'Breaking label'], ['--c-focus', '#1F5BD8', 'Focus ring'], ['--c-border-strong', '#767676', 'Form borders']];
  const s0 = STORIES[1];
  const body = html`<div class="container">
  <header class="page-head"><h1>${esc(t.styleguideTitle)}</h1><p>Tokens and component states. See docs/SPEC.md for the full spec and contrast table.</p></header>
  <section class="sg-block"><h2>Colour</h2><div class="sg-grid">${sw.map(([n, h, d]) => `<div class="swatch"><div class="swatch__chip" style="background:${h}"></div><div class="swatch__info"><strong>${d}</strong><code>${n}</code><code>${h}</code></div></div>`)}</div></section>
  <section class="sg-block"><h2>Type</h2>
    <div class="type-sample"><small>--fs-3xl · lead / article h1</small><span style="font-size:var(--fs-3xl);font-weight:700;line-height:var(--lh-tight)">${esc(s0[ctx.lang].headline)}</span></div>
    <div class="type-sample"><small>--fs-2xl · section title</small><span style="font-size:var(--fs-2xl);font-weight:700">${esc(ctx.secName('economy'))}</span></div>
    <div class="type-sample"><small>--fs-lg · card headline</small><span style="font-size:var(--fs-lg);font-weight:700">${esc(s0[ctx.lang].headline)}</span></div>
    <div class="type-sample"><small>--fs-body · article text (${ctx.lang === 'fa' ? 'Vazirmatn' : 'Source Serif 4'})</small><span class="prose">${esc(t.sampleBody[0])}</span></div>
    <div class="type-sample"><small>--fs-md · UI (${ctx.lang === 'fa' ? 'Vazirmatn' : 'Inter'})</small><span>${esc(t.newsletterText)}</span></div>
    <div class="type-sample"><small>--fs-sm · meta</small><span class="muted" style="font-size:var(--fs-sm)">${esc(ctx.dateLong(s0.published))}</span></div>
  </section>
  <section class="sg-block"><h2>Buttons</h2>
    ${['primary', 'secondary'].map((v) => `<div class="sg-row" style="margin-bottom:var(--sp-4)">${[['default', ''], ['hover', 'is-hover'], ['focus', 'is-focus'], ['active', 'is-active']].map(([l, c]) => `<div class="sg-state"><button class="btn btn--${v} ${c}" type="button">${esc(t.subscribe)}</button>${l}</div>`).join('')}<div class="sg-state"><button class="btn btn--${v}" type="button" disabled>${esc(t.subscribe)}</button>${esc(t.disabled)}</div></div>`)}
  </section>
  <section class="sg-block"><h2>Form fields</h2><div class="grid">
    <div class="md-span-4 lg-span-4 field"><label class="field__label" for="sg1">${esc(t.formName)}</label><input class="input" id="sg1"></div>
    <div class="md-span-4 lg-span-4 field"><label class="field__label" for="sg2">${esc(t.formEmail)}</label><input class="input is-focus" id="sg2" value="name@example.com" dir="ltr"></div>
    <div class="md-span-4 lg-span-4 field field--error"><label class="field__label" for="sg3">${esc(t.formEmail)}</label><input class="input" id="sg3" value="name@" aria-invalid="true" aria-describedby="sg3e" dir="ltr"><p class="field__error" id="sg3e">${icon('alert')}${esc(t.errEmailInvalid)}</p></div>
    <div class="md-span-4 lg-span-4 field"><label class="field__label" for="sg4">${esc(t.formName)}</label><input class="input" id="sg4" disabled value="${esc(t.disabled)}"></div>
  </div></section>
  <section class="sg-block"><h2>Tags, links, notes</h2><div class="sg-row"><span class="tag">${esc(ctx.secName('culture'))}</span><a href="#">${esc(t.readMore)}</a><span class="pill pill--sample">${esc(t.sample)}</span></div>
    <p class="placeholder-note" style="margin-top:var(--sp-4)">${icon('info')}<span>${esc(t.forYouPlaceholder)}</span></p>
    <p class="form-status form-status--error">${icon('alert')}${esc(t.errEmailInvalid)}</p>
    <p class="form-status form-status--ok" style="margin-top:var(--sp-3)">${icon('check')}${esc(t.newsletterOk)}</p>
  </section>
  <section class="sg-block"><h2>Cards</h2><div class="section-block__grid">${card(ctx, STORIES[2], { standfirst: true })}${card(ctx, STORIES[3], { variant: 'compact' })}${card(ctx, STORIES[4], { variant: 'text' })}</div></section>
  <section class="sg-block"><h2>Key points + sources</h2><div class="article" style="margin:0">${keyPoints(ctx, s0[ctx.lang].keyPoints)}${sourcesBox(ctx, t.sourceTpl.map((x) => fill(x, { place: ctx.placeName(s0.place) })))}</div></section>
  <section class="sg-block"><h2>Slots (preview)</h2><p>Visible here only; hidden in production. <code>?slots=1</code> reveals them on any page.</p>
    <div style="display:grid;gap:var(--sp-3)"><div class="slot" style="display:grid;place-items:center;min-height:80px;border:2px dashed #b26b00;border-radius:6px;color:#6b4100">${esc(t.slotAd)}</div><div class="slot" style="display:grid;place-items:center;min-height:80px;border:2px dashed var(--c-focus);border-radius:6px;color:#173f94">${esc(t.slotPaywall)}</div></div></section>
</div>`;
  return layout(ctx, { title: t.styleguideTitle, body });
}

/* ======================= Root hub (language chooser) ======================= */
export function hub() {
  const langs = ['en', 'de', 'fa'].map((l) => {
    const t = I18N[l];
    return `<li><a class="hub__lang" href="${l}/index.html" lang="${l}" dir="${t.dir}" hreflang="${l}"><strong>${esc(t.langName)}</strong><span class="muted">${esc(t.footerTagline)}</span></a></li>`;
  }).join('');
  return `<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ParawNews – choose a language</title><meta name="robots" content="noindex, nofollow">
<link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="assets/css/main.css"></head>
<body><main class="hub"><div class="hub__card">
<div style="display:flex;align-items:center;gap:12px"><svg class="brand__mark" style="width:48px;height:48px" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="#C8102E"/><path d="M10 45 L25 24 L32 33 L38 26 L54 45 Z" fill="#fff"/></svg><span class="brand__word"><span class="brand__name" style="font-size:2.25rem">ParawNews</span><span class="brand__rule"></span></span></div>
${LIVE ? '<h1 class="vh">Choose a language</h1>' : `<h1 style="font-size:var(--fs-2xl)">Front-end prototype · v0.1</h1>
<p class="muted" style="margin:0">Choose a language. All content is sample content.</p>`}
<ul class="hub__langs">${langs}</ul>
${LIVE ? '' : `<h2 style="font-size:var(--fs-md)">Review shortcuts (English)</h2>
<ul class="hub__links"><li><a href="en/index.html">Homepage A</a></li><li><a href="en/home-b.html">Homepage B</a></li><li><a href="en/breaking.html">Breaking state</a></li><li><a href="en/breaking-article.html">Breaking article</a></li><li><a href="en/article-c1.html">Article</a></li><li><a href="en/map.html">Full map</a></li><li><a href="en/categories.html">All sections</a></li><li><a href="en/styleguide.html">Style guide</a></li><li><a href="fa/index.html?slots=1" lang="fa">فارسی + slots</a></li></ul>
`}</div></main></body></html>
`;
}
