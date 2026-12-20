// Categories & content types (v0.8.0; phase 5 had only the six sections with an on/off switch).
//   #/sections        categories + nested subcategories (up to 3 levels): counts link to the filtered story list;
//                     chief editor + administrator create, rename, move (parent), reorder (up/down), (de)activate.
//   #/sections/types  content types (News, Article, Report, ...): same actions, flat list.
//   #/sections/places locations (v0.9.0): names, optional region, coordinates; same actions, flat list.
// Nothing is ever deleted (convention: no hard delete on normal screens); stories keep a deactivated category/type.
// Rules live in domain/taxonomy.js so this screen and the mock (later the .NET API) refuse the same input.
import { html, icon, render, $ } from '../ui/dom.js';
import { t, fmtNum, getLang } from '../i18n/index.js';
import { can } from '../config/permissions.js';
import { toast, hint, announce } from '../ui/components.js';
import { state } from '../state.js';
import { api } from '../api/index.js';
import { LANGS, MAX_DEPTH, slugify, validateTermInput, checkParent, treeOrder, ancestors, descendants, movedOrder, pathName, isSelectable } from '../domain/taxonomy.js';
import { validatePlaceInput, parseCoord, mapPosition } from '../domain/places.js';

export const title = () => t('nav.sections');

const listLink = (id, status) => `#/articles?section=${encodeURIComponent(id)}${status ? `&status=${status}` : ''}`;
const nameIn = (x) => x?.name?.[getLang()] || x?.name?.fa || x?.id || '';
let view = 'categories';
let sections = [];
let types = [];
let places = [];
const listOf = (kind) => (kind === 'ct' ? types : kind === 'pl' ? places : sections);
const PERM = { cat: 'section.manage', ct: 'contentType.manage', pl: 'place.manage' };

function tabs(active) {
  const items = [
    { id: 'categories', href: '#/sections', label: t('tax.tab.categories') },
    { id: 'types', href: '#/sections/types', label: t('tax.tab.types') },
    { id: 'places', href: '#/sections/places', label: t('tax.tab.places') },
  ];
  return html`<nav class="tabs" aria-label="${t('tax.tabs')}"><ul>${items.map((i) => html`<li><a href="${i.href}" ${i.id === active ? html`aria-current="page"` : ''}>${i.label}</a></li>`)}</ul></nav>`;
}

const stateBadge = (active, hiddenByParent) => (!active
  ? html`<span class="badge badge--unpublished">${t('sec.inactive')}</span>`
  : hiddenByParent ? html`<span class="badge badge--draft">${t('sec.parentInactive')}</span>`
    : html`<span class="badge badge--approved">${t('sec.active')}</span>`);

function moveButtons(kind, item, sibs) {
  const i = sibs.indexOf(item.id);
  const name = nameIn(item);
  return html`<button type="button" class="btn btn--ghost btn--sm btn--icon" data-action="${kind}-move" data-dir="up" data-id="${item.id}" aria-label="${t('sec.moveUp', { name })}" ${i <= 0 ? html`disabled` : ''}>${icon('up')}</button>
    <button type="button" class="btn btn--ghost btn--sm btn--icon" data-action="${kind}-move" data-dir="down" data-id="${item.id}" aria-label="${t('sec.moveDown', { name })}" ${i === sibs.length - 1 ? html`disabled` : ''}>${icon('down')}</button>`;
}

