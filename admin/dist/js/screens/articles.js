// Articles list: filters (category incl. subcategories, content type, status, language version, author, date), search, sort, pagination,
// and "change section" (move, or tag under two sections) without rewriting. Filters live in the URL
// (#/articles?section=tech&page=2) so a filtered view can be bookmarked or shared.
import { html, icon, render, $ } from '../ui/dom.js';
import { t, nameOf, fmtDateTime, fmtNum } from '../i18n/index.js';
import { can } from '../config/permissions.js';
import { canEditArticle } from '../config/permissions.js';
import { statusBadge, langChip, emptyState, pager, hint, toast } from '../ui/components.js';
import { state, person, sectionPath, sectionOptions, typeName, placeName, placeLabelOf } from '../state.js';
import { treeOrder } from '../domain/taxonomy.js';
import { api } from '../api/index.js';
import { displayHeadline } from './dashboard.js';

export const title = () => t('nav.articles');

const STATUSES = ['draft', 'in_review', 'approved', 'scheduled', 'published', 'unpublished'];
const LANGS = ['fa', 'en', 'de'];
const TSTATUS = ['not_started', 'draft', 'awaiting_review', 'approved'];
const SORTS = ['-updatedAt', 'deadline', '-publishedAt'];
const FILTER_KEYS = ['q', 'section', 'type', 'place', 'status', 'lang', 'authorId', 'from', 'to', 'sort', 'page'];

export function parseQuery(qs = '') {
  const p = new URLSearchParams(qs);
  return Object.fromEntries(FILTER_KEYS.map((k) => [k, p.get(k) || '']).filter(([, v]) => v));
}
function toHash(f) {
  const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '' && v != null));
  const s = p.toString();
  return `#/articles${s ? `?${s}` : ''}`;
}
/** UI filter -> API query (contract parameters). */
function toApiQuery(f) {
  const q = { page: f.page || 1, pageSize: 20, sort: SORTS.includes(f.sort) ? f.sort : '-updatedAt' };
  if (f.q) q.q = f.q;
  if (f.section) q.section = f.section;
  if (f.type) q.type = f.type;
  if (f.place) q.place = f.place;
  if (f.status) q.status = f.status;
  if (f.authorId) q.authorId = f.authorId;
  if (f.lang) { const [language, languageStatus] = f.lang.split(':'); q.language = language; if (languageStatus) q.languageStatus = languageStatus; }
  if (f.from) q.from = new Date(`${f.from}T00:00:00`).toISOString();
  if (f.to) q.to = new Date(`${f.to}T23:59:59`).toISOString();
  return q;
}

const opt = (value, label, current) => html`<option value="${value}" ${String(current || '') === value ? html`selected` : ''}>${label}</option>`;

