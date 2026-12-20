// Media library (phase 5). Browse, search, edit alt text / caption / credit per language, archive (never delete).
// Upload: every check runs in the browser (type by content, size, minimum width, required alt / caption / credit),
// then the call stops at "Not connected yet" because there is no file storage. Nothing pretends to be saved.
import { html, icon, render, $ } from '../ui/dom.js';
import { t, fmtDateTime, nameOf, fmtNum, getLang } from '../i18n/index.js';
import { can } from '../config/permissions.js';
import { APP_CONFIG } from '../config/app-config.js';
import { validateMediaFile, validateMediaMeta, MEDIA_LIMITS } from '../domain/media-rules.js';
import { notConnected, toast, emptyState, hint, pager } from '../ui/components.js';
import { state, person } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('nav.media');
const LANGS = ['fa', 'en', 'de'];
const DIR = { fa: 'rtl', en: 'ltr', de: 'ltr' };
let items = [];
let lastQuery = {};
let openId = null;
let previewUrl = null;

const errText = (e) => { const k = `err.${e?.problem?.code}`; return t(k) === k ? t('err.generic') : t(k); };
const mb = (bytes) => fmtNum(Math.max(0.1, Math.round((bytes / (1024 * 1024)) * 10) / 10));

export function parseQuery(qs = '') {
  const p = new URLSearchParams(qs);
  return { q: (p.get('q') || '').trim(), status: p.get('status') === 'archived' ? 'archived' : 'active', page: Number(p.get('page')) || 1 };
}