// ---------------------------------------------------------------- categories
function categoriesView(manage) {
  const rows = treeOrder(sections);
  const sibsOf = (s) => rows.filter((x) => (x.parentId || null) === (s.parentId || null)).map((x) => x.id);
  return html`${hint('sections', t('sec.hintTitle'), manage ? t('sec.hintAdmin') : t('sec.hintEditor'))}
  ${manage ? html`<p><button type="button" class="btn btn--primary" data-action="cat-new" aria-haspopup="dialog">${icon('plus')}${t('sec.new')}</button></p>` : ''}
  <div class="table-wrap" tabindex="0" role="region" aria-labelledby="sec-table-cap"><table class="table table--stack tax-table">
    <caption id="sec-table-cap" class="vh">${t('tax.tab.categories')}</caption>
    <thead><tr><th scope="col">${t('sec.col.name')}</th><th scope="col">${t('sec.col.slug')}</th><th scope="col">${t('sec.col.published')}</th><th scope="col">${t('sec.col.unpublished')}</th><th scope="col">${t('sec.col.inProgress')}</th><th scope="col">${t('sec.col.state')}</th>${manage ? html`<th scope="col">${t('list.col.actions')}</th>` : ''}</tr></thead>
    <tbody>${rows.map((s) => {
      const name = nameIn(s);
      const parent = ancestors(sections, s.id)[0];
      const hiddenByParent = s.active && !isSelectable(sections, s.id);
      return html`<tr data-section="${s.id}" class="tax-row tax-row--l${s.depth}">
      <th scope="row" data-label="${t('sec.col.name')}"><span class="tax-name">${s.depth > 1 ? html`<span class="tax-branch" aria-hidden="true"></span>` : ''}<a href="${listLink(s.id)}">${name}</a></span>
        ${parent ? html`<span class="tbl-sub">${pathName(sections, s.id, getLang())}<span class="vh"> · ${t('sec.level', { n: fmtNum(s.depth) })}</span></span>` : s.description?.[getLang()] ? html`<span class="tbl-sub">${s.description[getLang()]}</span>` : ''}</th>
      <td data-label="${t('sec.col.slug')}"><code dir="ltr">${s.slug || s.id}</code></td>
      <td data-label="${t('sec.col.published')}"><a href="${listLink(s.id, 'published')}" aria-label="${t('sec.aria.published', { n: fmtNum(s.counts?.published || 0), name })}">${fmtNum(s.counts?.published || 0)}</a></td>
      <td data-label="${t('sec.col.unpublished')}"><a href="${listLink(s.id, 'unpublished')}" aria-label="${t('sec.aria.unpublished', { n: fmtNum(s.counts?.unpublished || 0), name })}">${fmtNum(s.counts?.unpublished || 0)}</a></td>
      <td data-label="${t('sec.col.inProgress')}">${fmtNum(s.counts?.inProgress || 0)}</td>
      <td data-label="${t('sec.col.state')}">${stateBadge(s.active, hiddenByParent)}</td>
      ${manage ? html`<td data-label="${t('list.col.actions')}"><div class="tbl-actions">
        <button type="button" class="btn btn--secondary btn--sm" data-action="cat-edit" data-id="${s.id}" aria-haspopup="dialog" aria-label="${t('sec.editOf', { name })}">${icon('edit')}${t('sec.edit')}</button>
        ${s.depth < MAX_DEPTH ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="cat-sub" data-id="${s.id}" aria-haspopup="dialog" aria-label="${t('sec.newSubOf', { name })}">${icon('plus')}${t('sec.newSub')}</button>` : ''}
        ${moveButtons('cat', s, sibsOf(s))}
        <button type="button" class="btn btn--ghost btn--sm" data-action="sec-toggle" data-id="${s.id}" aria-haspopup="dialog">${s.active ? t('sec.deactivate') : t('sec.activate')}<span class="vh">: ${name}</span></button>
      </div></td>` : ''}
    </tr>`;
    })}</tbody>
  </table></div>
  ${manage ? '' : html`<p class="field__hint">${icon('lock')}${t('sec.onlyAdmin')}</p>`}`;
}

// ---------------------------------------------------------------- content types
function typesView(manage) {
  const ids = types.map((c) => c.id);
  return html`${hint('content-types', t('ct.hintTitle'), manage ? t('ct.hintManage') : t('ct.hintView'))}
  ${manage ? html`<p><button type="button" class="btn btn--primary" data-action="ct-new" aria-haspopup="dialog">${icon('plus')}${t('ct.new')}</button></p>` : ''}
  <div class="table-wrap" tabindex="0" role="region" aria-labelledby="ct-table-cap"><table class="table table--stack tax-table">
    <caption id="ct-table-cap" class="vh">${t('tax.tab.types')}</caption>
    <thead><tr><th scope="col">${t('ct.col.name')}</th><th scope="col">${t('sec.col.slug')}</th><th scope="col">${t('ct.col.stories')}</th><th scope="col">${t('sec.col.state')}</th>${manage ? html`<th scope="col">${t('list.col.actions')}</th>` : ''}</tr></thead>
    <tbody>${types.map((c) => {
      const name = nameIn(c);
      return html`<tr data-type="${c.id}">
      <th scope="row" data-label="${t('ct.col.name')}">${name}<span class="tbl-sub">${LANGS.filter((l) => l !== getLang()).map((l) => c.name[l]).join(' · ')}</span></th>
      <td data-label="${t('sec.col.slug')}"><code dir="ltr">${c.slug}</code></td>
      <td data-label="${t('ct.col.stories')}"><a href="#/articles?type=${encodeURIComponent(c.id)}" aria-label="${t('ct.aria.stories', { n: fmtNum(c.counts?.articles || 0), name })}">${fmtNum(c.counts?.articles || 0)}</a></td>
      <td data-label="${t('sec.col.state')}">${stateBadge(c.active, false)}</td>
      ${manage ? html`<td data-label="${t('list.col.actions')}"><div class="tbl-actions">
        <button type="button" class="btn btn--secondary btn--sm" data-action="ct-edit" data-id="${c.id}" aria-haspopup="dialog" aria-label="${t('sec.editOf', { name })}">${icon('edit')}${t('sec.edit')}</button>
        ${moveButtons('ct', c, ids)}
        <button type="button" class="btn btn--ghost btn--sm" data-action="ct-toggle" data-id="${c.id}" aria-haspopup="dialog">${c.active ? t('sec.deactivate') : t('sec.activate')}<span class="vh">: ${name}</span></button>
      </div></td>` : ''}
    </tr>`;
    })}</tbody>
  </table></div>
  ${manage ? '' : html`<p class="field__hint">${icon('lock')}${t('ct.hintView')}</p>`}`;
}

// ---------------------------------------------------------------- locations
const fmtCoord = (n) => fmtNum(n, { maximumFractionDigits: 6 });
function placesView(manage) {
  const ids = places.map((p) => p.id);
  return html`${hint('places', t('pl.hintTitle'), manage ? t('pl.hintManage') : t('pl.hintView'))}
  ${manage ? html`<p><button type="button" class="btn btn--primary" data-action="pl-new" aria-haspopup="dialog">${icon('plus')}${t('pl.new')}</button></p>` : ''}
  <div class="table-wrap" tabindex="0" role="region" aria-labelledby="pl-table-cap"><table class="table table--stack tax-table">
    <caption id="pl-table-cap" class="vh">${t('tax.tab.places')}</caption>
    <thead><tr><th scope="col">${t('pl.col.name')}</th><th scope="col">${t('pl.col.coords')}</th><th scope="col">${t('sec.col.slug')}</th><th scope="col">${t('ct.col.stories')}</th><th scope="col">${t('sec.col.state')}</th>${manage ? html`<th scope="col">${t('list.col.actions')}</th>` : ''}</tr></thead>
    <tbody>${places.map((p) => {
      const name = nameIn(p);
      const region = p.region?.[getLang()] || p.region?.fa || '';
      return html`<tr data-place="${p.id}">
      <th scope="row" data-label="${t('pl.col.name')}">${name}<span class="tbl-sub">${region ? html`${region} · ` : ''}${LANGS.filter((l) => l !== getLang()).map((l) => p.name[l]).join(' · ')}</span></th>
      <td data-label="${t('pl.col.coords')}"><span dir="ltr">${fmtCoord(p.lat)}, ${fmtCoord(p.lon)}</span>${p.x == null ? html`<span class="tbl-sub">${t('pl.offMap')}</span>` : ''}</td>
      <td data-label="${t('sec.col.slug')}"><code dir="ltr">${p.slug}</code></td>
      <td data-label="${t('ct.col.stories')}"><a href="#/articles?place=${encodeURIComponent(p.id)}" aria-label="${t('ct.aria.stories', { n: fmtNum(p.counts?.articles || 0), name })}">${fmtNum(p.counts?.articles || 0)}</a></td>
      <td data-label="${t('sec.col.state')}">${stateBadge(p.active, false)}</td>
      ${manage ? html`<td data-label="${t('list.col.actions')}"><div class="tbl-actions">
        <button type="button" class="btn btn--secondary btn--sm" data-action="pl-edit" data-id="${p.id}" aria-haspopup="dialog" aria-label="${t('sec.editOf', { name })}">${icon('edit')}${t('sec.edit')}</button>
        ${moveButtons('pl', p, ids)}
        <button type="button" class="btn btn--ghost btn--sm" data-action="pl-toggle" data-id="${p.id}" aria-haspopup="dialog">${p.active ? t('sec.deactivate') : t('sec.activate')}<span class="vh">: ${name}</span></button>
      </div></td>` : ''}
    </tr>`;
    })}</tbody>
  </table></div>
  ${manage ? '' : html`<p class="field__hint">${icon('lock')}${t('pl.hintView')}</p>`}`;
}

export async function render_(main, { sub } = {}) {
  view = sub === 'types' ? 'types' : sub === 'places' ? 'places' : 'categories';
  [sections, types, places] = await Promise.all([api.listSections(), api.listContentTypes(), api.listPlaces()]);
  if (!main.isConnected) return;
  const manage = can(state.me, PERM[{ types: 'ct', places: 'pl' }[view] || 'cat']);
  const intro = { types: 'ct.intro', places: 'pl.intro' }[view] || 'sec.intro';
  render(main, html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.sections')}</h1><p class="muted">${t(intro)}</p></div></div>
  ${tabs(view)}
  ${view === 'types' ? typesView(manage) : view === 'places' ? placesView(manage) : categoriesView(manage)}
  <dialog class="dialog" id="sec-dialog" aria-labelledby="sec-d-title"><form method="dialog" data-form="sec-toggle"></form></dialog>
  <dialog class="dialog dialog--wide" id="tax-dialog" aria-labelledby="tax-d-title"><form method="dialog" data-form="tax" novalidate></form></dialog>`);
}
export { render_ as render };

