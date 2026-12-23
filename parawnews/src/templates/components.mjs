// Reusable UI components. Every component is direction-neutral (logical CSS);
// only the map uses physical coordinates, because geography must not mirror.
import { esc, html, icon, PLACES, STORIES, SECTIONS, byPlace, bySection, storyUrl, imgUrl, imgAlt, hasImage, LIVE } from './helpers.mjs';

/* ---------------- story card ---------------- */
export function card(ctx, s, { variant = 'default', standfirst = false, h = 3, eager = false } = {}) {
  const L = s[ctx.lang];
  const media = variant === 'text' || !hasImage(s) ? '' :
    `<figure class="card__media"><img src="${imgUrl(s)}" alt="${esc(imgAlt(ctx, s))}" width="1600" height="900" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async"></figure>`;
  const body = html`<h${h} class="card__title"><a href="${storyUrl(s)}">${esc(L.headline)}</a></h${h}>
    ${standfirst ? `<p class="card__standfirst">${esc(L.standfirst)}</p>` : ''}
    <div class="card__meta"><a class="tag" href="categories.html#${s.section}">${esc(ctx.secName(s.section))}</a><time datetime="${s.published}">${esc(ctx.dateShort(s.published))}</time></div>`;
  if (variant === 'compact') return html`<article class="card card--compact">${media}<div class="card__body">${body}</div></article>`;
  return html`<article class="card${variant === 'text' ? ' card--text' : ''}">${body}${media}</article>`;
}

/* ---------------- lead story ---------------- */
export function lead(ctx, s, { split = false } = {}) {
  const L = s[ctx.lang];
  return html`<article class="lead${split ? ' lead--split' : ''}">
${hasImage(s) ? `  <figure class="card__media"><img src="${imgUrl(s)}" alt="${esc(imgAlt(ctx, s))}" width="1600" height="900" fetchpriority="high" decoding="async"></figure>\n` : ''}  <a class="tag" href="categories.html#${s.section}" style="position:relative;z-index:2;width:fit-content">${esc(ctx.secName(s.section))}${s.place ? ` · ${esc(ctx.placeName(s.place))}` : ''}</a>
  <h2 class="lead__title"><a href="${storyUrl(s)}">${esc(L.headline)}</a></h2>
  <p class="lead__standfirst">${esc(L.standfirst)}</p>
  <div class="card__meta"><time datetime="${s.published}">${esc(ctx.dateLong(s.published))}</time><span>${esc(ctx.tr('minRead', { n: ctx.num(s.readMin) }))}</span></div>
</article>`;
}

/* ---------------- ad / paywall slots (prepared, never shown in production) ---------------- */
export function slot(ctx, type, id) {
  return `<!-- SLOT ${type.toUpperCase()}: ${id} — reserved for a later phase, hidden by default. Reveal with ?slots=1 -->
<aside class="slot slot--${type}" data-slot="${id}" aria-hidden="true">${esc(type === 'ad' ? ctx.t.slotAd : ctx.t.slotPaywall)} · <code>${id}</code></aside>`;
}

/* ---------------- map ---------------- */
function placePanels(ctx, mapId, { closeable = true } = {}) {
  return PLACES.map((p) => {
    const stories = byPlace(p.id).slice(0, 3);
    const hid = `${mapId}-${p.id}-h`;
    return html`<div class="map-panel__place" data-place-panel="${p.id}" hidden>
      <div class="map-panel__head">
        <div><h3 id="${hid}" tabindex="-1">${esc(ctx.tr('storiesFrom', { place: p.name[ctx.lang] }))}</h3>
        <p class="map-panel__region" style="margin:0">${p.region[ctx.lang] ? `${esc(p.region[ctx.lang])} · ` : ''}${esc(ctx.tr('storyCount', { n: ctx.num(byPlace(p.id).length) }))}</p></div>
        ${closeable ? `<button class="icon-btn" type="button" data-panel-close>${icon('close')}<span class="vh">${esc(ctx.t.closePanel)}</span></button>` : ''}
      </div>
      <ul class="map-panel__list">${stories.map((s) => `<li><a href="${storyUrl(s)}">${esc(s[ctx.lang].headline)}</a><div class="card__meta"><span class="tag">${esc(ctx.secName(s.section))}</span><time datetime="${s.published}">${esc(ctx.dateShort(s.published))}</time></div></li>`)}</ul>
      <a class="more-link" href="place-${p.id}.html">${esc(ctx.tr('allStoriesFor', { place: p.name[ctx.lang] }))} ${icon('arrow', { dir: true })}</a>
    </div>`;
  }).join('');
}