function filtersForm(f) {
  const me = state.me;
  const authors = state.people.filter((p) => ['reporter', 'editor', 'chief'].includes(p.role));
  return html`<form class="filters" data-form="article-filters" role="search" aria-label="${t('list.filters')}">
  <div class="filters__search field">
    <label class="field__label" for="f-q">${t('list.search')}</label>
    <div class="search-row"><input class="input" id="f-q" name="q" type="search" value="${f.q || ''}" dir="auto" autocomplete="off"><button class="btn btn--secondary" type="submit">${icon('search')}<span>${t('list.searchBtn')}</span></button></div>
  </div>
  <div class="filters__grid">
    <div class="field"><label class="field__label" for="f-section">${t('list.section')}</label>
      <select class="select" id="f-section" name="section">${opt('', t('list.anySection'), f.section)}${treeOrder(state.sections).map((s) => opt(s.id, sectionPath(s.id), f.section))}</select></div>
    <div class="field"><label class="field__label" for="f-type">${t('ct.type')}</label>
      <select class="select" id="f-type" name="type">${opt('', t('list.anyType'), f.type)}${state.contentTypes.map((c) => opt(c.id, typeName(c.id), f.type))}</select></div>
    <div class="field"><label class="field__label" for="f-place">${t('side.place')}</label>
      <select class="select" id="f-place" name="place">${opt('', t('list.anyPlace'), f.place)}${state.places.map((p) => opt(p.id, placeLabelOf(p.id), f.place))}</select></div>
    <div class="field"><label class="field__label" for="f-status">${t('list.status')}</label>
      <select class="select" id="f-status" name="status">${opt('', t('list.anyStatus'), f.status)}${STATUSES.map((s) => opt(s, t(`status.${s}`), f.status))}</select></div>
    <div class="field"><label class="field__label" for="f-lang">${t('list.language')}</label>
      <select class="select" id="f-lang" name="lang">${opt('', t('list.anyLanguage'), f.lang)}${LANGS.map((l) => html`<optgroup label="${t(`lang.${l}`)}">${TSTATUS.map((s) => opt(`${l}:${s}`, t('list.langStatusOpt', { lang: t(`lang.${l}`), status: t(`tstatus.${s}`) }), f.lang))}</optgroup>`)}</select></div>
    ${can(me, 'article.view.all') ? html`<div class="field"><label class="field__label" for="f-author">${t('list.author')}</label>
      <select class="select" id="f-author" name="authorId">${opt('', t('list.anyAuthor'), f.authorId)}${authors.map((p) => opt(p.id, nameOf(p), f.authorId))}</select></div>` : ''}
    <div class="field"><label class="field__label" for="f-from">${t('list.from')}</label><input class="input" id="f-from" name="from" type="date" value="${f.from || ''}" dir="ltr"></div>
    <div class="field"><label class="field__label" for="f-to">${t('list.to')}</label><input class="input" id="f-to" name="to" type="date" value="${f.to || ''}" dir="ltr"></div>
    <div class="field"><label class="field__label" for="f-sort">${t('list.sort')}</label>
      <select class="select" id="f-sort" name="sort">${SORTS.map((s) => opt(s, t(`list.sort.${s}`), f.sort || '-updatedAt'))}</select></div>
  </div>
  <div class="filters__actions">
    <button class="btn btn--secondary" type="submit">${t('list.apply')}</button>
    <a class="btn btn--ghost" href="#/articles">${t('list.clear')}</a>
  </div>
</form>`;
}

function row(a) {
  const me = state.me;
  const h = displayHeadline(a);
  const editable = canEditArticle(me, { ...a });
  const langs = LANGS.map((l) => [l, a.languageStatus[l]]).filter(([, s]) => s !== 'not_started');
  return html`<tr>
  <td data-label="${t('list.col.headline')}"><a class="tbl-title" href="#/articles/${a.id}" lang="${h.lang}" dir="${h.dir}">${h.text}</a>
    <span class="tbl-sub">${a.placeId ? placeName(a.placeId) : ''}${a.placeId ? ' · ' : ''}${a.bylineHidden ? t('byline.hidden') : nameOf(person(a.authorId))}${a.isBreaking ? html` · <strong class="tbl-breaking">${icon('bolt')}${t('dash.breaking')}</strong>` : ''}</span></td>
  <td data-label="${t('list.col.section')}">${a.sectionIds.map((s, i) => html`<span class="sec-chip${i ? ' sec-chip--second' : ''}">${sectionPath(s)}</span>`)}</td>
  <td data-label="${t('list.col.type')}">${typeName(a.typeId)}</td>
  <td data-label="${t('list.col.status')}">${statusBadge(a.status)}</td>
  <td data-label="${t('list.col.languages')}"><span class="chips">${langs.map(([l, s]) => langChip(l, s))}</span></td>
  <td data-label="${t('list.col.updated')}"><time datetime="${a.updatedAt}">${fmtDateTime(a.updatedAt)}</time></td>
  <td data-label="${t('list.col.actions')}"><div class="tbl-actions">
    <a class="btn btn--secondary btn--sm" href="#/articles/${a.id}" aria-label="${t(editable ? 'list.editOf' : 'list.open', { title: h.text })}">${icon(editable ? 'edit' : 'doc')}${t(editable ? 'list.edit' : 'list.open')}</a>
    ${can(me, 'article.moveSection') ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="move-section" data-id="${a.id}" aria-label="${t('list.sectionsOf', { title: h.text })}">${icon('layers')}${t('list.sections')}</button>` : ''}
  </div></td>