/** After saving: refresh the editor lookups (pickers follow at once) and redraw this screen. */
async function refresh(focusSel) {
  [state.sections, state.contentTypes, state.places] = await Promise.all([api.listSections(), api.listContentTypes(), api.listPlaces()]);
  const main = $('#main');
  if (!main) return;
  await render_(main, { sub: view === 'categories' ? undefined : view });
  if (focusSel) $(focusSel)?.focus();
}
const errText = (e) => { const k = `err.${e?.problem?.code}`; return t(k) === k ? t('err.generic') : t(k); };

// ---------------------------------------------------------------- activate / deactivate (both kinds)
let pending = null; // { kind: 'cat' | 'ct' | 'pl', id }
export function openToggle(id, kind = 'cat') {
  const list = listOf(kind);
  const s = list.find((x) => x.id === id);
  if (!s) return;
  pending = { kind, id };
  const name = nameIn(s);
  const subs = kind === 'cat' ? descendants(sections, id).length : 0;
  const used = kind === 'cat' ? (s.counts?.published || 0) + (s.counts?.unpublished || 0) + (s.counts?.inProgress || 0) : (s.counts?.articles || 0);
  const pre = { ct: 'ct', pl: 'pl' }[kind] || 'sec';
  const help = t(`${pre}.${s.active ? 'deactivateHelp' : 'activateHelp'}`);
  render($('#sec-dialog form'), html`<h2 id="sec-d-title">${s.active ? t('sec.deactivate') : t('sec.activate')}: ${name}</h2>
    <p>${help}</p>
    ${s.active && used ? html`<p>${t(`${pre}.inUse`, { n: fmtNum(used) })}</p>` : ''}
    ${s.active && subs ? html`<p class="notice notice--warn">${icon('alert')}<span>${t('sec.subsWarn', { n: fmtNum(subs) })}</span></p>` : ''}
    <div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${s.active ? t('sec.deactivate') : t('sec.activate')}</button>
    <button class="btn btn--ghost" type="submit" value="cancel">${t('move.cancel')}</button></div>`);
  $('#sec-dialog').showModal();
}