function markers(ctx, mapId, focusable) {
  // compact map: markers are pointer shortcuts only (chips below are the keyboard/SR path)
  const a11y = focusable ? '' : ' tabindex="-1" aria-hidden="true"';
  return html`<ul class="map__markers"${focusable ? ` aria-label="${esc(ctx.t.locationsList)}"` : ' aria-hidden="true"'}>${PLACES.filter((p) => p.x != null).map((p) => {
    const name = p.name[ctx.lang];
    const labelStart = p.labelSide === 'start' ? ' map__label--start' : ''; // avoid label collisions
    return `<li style="--x:${p.x}%;--y:${p.y}%"><button class="map__marker" type="button" data-place="${p.id}" data-map-id="${mapId}" aria-expanded="false" aria-controls="${mapId}-panel"${a11y}><span class="map__dot"></span><span class="map__label${labelStart}">${esc(name)}</span>${focusable ? `<span class="vh"> – ${esc(ctx.tr('storyCount', { n: ctx.num(byPlace(p.id).length) }))}</span>` : ''}</button></li>`;
  })}</ul>`;
}

function mapFrame(ctx, mapId, variant, focusable, defaultPlace = '') {
  return html`<div class="map map--${variant}" id="${mapId}" data-map data-variant="${variant}" data-panel="${mapId}-panel"${defaultPlace ? ` data-default="${defaultPlace}"` : ''}>
    <div class="map__frame">
      <img class="map__base" src="../assets/img/map-base.svg" alt="" width="800" height="520" decoding="async">
      ${markers(ctx, mapId, focusable)}
    </div>
    <p class="map__note">${esc(ctx.t.mapSchematic)}</p>
  </div>`;
}

function chips(ctx, mapId) {
  return html`<ul class="chips" aria-label="${esc(ctx.t.locationsList)}">${PLACES.map((p) =>
    `<li><button class="chip" type="button" data-place="${p.id}" data-map-id="${mapId}" aria-expanded="false" aria-controls="${mapId}-panel">${esc(p.name[ctx.lang])}</button></li>`)}</ul>`;
}

/** Compact homepage map card (Option A) */
export function mapCompact(ctx, mapId = 'home-map') {
  return html`<section class="map-card" aria-labelledby="${mapId}-title">
  <div class="map-card__head"><h2 id="${mapId}-title">${icon('pin')}${esc(ctx.t.mapTitle)}</h2><p>${esc(ctx.t.mapIntro)}</p></div>
  ${mapFrame(ctx, mapId, 'compact', false)}
  <section class="map-panel" id="${mapId}-panel" data-sheet aria-label="${esc(ctx.t.panelLabel)}" hidden><div class="map-panel__handle" aria-hidden="true"></div>${placePanels(ctx, mapId)}</section>
  ${chips(ctx, mapId)}
  <a class="btn btn--primary" href="map.html">${esc(ctx.t.exploreMap)} ${icon('arrow', { dir: true })}</a>
</section>`;
}

/** Full map with side panel (map page + Option B band) */
export function mapFull(ctx, mapId = 'full-map', { defaultPlace = '', withChips = false } = {}) {
  return html`<div class="map-layout">
  <div>${mapFrame(ctx, mapId, 'full', true, defaultPlace)}${withChips ? `<div style="margin-top:var(--sp-3)">${chips(ctx, mapId)}</div>` : ''}</div>
  <section class="map-panel" id="${mapId}-panel" data-sheet aria-label="${esc(ctx.t.panelLabel)}">
    <div class="map-panel__handle" aria-hidden="true"></div>
    <div class="map-panel__empty">${icon('pin')}<p style="margin:0">${esc(ctx.t.mapIntro)}</p></div>
    ${placePanels(ctx, mapId)}
  </section>
</div>`;
}