</tr>`;
}

let lastPage = null;
let lastFilters = {};

export async function render_(main, { query = '' } = {}) {
  const f = parseQuery(query);
  lastFilters = f;
  const canWrite = can(state.me, 'article.create');
  render(main, html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.articles')}</h1></div>
  ${canWrite ? html`<a class="btn btn--primary" href="#/articles/new">${icon('plus')}${t('dash.new')}</a>` : ''}</div>
  ${hint('articles', t('hint.list.title'), t('hint.list.body'))}
  ${filtersForm(f)}
  <div id="results" aria-live="polite"><p class="loading">${t('loading')}</p></div>
  ${moveDialog()}`);
  const res = await api.listArticles(toApiQuery(f));
  lastPage = res;
  render($('#results', main), html`<p class="results-count">${t('list.count', { count: fmtNum(res.total) })}</p>
  ${res.items.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-label="${t('nav.articles')}"><table class="table table--stack">
    <thead><tr><th scope="col">${t('list.col.headline')}</th><th scope="col">${t('list.col.section')}</th><th scope="col">${t('list.col.type')}</th><th scope="col">${t('list.col.status')}</th><th scope="col">${t('list.col.languages')}</th><th scope="col">${t('list.col.updated')}</th><th scope="col"><span class="vh">${t('list.col.actions')}</span></th></tr></thead>
    <tbody>${res.items.map(row)}</tbody></table></div>${pager(res, 'articles-page')}`
    : html`${emptyState(t('list.empty'), 'search')}<p><a href="#/articles">${t('list.clear')}</a></p>`}`);
}
export { render_ as render };

// ---------- change-section dialog (native <dialog>: focus trap, Escape and focus return built in) ----------
function moveDialog() {
  return html`<dialog class="dialog" id="move-dialog" aria-labelledby="move-title">
  <form method="dialog" data-form="move-section">
    <h2 id="move-title">${t('move.title')}</h2>
    <p class="muted">${t('move.intro')}</p>
    <p class="dialog__subject" id="move-subject" dir="auto"></p>
    <div class="field"><label class="field__label" for="mv-primary">${t('move.primary')}</label>
      <select class="select" id="mv-primary" name="primary"></select></div>
    <div class="field"><label class="field__label" for="mv-secondary">${t('move.secondary')}</label>
      <select class="select" id="mv-secondary" name="secondary"></select>
      <p class="field__error" id="mv-error" hidden></p></div>
    <div class="dialog__actions">
      <button class="btn btn--primary" type="submit" value="save">${t('move.save')}</button>
      <button class="btn btn--secondary" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button>
    </div>
  </form>
</dialog>`;
}

let moving = null;
export function openMove(id) {
  const a = lastPage?.items.find((x) => x.id === id);
  const dlg = $('#move-dialog');
  if (!a || !dlg) return;
  moving = a;
  $('#move-subject').textContent = displayHeadline(a).text;
  // options per story: categories that can be chosen now + the ones it already has (even if switched off since)
  const opts = sectionOptions(a.sectionIds).map((s) => html`<option value="${s.id}">${sectionPath(s.id)}</option>`);
  render($('#mv-primary'), html`${opts}`);
  render($('#mv-secondary'), html`<option value="">${t('move.none')}</option>${opts}`);
  $('#mv-primary').value = a.sectionIds[0];
  $('#mv-secondary').value = a.sectionIds[1] || '';
  $('#mv-error').hidden = true;
  dlg.showModal();
}

export async function submitMove(form, submitter) {
  const dlg = $('#move-dialog');
  if (submitter?.value !== 'save') { dlg.close(); return; }
  const primary = form.primary.value;
  const secondary = form.secondary.value;
  const err = $('#mv-error');
  if (secondary && secondary === primary) {
    err.hidden = false; render(err, html`${icon('alert')}<span>${t('move.same')}</span>`);
    form.secondary.setAttribute('aria-invalid', 'true'); form.secondary.focus();
    return;
  }
  form.secondary.removeAttribute('aria-invalid');
  const full = await api.getArticle(moving.id);
  await api.updateArticle(moving.id, { sectionIds: secondary ? [primary, secondary] : [primary] }, { revision: full.revision });
  dlg.close();
  toast(t('move.done'), 'success');
  const main = $('#main');
  await render_(main, { query: new URLSearchParams(lastFilters).toString() });
}

/** Filter form submit / pager -> new URL (back button works). */
export function applyFilters(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  location.hash = toHash({ ...data, page: '' });
}
export function goPage(page) { location.hash = toHash({ ...lastFilters, page: String(page) }); }