export async function submitToggle(form, submitter) {
  $('#sec-dialog').close();
  const p = pending;
  pending = null;
  if (submitter?.value !== 'ok' || !p) return;
  const s = listOf(p.kind).find((x) => x.id === p.id);
  if (!s) return;
  try {
    if (p.kind === 'ct') await api.updateContentType(s.id, { active: !s.active }, { revision: s.revision });
    else if (p.kind === 'pl') await api.updatePlace(s.id, { active: !s.active }, { revision: s.revision });
    else await api.updateSection(s.id, { active: !s.active }, { revision: s.revision });
    toast(t(s.active ? 'sec.done.deactivated' : 'sec.done.activated', { name: nameIn(s) }), 'success');
  } catch (e) {
    toast(errText(e), 'info');
  }
  await refresh(`[data-action="${p.kind === 'cat' ? 'sec' : p.kind}-toggle"][data-id="${p.id}"]`);
}

// ---------------------------------------------------------------- reorder (up / down buttons, keyboard friendly)
export async function move(kind, id, direction) {
  const list = listOf(kind);
  const item = list.find((x) => x.id === id);
  const ordered = movedOrder(list, id, direction);
  if (!item || !ordered) return;
  try {
    if (kind === 'ct') await api.reorderContentTypes({ orderedIds: ordered });
    else if (kind === 'pl') await api.reorderPlaces({ orderedIds: ordered });
    else await api.reorderSections({ parentId: item.parentId || null, orderedIds: ordered });
    announce(t('sec.moved', { name: nameIn(item) }));
  } catch (e) {
    toast(errText(e), 'info');
  }
  // keep focus on the same button; if it is now disabled (top / bottom), on its partner
  await refresh();
  const sel = (d) => `[data-action="${kind}-move"][data-id="${id}"][data-dir="${d}"]`;
  const btn = $(sel(direction));
  (btn && !btn.disabled ? btn : $(sel(direction === 'up' ? 'down' : 'up')))?.focus();
}