/** List alternative for every location (screen readers, keyboard, no-JS) */
export function placeList(ctx) {
  return html`<ul class="place-list">${PLACES.map((p) => html`<li><h3><a href="place-${p.id}.html">${esc(p.name[ctx.lang])}</a> <span class="muted" style="font-weight:400;font-size:var(--fs-sm)">${esc(p.region[ctx.lang])}</span></h3>
    <ul>${byPlace(p.id).map((s) => `<li><a href="${storyUrl(s)}">${esc(s[ctx.lang].headline)}</a></li>`)}</ul></li>`)}</ul>`;
}

/* ---------------- personalised strip ---------------- */
const READER = { en: { place: 'berlin', section: 'tech' }, de: { place: 'munich', section: 'sports' }, fa: { place: 'kermanshah', section: 'culture' } };
export function forYou(ctx, { excludeId } = {}) {
  if (LIVE) return ''; // a fixed list of sample stories: nothing to show before there is a real, consented service
  const r = READER[ctx.lang];
  const picks = STORIES.filter((s) => s.id !== excludeId && (s.place === r.place || s.section === r.section)).slice(0, 4);
  return html`<section class="section for-you" aria-labelledby="for-you-title">
  <div class="for-you__head"><h2 id="for-you-title">${esc(ctx.t.forYou)}</h2>
  <p class="muted" style="margin:0">${esc(ctx.tr('forYouBasis', { place: ctx.placeName(r.place), topic: ctx.secName(r.section) }))}</p></div>
  <!-- PERSONALISATION HOOK: replace this fixed list with the recommendation service (needs consent; see docs/ASSUMPTIONS-AND-QUESTIONS.md) -->
  <p class="placeholder-note">${icon('info')}<span>${esc(ctx.t.forYouPlaceholder)}</span></p>
  <div class="rail">${picks.map((s) => card(ctx, s))}</div>
</section>`;
}

/* ---------------- section blocks ---------------- */
export function sectionBlock(ctx, sec, { compact = false } = {}) {
  const items = bySection(sec.id).slice(0, 3);
  if (!items.length) return '';
  const name = sec.name[ctx.lang];
  return html`<section class="section-block" aria-labelledby="sec-${sec.id}">
  <div class="section-head"><h2 id="sec-${sec.id}"><a href="categories.html#${sec.id}">${esc(name)}</a></h2>
  <a class="more-link" href="categories.html#${sec.id}">${esc(ctx.tr('viewSection', { section: name }))} ${icon('arrow', { dir: true })}</a></div>
  <div class="section-block__grid">${items.map((s, i) => card(ctx, s, { variant: compact && i > 0 ? 'compact' : 'default' }))}</div>
</section>`;
}

/* ---------------- newsletter ---------------- */
export function newsletter(ctx) {
  const t = ctx.t;
  return html`<section class="section--band newsletter-band" aria-labelledby="nl-title">
  <div class="container newsletter">
    <div><h2 id="nl-title">${esc(t.newsletterTitle)}</h2><p style="margin:var(--sp-2) 0 0">${esc(t.newsletterText)}</p></div>
    <form class="newsletter__form" data-validate novalidate action="#" method="post">
      <label class="field__label" for="nl-email">${esc(t.emailLabel)}</label>
      <div class="newsletter__row">
        <input class="input" id="nl-email" name="email" type="email" autocomplete="email" inputmode="email" dir="ltr" data-rule="email" aria-describedby="nl-note">
        <button class="btn btn--primary" type="submit">${esc(t.subscribe)}</button>
      </div>
      <p class="newsletter__note" id="nl-note">${esc(t.newsletterNote)}</p>
      <p class="form-status form-status--ok" data-form-status role="status" tabindex="-1" hidden>${icon('check')}${esc(t.newsletterOk)}</p>
    </form>
  </div>
</section>`;
}

export { SECTIONS };