export async function render_(main, { query = '' } = {}) {
  const f = parseQuery(query);
  lastQuery = f;
  const res = await api.listMedia({ q: f.q || undefined, status: f.status, page: f.page, pageSize: 24 });
  if (!main.isConnected) return cleanup;
  items = res.items;
  const l = getLang();
  render(main, html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.media')}</h1><p class="muted">${t('med.intro')}</p></div>
    ${can(state.me, 'media.upload') ? html`<button type="button" class="btn btn--primary" data-action="med-upload" aria-haspopup="dialog">${icon('plus')}${t('media.upload')}</button>` : ''}</div>
  ${hint('media', t('med.hintTitle'), t('med.hintBody'))}
  <form class="filters filters--inline" data-form="med-filters" role="search" aria-label="${t('med.filters')}">
    <div class="filters__grid">
      <div class="field"><label class="field__label" for="mf-q">${t('med.search')}</label><input class="input" id="mf-q" name="q" value="${f.q}" dir="auto" autocomplete="off"></div>
      <div class="field"><label class="field__label" for="mf-status">${t('med.show')}</label><select class="select" id="mf-status" name="status">
        <option value="active" ${f.status === 'active' ? html`selected` : ''}>${t('med.status.active')}</option>
        <option value="archived" ${f.status === 'archived' ? html`selected` : ''}>${t('med.status.archived')}</option></select></div>
    </div>
    <div class="filters__actions"><button class="btn btn--secondary" type="submit">${t('list.apply')}</button><a class="btn btn--ghost" href="#/media">${t('list.clear')}</a></div>
  </form>
  <p class="results-count" aria-live="polite">${t('med.count', { count: fmtNum(res.total) })}</p>
  ${items.length ? html`<ul class="media-grid media-grid--lib">${items.map((m) => html`<li class="media-card">
    <img src="${m.url}" alt="${m.alt[l] || m.alt.fa}" loading="lazy" width="320" height="180">
    <div class="media-card__body">
      <p class="media-card__caption" dir="auto">${m.caption[l] || m.caption.fa || html`<span class="muted">${t('med.noCaption')}</span>`}</p>
      <p class="media-pick__credit">${t('media.credit', { credit: m.credit })}</p>
      <button type="button" class="btn btn--secondary btn--sm" data-action="med-open" data-id="${m.id}" aria-haspopup="dialog">${t('med.details')}<span class="vh">: ${m.alt[l] || m.alt.fa}</span></button>
    </div></li>`)}</ul>${pager(res, 'med-page')}` : emptyState(t(f.status === 'archived' ? 'med.emptyArchived' : 'media.empty'), 'image')}
  <dialog class="dialog dialog--wide" id="med-dialog" aria-labelledby="med-d-title"><form method="dialog" data-form="med" novalidate></form></dialog>
  <dialog class="dialog dialog--wide" id="up-dialog" aria-labelledby="up-title"><form method="dialog" data-form="med-up" novalidate></form></dialog>`);
  return cleanup;
}
export { render_ as render };

function cleanup() { if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = null; }

const toHash = (f) => { const p = new URLSearchParams(Object.entries(f).filter(([k, v]) => v && !(k === 'status' && v === 'active') && !(k === 'page' && v === 1))); return `#/media${p.toString() ? `?${p}` : ''}`; };
export function applyFilters(form) { const d = Object.fromEntries(new FormData(form).entries()); location.hash = toHash({ q: d.q.trim(), status: d.status, page: 1 }); }
export const goPage = (page) => { location.hash = toHash({ ...lastQuery, page: Number(page) }); };

function textFields(prefix, m, readonly) {
  const ro = readonly ? html`readonly` : '';
  return html`${['alt', 'caption'].map((k) => html`<fieldset class="fieldset"><legend>${t(`med.${k}`)}</legend>
    <p class="field__hint">${t(`med.${k}Hint`)}</p>
    <div class="med-langs">${LANGS.map((l) => html`<div class="field" data-mfield="${k}.${l}"><label class="field__label" for="${prefix}-${k}-${l}">${t(`lang.${l}`)}${l === 'fa' ? html` <span class="req">${t('brk.required')}</span>` : ''}</label>
      ${k === 'alt' ? html`<input class="input" id="${prefix}-${k}-${l}" name="${k}-${l}" lang="${l}" dir="${DIR[l]}" maxlength="${MEDIA_LIMITS.alt}" value="${m?.[k]?.[l] || ''}" ${ro} aria-describedby="${prefix}-${k}-${l}-err">`
        : html`<textarea class="textarea" id="${prefix}-${k}-${l}" name="${k}-${l}" rows="2" lang="${l}" dir="${DIR[l]}" maxlength="${MEDIA_LIMITS.caption}" ${ro} aria-describedby="${prefix}-${k}-${l}-err">${m?.[k]?.[l] || ''}</textarea>`}
      <p class="field__error" id="${prefix}-${k}-${l}-err" hidden></p></div>`)}</div></fieldset>`)}
  <div class="field" data-mfield="credit"><label class="field__label" for="${prefix}-credit">${t('med.creditLabel')} <span class="req">${t('brk.required')}</span></label>
    <input class="input" id="${prefix}-credit" name="credit" dir="auto" maxlength="${MEDIA_LIMITS.credit}" value="${m?.credit || ''}" ${ro} aria-describedby="${prefix}-credit-err">
    <p class="field__error" id="${prefix}-credit-err" hidden></p></div>`;
}

function readText(form) {
  const get = (n) => form[n]?.value.trim() || '';
  return { alt: Object.fromEntries(LANGS.map((l) => [l, get(`alt-${l}`)])), caption: Object.fromEntries(LANGS.map((l) => [l, get(`caption-${l}`)])), credit: get('credit') };
}

function showErrors(dialogSel, errors) {
  const dlg = $(dialogSel);
  dlg.querySelectorAll('.field__error').forEach((e) => { e.hidden = true; });
  dlg.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const box = dlg.querySelector('.error-summary');
  const keys = Object.keys(errors || {});
  if (!keys.length) { box.hidden = true; return; }
  for (const k of keys) {
    const wrap = dlg.querySelector(`[data-mfield="${k}"]`);
    const err = wrap?.querySelector('.field__error');
    if (err) { err.hidden = false; render(err, html`${icon('alert')}<span>${t(errors[k])}</span>`); wrap.querySelector('input,textarea')?.setAttribute('aria-invalid', 'true'); }
  }
  render(box, html`<h3>${t('err.summary')}</h3><ul>${keys.map((k) => html`<li><a href="#" data-action="med-focus" data-key="${k}">${t(`med.field.${k.split('.')[0]}`)}${k.includes('.') ? ` (${t(`lang.${k.split('.')[1]}`)})` : ''}: ${t(errors[k])}</a></li>`)}</ul>`);
  box.hidden = false;
  box.focus();
}
export function focusField(dialogSel, key) { $(dialogSel)?.querySelector(`[data-mfield="${key}"] input, [data-mfield="${key}"] textarea`)?.focus(); }

// ---------------------------------------------------------------- details
export function openDetails(id) {
  const m = items.find((x) => x.id === id);
  if (!m) return;
  openId = id;
  const canEdit = can(state.me, 'media.upload');
  const canArchive = can(state.me, 'media.archive');
  const l = getLang();
  render($('#med-dialog form'), html`<h2 id="med-d-title">${t('med.details')}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    <div class="med-detail">
      <figure class="med-detail__img"><img src="${m.url}" alt="${m.alt[l] || m.alt.fa}" width="480" height="270">
        <figcaption><dl class="med-facts">
          <dt>${t('med.file')}</dt><dd dir="ltr">${m.fileName || m.id}</dd>
          <dt>${t('med.type')}</dt><dd dir="ltr">${m.mimeType}${m.width ? ` · ${m.width}×${m.height}` : ''}${m.sizeBytes ? ` · ${mb(m.sizeBytes)} MB` : ''}</dd>
          <dt>${t('med.uploaded')}</dt><dd>${nameOf(person(m.uploadedBy)) || '—'} · <time datetime="${m.createdAt}">${fmtDateTime(m.createdAt)}</time></dd>
          <dt>${t('med.state')}</dt><dd>${t(`med.status.${m.status}`)}</dd>
        </dl></figcaption></figure>
      <div>${textFields('md', m, !canEdit)}${canEdit ? '' : html`<p class="field__hint">${icon('lock')}${t('med.readOnly')}</p>`}</div>
    </div>
    <div class="dialog__actions">
      ${canEdit ? html`<button class="btn btn--primary" type="submit" value="save">${t('med.save')}</button>` : ''}
      ${canArchive ? html`<button class="btn btn--secondary" type="submit" value="${m.status === 'active' ? 'archive' : 'restore'}">${m.status === 'active' ? t('med.archive') : t('med.restore')}</button>` : ''}
      <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('med.close')}</button>
    </div>
    ${canArchive && m.status === 'active' ? html`<p class="field__hint">${t('med.archiveHint')}</p>` : ''}`);
  $('#med-dialog').showModal();
}

export async function submitDetails(form, submitter) {
  const dlg = $('#med-dialog');
  const v = submitter?.value;
  const m = items.find((x) => x.id === openId);
  if (!m || !['save', 'archive', 'restore'].includes(v)) { dlg.close(); openId = null; return; }
  let patch;
  if (v === 'save') {
    patch = readText(form);
    const errors = validateMediaMeta(patch);
    if (errors) return showErrors('#med-dialog', errors);
  } else patch = { status: v === 'archive' ? 'archived' : 'active' };
  try {
    await api.updateMedia(m.id, patch, { revision: m.revision });
  } catch (e) {
    if (e.problem?.errors) return showErrors('#med-dialog', e.problem.errors);
    toast(errText(e), 'info');
    return;
  }
  dlg.close();
  openId = null;
  toast(t(`med.done.${v}`), 'success');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

// ---------------------------------------------------------------- upload (checks only; storage not connected)
export function openUpload() {
  cleanup();
  const cfg = APP_CONFIG.media;
  render($('#up-dialog form'), html`<h2 id="up-title">${t('media.upload')}</h2>
    <p>${t('med.uploadIntro', { max: fmtNum(cfg.maxBytes / (1024 * 1024)), width: fmtNum(cfg.minWidth) })}</p>
    <div class="error-summary" tabindex="-1" hidden></div>
    <div class="med-detail">
      <div>
        <div class="field" data-mfield="file"><label class="field__label" for="up-file">${t('med.fileLabel')} <span class="req">${t('brk.required')}</span></label>
          <input class="input" id="up-file" name="file" type="file" accept="${cfg.types.join(',')}" aria-describedby="up-file-hint up-file-err">
          <p class="field__hint" id="up-file-hint">${t('med.fileHint')}</p>
          <p class="field__error" id="up-file-err" hidden></p></div>
        <figure class="med-detail__img" id="up-preview" hidden><img alt="" id="up-preview-img" width="480" height="270"><figcaption class="muted" id="up-preview-cap"></figcaption></figure>
      </div>
      <div>${textFields('up', null, false)}</div>
    </div>
    <div id="up-result" role="status"></div>
    <div class="dialog__actions">
      <button class="btn btn--primary" type="submit" value="check">${t('med.check')}</button>
      ${notConnected('fileStorage', t('med.saveFile'), { iconName: 'image' })}
      <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('med.close')}</button>
    </div>`);
  $('#up-file').addEventListener('change', onFilePicked);
  $('#up-dialog').showModal();
}

async function describeFile(file) {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  let width = null, height = null;
  try { const bmp = await createImageBitmap(file); width = bmp.width; height = bmp.height; bmp.close(); } catch { /* not decodable: the type check reports it */ }
  return { name: file.name, type: file.type, size: file.size, head, width, height };
}

async function onFilePicked(e) {
  cleanup();
  const file = e.target.files?.[0];
  const box = $('#up-preview');
  $('#up-result').textContent = '';
  if (!file) { box.hidden = true; return; }
  const d = await describeFile(file);
  const err = validateMediaFile(d);
  showErrors('#up-dialog', err || {});
  if (err || !d.width) { box.hidden = true; return; }
  previewUrl = URL.createObjectURL(file); // stays in this browser; nothing is uploaded
  $('#up-preview-img').src = previewUrl;
  $('#up-preview-cap').textContent = t('med.previewCap', { w: fmtNum(d.width), h: fmtNum(d.height), size: mb(d.size) });
  box.hidden = false;
}

export async function submitUpload(form, submitter) {
  const dlg = $('#up-dialog');
  if (submitter?.value !== 'check') { dlg.close(); cleanup(); return; }
  const file = form.file.files?.[0];
  const meta = readText(form);
  const d = file ? await describeFile(file) : null;
  const errors = { ...(validateMediaFile(d) || {}), ...(validateMediaMeta(meta) || {}) };
  if (Object.keys(errors).length) { $('#up-result').textContent = ''; return showErrors('#up-dialog', errors); }
  showErrors('#up-dialog', {});
  try {
    await api.uploadMedia({ file: d, ...meta });
    toast(t('med.done.uploaded'), 'success'); // only reachable once storage is connected
  } catch (e) {
    if (e.problem?.errors) return showErrors('#up-dialog', e.problem.errors);
    if (e.problem?.code === 'not_connected') {
      render($('#up-result'), html`<p class="notice notice--info">${icon('plug')}<span><strong>${t('med.checksPassed')}</strong> ${t('med.notSaved')}</span></p>`);
      return;
    }
    toast(errText(e), 'info');
  }
}