// ---------------------------------------------------------------- create / edit dialog (both kinds)
let editing = null; // { kind, id | null, parentId, opener }

function nameField(l, value, prefix = 'n', field = 'name', required = true) {
  const id = `tax-${prefix}-${l}`;
  return html`<div class="field" data-tfield="${field}.${l}"><label class="field__label" for="${id}">${t(`lang.${l}`)}${required ? '' : html` <span class="muted">${t('pl.optional')}</span>`}</label>
    <input class="input" id="${id}" name="${field}-${l}" lang="${l}" dir="${l === 'fa' ? 'rtl' : 'ltr'}" maxlength="60" ${required ? html`required` : ''} value="${value || ''}" aria-describedby="${id}-err">
    <p class="field__error" id="${id}-err" hidden></p></div>`;
}

function coordField(name, label, hintKey, value) {
  const id = `tax-${name}`;
  return html`<div class="field" data-tfield="${name}"><label class="field__label" for="${id}">${label}</label>
    <input class="input input--coord" id="${id}" name="${name}" dir="ltr" inputmode="decimal" autocomplete="off" spellcheck="false" required value="${value ?? ''}" aria-describedby="${id}-hint ${id}-err">
    <p class="field__hint" id="${id}-hint">${t(hintKey)}</p>
    <p class="field__error" id="${id}-err" hidden></p></div>`;
}

/** Live hint under the coordinates: where the point falls on the sample map (or that it is outside it). */
function updateMapHint(form) {
  const el = form.querySelector('#tax-maphint');
  if (!el) return;
  const lat = parseCoord(form.lat.value), lon = parseCoord(form.lon.value);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { el.textContent = t('pl.mapHintEmpty'); return; }
  el.textContent = mapPosition(lat, lon) ? t('pl.mapHintOn') : t('pl.mapHintOff');
}

/** Parents a category may move under: not itself, not below itself, and the result stays within MAX_DEPTH. */
function parentOptions(id) {
  return treeOrder(sections).filter((s) => !checkParent(sections, id || undefined, s.id));
}

export function openDialog(kind, id = null, { parentId = null } = {}) {
  const list = listOf(kind);
  const item = id ? list.find((x) => x.id === id) : null;
  editing = { kind, id: item?.id || null, opener: document.activeElement, slugTouched: Boolean(item) };
  const parent = kind === 'cat' ? (item ? item.parentId : parentId) || '' : '';
  const heading = kind === 'pl'
    ? (item ? t('pl.editTitle', { name: nameIn(item) }) : t('pl.new'))
    : kind === 'ct' ? (item ? t('ct.editTitle', { name: nameIn(item) }) : t('ct.new'))
    : item ? t('sec.editTitle', { name: nameIn(item) })
      : parentId ? t('sec.newSubTitle', { parent: pathName(sections, parentId, getLang()) }) : t('sec.newTitle');
  render($('#tax-dialog form'), html`<h2 id="tax-d-title">${heading}</h2>
    <div class="error-summary" id="tax-errors" tabindex="-1" hidden></div>
    <fieldset class="fieldset"><legend>${t('tax.names')}</legend>${LANGS.map((l) => nameField(l, item?.name?.[l]))}</fieldset>
    <div class="field" data-tfield="slug"><label class="field__label" for="tax-slug">${t('tax.slug')}</label>
      <input class="input" id="tax-slug" name="slug" dir="ltr" maxlength="60" required autocomplete="off" spellcheck="false" value="${item?.slug || ''}" aria-describedby="tax-slug-hint tax-slug-err">
      <p class="field__hint" id="tax-slug-hint">${t('tax.slugHint')}${item ? html` ${t('tax.slugIdHint', { id: item.id })}` : ''}</p>
      <p class="field__error" id="tax-slug-err" hidden></p></div>
    ${kind === 'cat' ? html`<div class="field" data-tfield="parentId"><label class="field__label" for="tax-parent">${t('sec.parent')}</label>
      <select class="select" id="tax-parent" name="parentId" aria-describedby="tax-parent-hint tax-parent-err">
        <option value="">${t('sec.parentNone')}</option>
        ${parentOptions(item?.id).map((s) => html`<option value="${s.id}" ${s.id === parent ? html`selected` : ''}>${pathName(sections, s.id, getLang())}</option>`)}
      </select>
      <p class="field__hint" id="tax-parent-hint">${t('sec.parentHint')}</p>
      <p class="field__error" id="tax-parent-err" hidden></p></div>` : ''}
    ${kind === 'pl' ? html`<fieldset class="fieldset"><legend>${t('pl.region')}</legend><p class="field__hint">${t('pl.regionHint')}</p>${LANGS.map((l) => nameField(l, item?.region?.[l], 'r', 'region', false))}</fieldset>
    <fieldset class="fieldset"><legend>${t('pl.coords')}</legend>
      <p class="field__hint">${t('pl.coordsHint')}</p>
      <div class="coord-grid">${coordField('lat', t('pl.lat'), 'pl.latHint', item?.lat)}${coordField('lon', t('pl.lon'), 'pl.lonHint', item?.lon)}</div>
      <p class="field__hint" id="tax-maphint" aria-live="polite"></p>
      ${item?.counts?.articles ? html`<p class="notice notice--info">${icon('info')}<span>${t('pl.updatesStories', { n: fmtNum(item.counts.articles) })}</span></p>` : ''}
    </fieldset>` : ''}
    <div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${item ? t('sec.save') : t({ ct: 'ct.create', pl: 'pl.create' }[kind] || 'sec.create')}</button>
    <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>`);
  const form = $('#tax-dialog form');
  // Slug follows the English name until the person types in the slug field themselves.
  form.querySelector('#tax-n-en').addEventListener('input', (e) => { if (!editing?.slugTouched) form.slug.value = slugify(e.target.value); });
  form.slug.addEventListener('input', () => { if (editing) editing.slugTouched = true; });
  if (kind === 'pl') { for (const f of [form.lat, form.lon]) f.addEventListener('input', () => updateMapHint(form)); updateMapHint(form); }
  $('#tax-dialog').showModal();
  form.querySelector('#tax-n-fa').focus();
}

function showErrors(errors) {
  const box = $('#tax-errors');
  document.querySelectorAll('#tax-dialog .field__error').forEach((e) => { e.hidden = true; });
  document.querySelectorAll('#tax-dialog [aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const keys = Object.keys(errors);
  if (!keys.length) { box.hidden = true; return; }
  const msg = (v) => t(Array.isArray(v) ? v[0] : v);
  for (const k of keys) {
    const wrap = document.querySelector(`#tax-dialog [data-tfield="${k}"]`);
    const err = wrap?.querySelector('.field__error');
    if (err) { err.hidden = false; render(err, html`${icon('alert')}<span>${msg(errors[k])}</span>`); wrap.querySelector('input,select')?.setAttribute('aria-invalid', 'true'); }
  }
  const prefixOf = (k) => (k.startsWith('name.') ? `${t(`lang.${k.slice(5)}`)}: ` : k.startsWith('region.') ? `${t('pl.region')} (${t(`lang.${k.slice(7)}`)}): ` : '');
  render(box, html`<h3>${t('err.summary')}</h3><ul>${keys.map((k) => html`<li>${prefixOf(k)}${msg(errors[k])}</li>`)}</ul>`);
  box.hidden = false;
  box.focus();
}

export async function submitDialog(form, submitter) {
  const dlg = $('#tax-dialog');
  const ed = editing;
  if (submitter?.value !== 'ok' || !ed) { dlg.close(); editing = null; ed?.opener?.focus?.(); return; }
  const list = listOf(ed.kind);
  const item = ed.id ? list.find((x) => x.id === ed.id) : null;
  const input = { name: Object.fromEntries(LANGS.map((l) => [l, form[`name-${l}`].value.trim()])), slug: form.slug.value.trim() };
  if (ed.kind === 'pl') {
    input.region = Object.fromEntries(LANGS.map((l) => [l, form[`region-${l}`].value.trim()]));
    input.lat = parseCoord(form.lat.value);
    input.lon = parseCoord(form.lon.value);
  }
  const others = list.filter((x) => x.id !== item?.id);
  const errors = (ed.kind === 'pl' ? validatePlaceInput(input, others) : validateTermInput(input, others)) || {};
  if (ed.kind === 'cat') {
    input.parentId = form.parentId.value || null;
    const perr = checkParent(sections, item?.id, input.parentId);
    if (perr) errors.parentId = perr;
  }
  if (Object.keys(errors).length) return showErrors(errors);
  let saved;
  try {
    if (ed.kind === 'ct') saved = item ? await api.updateContentType(item.id, input, { revision: item.revision }) : await api.createContentType(input);
    else if (ed.kind === 'pl') saved = item ? await api.updatePlace(item.id, input, { revision: item.revision }) : await api.createPlace(input);
    else if (item) saved = await api.updateSection(item.id, { name: input.name, slug: input.slug, ...((input.parentId || null) !== (item.parentId || null) ? { parentId: input.parentId } : {}) }, { revision: item.revision });
    else saved = await api.createSection(input);
  } catch (e) {
    if (e.problem?.errors) return showErrors(e.problem.errors);
    toast(errText(e), 'info');
    return;
  }
  dlg.close();
  editing = null;
  const pre = { ct: 'ct', pl: 'pl' }[ed.kind] || 'sec';
  toast(t(`${pre}.done.${item ? 'saved' : 'created'}`, { name: nameIn(saved) }), 'success');
  await refresh(`[data-action="${ed.kind}-edit"][data-id="${saved.id}"]`);
}
