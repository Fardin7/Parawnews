// Article editor screen: Persian source text and the article's metadata. English/German: article-languages.js.
// - TipTap is lazy-loaded (dynamic import) only here.
// - Autosave every APP_CONFIG.autosaveSeconds while there are changes; visible status line.
// - Crash recovery: every change is also copied to localStorage (this browser only) until the server
//   confirms the save; on reopen the editor offers to restore it.
import { html, icon, render, $, $$ } from '../ui/dom.js';
import { t, nameOf, fmtDateTime, fmtNum, getLang } from '../i18n/index.js';
import { canEditArticle, canSeeConfidential } from '../config/permissions.js';
import { APP_CONFIG } from '../config/app-config.js';
import { validateForReview, LIMITS } from '../domain/article-rules.js';
import { statusBadge, langChip, notConnected, hint, toast, announce } from '../ui/components.js';
import { can, state, person, sectionPath, sectionOptions, typeName, typeOptions, placeOptions, placeLabelOf } from '../state.js';
import { api } from '../api/index.js';
import { languageTabs } from './article-languages.js';
import { breakingBox, breakingDialog, onFlagChange } from './article-breaking.js';
import { liveLanguages } from '../domain/workflow.js';
import { normWidth, stepWidth, FIGURE_PRESETS } from '../domain/figure.js';
import { writeRecovery, readRecovery, removeRecovery, stripConfidential } from '../editor/recovery.js';
import { correctionNotice, reviewDialog } from './article-corrections.js';
import { openCorrection as waitingCorrection, noteLanguages } from '../domain/corrections.js';
import { actionButtons, statusNotices, isCorrectionMode, workflowDialog, correctionDialog, versionDialog, historyList, openCorrection } from './article-workflow.js';

export const title = () => t('placeholder.editor');

const myId = () => state.me?.id;
const dropRecovery = (id) => removeRecovery(localStorage, myId(), id);
let ctx = null; // one editor screen at a time
export const getEditorCtx = () => ctx;

// ---------------------------------------------------------------- render
export async function render_(main, { id }) {
  const [article, media, versions] = await Promise.all([api.getArticle(id), api.listMedia({ pageSize: 100 }), api.listVersions(id)]);
  if (!main.isConnected) return undefined; // a newer route replaced the screen while data was loading
  const me = state.me;
  // Published: editors/chief only, as a correction that a second person approves. Read-only while one is waiting.
  const waiting = waitingCorrection(article);
  const editable = canEditArticle(me, article) && !waiting;
  const correction = editable && isCorrectionMode(me, article);
  const fa = article.translations.find((x) => x.language === 'fa');
  const mediaById = Object.fromEntries(media.items.map((m) => [m.id, m]));
  ctx = { id, me, versions, correction, article, rev: article.revision, editable, mediaById, media: media.items, dirty: false, saving: false, timer: null, ed: null, stopped: false,
    meta: {
      typeId: article.typeId, sectionIds: [...article.sectionIds], placeId: article.place?.placeId || '', bylineHidden: article.bylineHidden,
      deadline: article.deadline || '', leadId: article.images.find((i) => i.role === 'lead')?.mediaId || '',
      confidential: article.sources.filter((s) => s.confidential).map((s) => ({ id: s.id })), // what they say comes only with showConfidential()
    } };

  const kpLen = (s) => fmtNum(s.length);
  render(main, html`<div class="ed" data-editable="${editable}">
  <div class="ed__bar">
    <a class="btn btn--ghost btn--sm" href="#/articles">${icon('back', { dir: true })}${t('ed.back')}</a>
    ${statusBadge(article.status)}
    <span class="ed__status" id="ed-status" role="status">${correction ? t('wf.correction.noAutosave') : editable ? t('ed.saved', { time: fmtDateTime(article.updatedAt) }) : ''}</span>
    <span class="ed__bar-end">
      ${editable && !correction ? html`<button type="button" class="btn btn--secondary" data-action="ed-save">${t('ed.save')}</button>` : ''}
      ${correction ? html`<button type="button" class="btn btn--secondary" data-action="ed-correct" aria-haspopup="dialog">${t('wf.correction.save')}</button>` : ''}
      <button type="button" class="btn btn--ghost" data-action="ed-preview">${icon('eye')}${t('pv.open')}</button>
      ${actionButtons(me, article)}
    </span>
  </div>
  <div class="ed__grid">
    <div class="ed__main">
      <h1 class="vh" tabindex="-1">${t('placeholder.editor')}: ${fa.headline || t('new.title')}</h1>
      ${editable ? hint('editor', t('hint.editor.title'), t('hint.editor.body')) : ''}
      ${!editable && !waiting ? html`<p class="notice notice--info">${icon('lock')}<span>${t('ed.readOnly', { status: t(`status.${article.status}`) })}</span></p>` : ''}
      ${correctionNotice(me, article, { canContinue: correction })}
      ${statusNotices(me, article, editable)}
      ${article.lastReview && article.status === 'draft' ? html`<p class="notice notice--warn" dir="auto">${icon('edit')}<span>${t('ed.sentBack', { name: nameOf(person(article.lastReview.by)), text: article.lastReview.text })}</span></p>` : ''}
      <div id="ed-recovery"></div>
      <div class="error-summary" id="ed-errors" tabindex="-1" hidden></div>
      ${languageTabs(article, 'fa')}
      <div class="field" id="f-headline" data-field="headline">
        <label class="field__label" for="ed-headline">${t('ed.headline')}</label>
        <p class="field__hint" id="ed-headline-hint">${t('ed.headlineHint')}</p>
        <textarea class="textarea ed-headline" id="ed-headline" rows="2" maxlength="${LIMITS.headline}" lang="fa" dir="rtl" aria-describedby="ed-headline-hint ed-headline-count" ${editable ? '' : html`readonly`}>${fa.headline}</textarea>
        <p class="field__count" id="ed-headline-count" aria-live="off">${t('ed.counter', { n: kpLen(fa.headline), max: fmtNum(LIMITS.headline) })}</p>
      </div>
      <div class="field" id="f-body" data-field="body">
        <span class="field__label" id="ed-body-label">${t('ed.body')}</span>
        ${editable ? toolbar() : ''}
        <div class="ed-surface" id="ed-surface" aria-labelledby="ed-body-label" data-loading="true"><p class="loading">${t('ed.loadingEditor')}</p></div>
      </div>
    </div>
    <aside class="ed__side" aria-label="${t('side.title')}">
      <section class="side-box" id="ed-ready" aria-labelledby="ready-h"><h2 id="ready-h">${t('side.ready')}</h2><ul class="ready-list"></ul></section>
      ${breakingBox(me, article)}
      <section class="side-box" id="f-type" aria-labelledby="type-h"><h2 id="type-h">${t('ct.type')}</h2>
        <div class="field"><label class="vh" for="ed-type">${t('ct.type')}</label>
          <select class="select" id="ed-type" data-meta="type" ${editable ? '' : html`disabled`}>${typeOptions(article.typeId).map((c) => html`<option value="${c.id}" ${c.id === article.typeId ? html`selected` : ''}>${typeName(c.id)}</option>`)}</select></div>
      </section>
      <section class="side-box" id="f-sections" aria-labelledby="sec-h"><h2 id="sec-h">${t('list.section')}</h2>
        <div class="field"><label class="field__label" for="ed-sec1">${t('move.primary')}</label>
          <select class="select" id="ed-sec1" data-meta="sec1" ${editable ? '' : html`disabled`}>${sectionOptions(article.sectionIds).map((s) => html`<option value="${s.id}" ${s.id === article.sectionIds[0] ? html`selected` : ''}>${sectionPath(s.id)}</option>`)}</select></div>
        <div class="field"><label class="field__label" for="ed-sec2">${t('move.secondary')}</label>
          <select class="select" id="ed-sec2" data-meta="sec2" ${editable ? '' : html`disabled`}><option value="">${t('move.none')}</option>${sectionOptions(article.sectionIds).map((s) => html`<option value="${s.id}" ${s.id === article.sectionIds[1] ? html`selected` : ''}>${sectionPath(s.id)}</option>`)}</select></div>
      </section>
      <section class="side-box" id="f-place" aria-labelledby="place-h"><h2 id="place-h">${t('side.place')}</h2>
        <div class="field"><label class="vh" for="ed-place">${t('side.place')}</label>
          <select class="select" id="ed-place" data-meta="place" ${editable ? '' : html`disabled`}><option value="">${t('new.noPlace')}</option>${placeOptions(ctx.meta.placeId).map((p) => html`<option value="${p.id}" ${p.id === ctx.meta.placeId ? html`selected` : ''}>${placeLabelOf(p.id)}${p.active === false ? ` (${t('sec.inactive')})` : ''}</option>`)}</select>
          <p class="field__hint" id="ed-coords" dir="auto"></p></div>
      </section>
      <section class="side-box" aria-labelledby="by-h"><h2 id="by-h">${t('side.byline')}</h2>
        <p>${nameOf(person(article.authorId))}</p>
        <label class="check"><input type="checkbox" data-meta="byline" ${article.bylineHidden ? html`checked` : ''} ${editable ? '' : html`disabled`}><span>${t('side.hideByline')}</span></label>
        <div class="field"><label class="field__label" for="ed-deadline">${t('side.deadline')}</label>
          <input class="input" type="datetime-local" id="ed-deadline" data-meta="deadline" dir="ltr" value="${toLocalInput(article.deadline)}" ${editable && !correction ? '' : html`readonly`}></div>
      </section>
      <section class="side-box" id="f-images" aria-labelledby="lead-h"><h2 id="lead-h">${t('side.lead')}</h2><div id="ed-lead"></div>
        ${editable ? html`<div class="side-actions"><button type="button" class="btn btn--secondary btn--sm" data-action="ed-pick-lead">${icon('image')}${t('side.leadPick')}</button>
        ${notConnected('fileStorage', t('media.upload'), { iconName: 'image', block: true })}</div>` : ''}
      </section>
      ${canSeeConfidential(me, article) ? html`<section class="side-box" id="f-sources" aria-labelledby="conf-h"><h2 id="conf-h">${icon('lock')}${t('side.confidential')}</h2>
        <p class="field__hint">${t('side.confidentialHint')}</p><div id="ed-conf"></div>
        ${editable ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="ed-add-conf">${icon('plus')}${t('side.addConfidential')}</button>` : ''}
      </section>` : ''}
      <section class="side-box" aria-labelledby="lang-h"><h2 id="lang-h">${t('side.languages')}</h2>
        <ul class="lang-status">${article.translations.map((tr) => html`<li>${tr.language === 'fa' ? t('lang.fa') : html`<a href="#/articles/${article.id}/lang/${tr.language}">${t(`lang.${tr.language}`)}</a>`} ${langChip(tr.language, tr.status)}${liveLanguages(article).includes(tr.language) ? html` <span class="live-mark">${t('wf.live')}</span>` : ''}</li>`)}</ul>
        ${notConnected('aiTranslation', t('side.translate'), { iconName: 'translate', block: true })}
        <p class="field__hint">${t('side.languagesNote')}</p>
      </section>
      <section class="side-box" aria-labelledby="hist-h"><h2 id="hist-h">${icon('history')}${t('side.history')}</h2>
        <div id="ed-history">${historyList(versions)}</div>
      </section>
    </aside>
  </div>
  ${linkDialog()}${mediaDialog()}${breakingDialog()}${workflowDialog()}${correctionDialog()}${versionDialog()}${reviewDialog()}
</div>`);

  renderCoords(); renderLead(); renderConfidential();
  wireFields(main);

  // Lazy-load TipTap only now.
  const mine = ctx;
  const mod = await import('../editor/editor.js');
  // Navigated away (or the same story re-rendered) while loading: this render is stale, leave it.
  const surface = $('#ed-surface', main);
  if (ctx !== mine || !main.isConnected || !surface) return undefined;
  surface.innerHTML = '';
  surface.removeAttribute('data-loading');
  ctx.ed = mod.createArticleEditor(surface, {
    lang: 'fa', editable,
    labels: { keyPoints: t('ed.keyPoints'), sources: t('ed.sources'), keyPointN: t('ed.keyPointN'), num: fmtNum, sourcePlaceholder: t('ed.sourcePlaceholder'), bodyPlaceholder: t('ed.bodyPlaceholder'), bodyLabel: t('ed.bodyLabel'), imgSize: (n) => t('ed.imgPct', { n: fmtNum(n) }) },
    content: { keyPoints: fa.keyPoints, bodyHtml: fa.bodyHtml, sources: article.sources.filter((s) => !s.confidential).map((s) => ({ label: s.label.fa || s.label.en || '', url: s.url })) },
    onChange: () => markDirty(),
    onSelection: () => updateToolbar(),
  });
  ctx.baseline = JSON.stringify(collect());
  updateReady();
  if (editable) {
    offerRecovery();
    if (!correction) ctx.timer = setInterval(() => { if (ctx?.dirty && !ctx.saving && !ctx.stopped) save({ autosave: true }); }, APP_CONFIG.autosaveSeconds * 1000);
    window.addEventListener('beforeunload', beforeUnload);
  }
  return cleanup;
}
export { render_ as render };

function cleanup() {
  if (!ctx) return;
  clearInterval(ctx.timer);
  window.removeEventListener('beforeunload', beforeUnload);
  if (ctx.dirty && !ctx.stopped && !ctx.correction) save({ autosave: true }).catch(() => {}); // recovery copy stays if this fails
  ctx.ed?.destroy();
  ctx = null;
}
function beforeUnload(e) { if (ctx?.dirty) { e.preventDefault(); e.returnValue = ''; } }

/** Last save before signing out (phase 6). true = nothing unsaved is left; false = the caller must not sign out
 *  silently (a pending correction needs its note, a conflict needs a reload, or the server save failed). */
export async function flush() {
  const c = ctx;
  if (!c || !c.editable) return true;
  for (let i = 0; i < 100 && c.saving; i++) await new Promise((r) => setTimeout(r, 50));
  if (!c.dirty) return true;
  if (c.correction || c.stopped) return false;
  return (await save({ autosave: true })) && !c.dirty;
}

const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

// ---------------------------------------------------------------- toolbar
const TB = [
  ['undo', 'history', 'tb.undo'], ['redo', 'arrow', 'tb.redo'], null,
  ['h2', null, 'tb.h2', 'H2'], ['h3', null, 'tb.h3', 'H3'], ['paragraph', null, 'tb.paragraph', '¶'], null,
  ['bold', null, 'tb.bold', 'B'], ['italic', null, 'tb.italic', 'I'], ['link', 'link', 'tb.link'], null,
  ['bullets', 'listBullet', 'tb.bullets'], ['numbers', 'listNumber', 'tb.numbers'], ['quote', 'quote', 'tb.quote'], ['image', 'image', 'tb.image'], null,
  ['imgSmaller', null, 'tb.imgSmaller', '−'], ['imgLarger', null, 'tb.imgLarger', '+'], ['imgFull', null, 'tb.imgFull', '100%'], null,
  ['rtl', null, 'tb.rtl', 'RTL'], ['ltr', null, 'tb.ltr', 'LTR'],
];
// Image size buttons: work on the selected image (click it, or move onto it with the arrow keys).
const IMG_TOOLS = ['imgSmaller', 'imgLarger', 'imgFull'];
const TB_LABEL = { imgSmaller: 'tb.imgSmaller', imgLarger: 'tb.imgLarger', imgFull: 'tb.imgFull' };
const selectedFigure = (ed) => (ed.state.selection.node?.type.name === 'figure' ? ed.state.selection.node : null);
function resizeFigure(ed, name) {
  const fig = selectedFigure(ed);
  if (!fig) return;
  const cur = fig.attrs.width;
  const next = name === 'imgFull' ? 100 : stepWidth(cur, name === 'imgLarger' ? 1 : -1);
  ed.chain().focus().setFigureWidth(next).run();
  announce(t('tb.imgSize', { n: fmtNum(normWidth(next)) }));
}
function toolbar() {
  return html`<div class="tb" role="toolbar" aria-label="${t('tb.label')}" aria-controls="ed-surface">${TB.map((b) => (b === null
    ? html`<span class="tb__sep" aria-hidden="true"></span>`
    : html`<button type="button" class="tb__btn tb__btn--${b[0]}" data-tb="${b[0]}" aria-label="${b[3] ? `${b[3]} ${t(b[2])}` : t(b[2])}" title="${t(b[2])}" ${['undo', 'redo', 'link', 'image', ...IMG_TOOLS].includes(b[0]) ? '' : html`aria-pressed="false"`}>${b[1] ? icon(b[1], { dir: b[0] === 'redo' || b[0] === 'undo' }) : html`<span aria-hidden="true" lang="en">${b[3]}</span>`}</button>`))}</div>`;
}

export function runTool(name) {
  const ed = ctx?.ed?.editor;
  if (!ed) return;
  const c = ed.chain().focus();
  switch (name) {
    case 'undo': c.undo().run(); break;
    case 'redo': c.redo().run(); break;
    case 'h2': c.toggleHeading({ level: 2 }).run(); break;
    case 'h3': c.toggleHeading({ level: 3 }).run(); break;
    case 'paragraph': c.setParagraph().run(); break;
    case 'bold': c.toggleBold().run(); break;
    case 'italic': c.toggleItalic().run(); break;
    case 'bullets': c.toggleBulletList().run(); break;
    case 'numbers': c.toggleOrderedList().run(); break;
    case 'quote': c.toggleBlockquote().run(); break;
    case 'rtl': c.setTextDirection('rtl').run(); break;
    case 'ltr': c.setTextDirection('ltr').run(); break;
    case 'link': openLink(); break;
    case 'image': openMedia('body'); break;
    case 'imgSmaller': case 'imgLarger': case 'imgFull': resizeFigure(ed, name); break;
    default: break;
  }
  updateToolbar();
}

function updateToolbar() {
  const ed = ctx?.ed?.editor;
  if (!ed) return;
  const inBody = !['keyPoint', 'sourceItem'].includes(ed.state.selection.$from.parent.type.name);
  const dir = ed.state.selection.$from.parent.attrs.dir || 'rtl';
  const state_ = {
    h2: ed.isActive('heading', { level: 2 }), h3: ed.isActive('heading', { level: 3 }), paragraph: ed.isActive('paragraph'),
    bold: ed.isActive('bold'), italic: ed.isActive('italic'), bullets: ed.isActive('bulletList'), numbers: ed.isActive('orderedList'),
    quote: ed.isActive('blockquote'), rtl: dir === 'rtl', ltr: dir === 'ltr',
  };
  for (const btn of $$('[data-tb]')) {
    const k = btn.dataset.tb;
    if (k in state_) btn.setAttribute('aria-pressed', String(state_[k]));
    // Formatting other than links does not apply inside the Key points / Sources boxes.
    const blocked = !inBody && !['undo', 'redo', 'link', 'rtl', 'ltr'].includes(k);
    const fig = selectedFigure(ed);
    if (IMG_TOOLS.includes(k)) {
      const w = fig ? normWidth(fig.attrs.width) : 0;
      btn.disabled = !fig || !ed.isEditable || (k === 'imgSmaller' && w <= FIGURE_PRESETS[0]) || (k !== 'imgSmaller' && w >= 100);
      btn.title = fig ? `${t(TB_LABEL[k])} (${t('tb.imgSize', { n: fmtNum(w) })})` : t('tb.imgHint');
      continue;
    }
    btn.disabled = blocked || (k === 'undo' && !ed.can().undo()) || (k === 'redo' && !ed.can().redo());
  }
}

// ---------------------------------------------------------------- link dialog
function linkDialog() {
  return html`<dialog class="dialog" id="link-dialog" aria-labelledby="link-title"><form method="dialog" data-form="ed-link">
  <h2 id="link-title">${t('link.title')}</h2>
  <div class="field"><label class="field__label" for="link-url">${t('link.url')}</label>
    <input class="input" id="link-url" name="url" type="url" dir="ltr" inputmode="url" autocomplete="off" aria-describedby="link-err">
    <p class="field__error" id="link-err" hidden>${icon('alert')}<span>${t('link.invalid')}</span></p></div>
  <div class="dialog__actions">
    <button class="btn btn--primary" type="submit" value="apply">${t('link.apply')}</button>
    <button class="btn btn--secondary" type="submit" value="remove" formnovalidate>${t('link.remove')}</button>
    <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button>
  </div></form></dialog>`;
}
function openLink() {
  const ed = ctx.ed.editor;
  $('#link-url').value = ed.getAttributes('link').href || '';
  $('#link-err').hidden = true;
  $('#link-dialog').showModal();
}
export function submitLink(form, submitter) {
  const ed = ctx.ed.editor;
  const dlg = $('#link-dialog');
  const v = submitter?.value;
  if (v === 'remove') { ed.chain().focus().extendMarkRange('link').unsetLink().run(); dlg.close(); return; }
  if (v !== 'apply') { dlg.close(); ed.commands.focus(); return; }
  const url = form.url.value.trim();
  if (!/^(https?:\/\/|mailto:)/i.test(url)) { $('#link-err').hidden = false; form.url.setAttribute('aria-invalid', 'true'); form.url.focus(); return; }
  form.url.removeAttribute('aria-invalid');
  const { empty } = ed.state.selection;
  if (empty) ed.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
  else ed.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  dlg.close();
}

// ---------------------------------------------------------------- media picker
function mediaDialog() {
  return html`<dialog class="dialog dialog--wide" id="media-dialog" aria-labelledby="media-title"><form method="dialog">
  <h2 id="media-title">${t('media.pick')}</h2>
  <ul class="media-grid">${ctx.media.map((m) => html`<li><button type="submit" class="media-pick" value="${m.id}">
    <img src="${m.url}" alt="" loading="lazy" width="160" height="90">
    <span class="media-pick__alt" dir="auto">${m.alt[getLang()] || m.alt.fa}</span>
    <span class="media-pick__credit">${t('media.credit', { credit: m.credit })}</span></button></li>`)}</ul>
  <div class="dialog__actions">${notConnected('fileStorage', t('media.upload'), { iconName: 'image' })}<button class="btn btn--ghost" type="submit" value="">${t('move.cancel')}</button></div>
</form></dialog>`;
}
function openMedia(target) { ctx.mediaTarget = target; $('#media-dialog').showModal(); }
export function pickMedia(id) {
  $('#media-dialog').close();
  if (!id || !ctx) return;
  const m = ctx.mediaById[id];
  if (ctx.mediaTarget === 'lead') { ctx.meta.leadId = id; renderLead(); markDirty(); return; }
  ctx.ed.editor.chain().focus().insertFigure({ mediaId: m.id, src: m.url, alt: m.alt.fa || m.alt.en, caption: m.caption.fa || '', credit: m.credit }).run();
}
export const pickLead = () => openMedia('lead');

// ---------------------------------------------------------------- side panel pieces
function renderCoords() {
  const p = state.places.find((x) => x.id === ctx.meta.placeId);
  const el = $('#ed-coords');
  if (el) el.textContent = p ? t('side.coords', { lat: fmtNum(p.lat), lon: fmtNum(p.lon) }) : '';
}
function renderLead() {
  const m = ctx.mediaById[ctx.meta.leadId];
  render($('#ed-lead'), m ? html`<figure class="lead-prev"><img src="${m.url}" alt="${m.alt[getLang()] || m.alt.fa}" width="320" height="180">
    <figcaption dir="auto">${m.caption.fa || ''} <span class="muted">${t('media.credit', { credit: m.credit })}</span></figcaption></figure>
    ${ctx.editable ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="ed-remove-lead">${t('side.leadRemove')}</button>` : ''}` : '');
}
function renderConfidential() {
  if (!$('#ed-conf')) return; // not shown to this role
  const closed = ctx.meta.confidential.filter((c) => !c.saved && c.id).length;
  render($('#ed-conf'), html`${closed ? html`<div class="conf"><p>${t('side.confClosed', { n: fmtNum(closed) })}</p>
    <button type="button" class="btn btn--secondary btn--sm" data-action="ed-show-conf">${icon('eye')}${t('side.confShow')}</button></div>` : ''}${ctx.meta.confidential.map((c, i) => (c.id && !c.saved ? '' : html`<div class="conf" data-conf="${i}">
    <div class="field"><label class="field__label" for="conf-l-${i}">${t('side.confLabel')}</label><input class="input" id="conf-l-${i}" data-conf-field="label" value="${c.label}" dir="auto" ${ctx.editable ? '' : html`readonly`}></div>
    <div class="field"><label class="field__label" for="conf-n-${i}">${t('side.confNote')}</label><textarea class="textarea" id="conf-n-${i}" data-conf-field="note" rows="2" dir="auto" ${ctx.editable ? '' : html`readonly`}>${c.note}</textarea></div>
    ${ctx.editable ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="ed-remove-conf" data-index="${i}">${t('side.remove')}</button>` : ''}
  </div>`))}`);
}
/** Asks the server for the confidential sources. It writes down who read them and when. */
export async function showConfidential() {
  const c = ctx;
  let shown;
  try { shown = await api.showConfidentialSources(c.id, {}); } catch { toast(t('err.generic'), 'info'); return; }
  if (ctx !== c) return;
  for (const item of c.meta.confidential) {
    const s = shown.find((x) => x.id === item.id);
    if (!s || item.saved) continue;
    const text = { label: s.label.fa || s.label.en || s.label.de || '', note: s.note || '' };
    Object.assign(item, text, { url: s.url, saved: text });
  }
  renderConfidential();
  $('#ed-conf input, #ed-conf textarea')?.focus();
}
/** The server has it like this: closed, or opened and not changed. Only its id is sent then. */
const isStored = (c) => Boolean(c.id) && (!c.saved || (c.saved.label === c.label && c.saved.note === c.note));
const isSent = (c) => isStored(c) || Boolean(c.label.trim());
export function addConfidential() { ctx.meta.confidential.push({ label: '', note: '' }); renderConfidential(); $(`#conf-l-${ctx.meta.confidential.length - 1}`)?.focus(); markDirty(); }
export function removeConfidential(i) { ctx.meta.confidential.splice(Number(i), 1); renderConfidential(); markDirty(); }
export function removeLead() { ctx.meta.leadId = ''; renderLead(); markDirty(); $('[data-action="ed-pick-lead"]')?.focus(); }

function wireFields(main) {
  const hl = $('#ed-headline', main);
  hl?.addEventListener('input', () => {
    $('#ed-headline-count').textContent = t('ed.counter', { n: fmtNum(hl.value.length), max: fmtNum(LIMITS.headline) });
    markDirty();
  });
  main.addEventListener('change', (e) => {
    if (e.target.id === 'brk-flag') { onFlagChange(e.target.checked); return; } // breaking box saves on its own
    const m = e.target.dataset.meta;
    if (!m || !ctx) return;
    if (m === 'sec1' || m === 'sec2') ctx.meta.sectionIds = [$('#ed-sec1').value, $('#ed-sec2').value].filter((v, i, a) => v && a.indexOf(v) === i);
    if (m === 'type') ctx.meta.typeId = e.target.value;
    if (m === 'place') { ctx.meta.placeId = e.target.value; renderCoords(); }
    if (m === 'byline') ctx.meta.bylineHidden = e.target.checked;
    if (m === 'deadline') ctx.meta.deadline = e.target.value ? new Date(e.target.value).toISOString() : '';
    markDirty();
  });
  main.addEventListener('input', (e) => {
    const f = e.target.dataset.confField;
    if (!f || !ctx) return;
    const i = Number(e.target.closest('[data-conf]').dataset.conf);
    ctx.meta.confidential[i][f] = e.target.value;
    markDirty();
  });
}

// ---------------------------------------------------------------- collect / dirty / save
function collect() {
  const read = ctx.ed ? ctx.ed.read() : { keyPoints: [], sources: [], bodyHtml: '' };
  const m = ctx.meta;
  return {
    text: { headline: $('#ed-headline')?.value.trim() ?? '', keyPoints: read.keyPoints, bodyHtml: read.bodyHtml },
    meta: {
      typeId: m.typeId, sectionIds: m.sectionIds, place: m.placeId ? { placeId: m.placeId } : null, bylineHidden: m.bylineHidden, deadline: m.deadline || null,
      images: m.leadId ? [{ mediaId: m.leadId, role: 'lead' }] : [],
      sources: [
        ...read.sources.map((s, i) => ({ id: ctx.article.sources.filter((x) => !x.confidential)[i]?.id, label: { fa: s.label }, url: s.url })),
        ...m.confidential.filter(isSent).map((c) => (isStored(c) ? { id: c.id, confidential: true } : { id: c.id, label: { fa: c.label.trim() }, url: c.url, note: c.note, confidential: true })),
      ],
    },
  };
}

function markDirty() {
  if (!ctx || !ctx.editable || !ctx.ed) { if (ctx?.ed) updateReady(); return; }
  const snapshot = collect();
  ctx.dirty = JSON.stringify(snapshot) !== ctx.baseline;
  setStatus(ctx.dirty ? t('ed.unsaved') : null);
  updateReady(snapshot);
  clearTimeout(ctx.recTimer);
  ctx.recTimer = setTimeout(() => {
    if (!ctx) return;
    // Confidential sources are left out on purpose: they never sit in browser storage.
    if (ctx.dirty) writeRecovery(localStorage, myId(), ctx.id, { savedAt: new Date().toISOString(), baseRevision: ctx.rev, data: stripConfidential(snapshot) });
    else dropRecovery(ctx.id);
  }, 600);
}

function setStatus(text, kind = '') {
  const el = $('#ed-status');
  if (!el) return;
  el.textContent = text ?? t('ed.saved', { time: fmtDateTime(ctx.article.updatedAt) });
  el.dataset.kind = kind;
}

/** Published story: what changed, split into classification (saved at once) and content (needs a second person). */
function correctionParts(snap) {
  const base = JSON.parse(ctx.baseline);
  const pick = (keys) => Object.fromEntries(keys.filter((k) => JSON.stringify(snap.meta[k]) !== JSON.stringify(base.meta[k])).map((k) => [k, snap.meta[k]]));
  const content = pick(['bylineHidden', 'sources', 'images']);
  if (JSON.stringify(snap.text) !== JSON.stringify(base.text)) content.translations = [{ language: 'fa', ...snap.text }];
  return { classification: pick(['typeId', 'sectionIds', 'place']), content };
}
/** "Save correction": asks for the public note only when readers would see a difference. */
export async function saveCorrection() {
  if (!ctx?.correction || ctx.saving) return;
  if (!ctx.dirty) { announce(t('ed.noChanges')); return; }
  const { content } = correctionParts(collect());
  if (Object.keys(content).length) openCorrection(noteLanguages(ctx.article, content.translations ? ['fa'] : []));
  else await proposeCorrection();
}
export async function proposeCorrection(notes) {
  if (!ctx?.correction || ctx.saving) return false;
  ctx.saving = true;
  setStatus(t('ed.saving'));
  const { classification, content } = correctionParts(collect());
  try {
    if (Object.keys(classification).length) {
      const a = await api.updateArticle(ctx.id, classification, { revision: ctx.rev });
      ctx.rev = a.revision;
      const base = JSON.parse(ctx.baseline); // already saved: a failed proposal must not send it again
      ctx.baseline = JSON.stringify({ ...base, meta: { ...base.meta, ...classification } });
    }
    const proposes = Object.keys(content).length > 0;
    if (proposes) await api.proposeCorrection(ctx.id, { notes, ...content }, { revision: ctx.rev });
    ctx.dirty = false;
    dropRecovery(ctx.id);
    toast(proposes ? t('wf.done.correction') : t('corr.classificationSaved'), 'success');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return true;
  } catch (e) {
    showSaveProblem(e);
    return false;
  } finally { if (ctx) ctx.saving = false; }
}
/** Puts the text of a correction that was sent back into the editor again. */
export async function continueCorrection(correctionId) {
  const c = ctx;
  const { after } = await api.getCorrection(c.id, correctionId);
  if (ctx !== c || !c.ed) return;
  const fa = after.translations.find((x) => x.language === 'fa');
  $('#ed-headline').value = fa.headline;
  c.ed.load({ keyPoints: fa.keyPoints, bodyHtml: fa.bodyHtml, sources: after.sources.filter((s) => !s.confidential).map((s) => ({ label: s.label.fa || s.label.en || '', url: s.url })) });
  c.meta.bylineHidden = Boolean(after.bylineHidden);
  c.meta.leadId = after.images.find((i) => i.role === 'lead')?.mediaId || '';
  const by = $('[data-meta="byline"]'); if (by) by.checked = c.meta.bylineHidden;
  renderLead();
  markDirty();
  toast(t('corr.continued'), 'info');
  $('#ed-headline').focus();
}

function showSaveProblem(e, autosave = false) {
  const known = `err.${e.problem?.code}`;
  if (e.status === 412) { ctx.stopped = true; setStatus(t('ed.conflict'), 'error'); announce(t('ed.conflict')); }
  else if (e.status === 400 || e.status === 422) { showErrors(e.problem.errors || {}); setStatus(t('err.validation'), 'error'); }
  else if (e.status === 409 && t(known) !== known) { setStatus(t(known), 'error'); if (!autosave) announce(t(known)); }
  else { setStatus(t('ed.saveError'), 'error'); if (!autosave) announce(t('ed.saveError')); }
}

export async function save({ autosave = false } = {}) {
  if (!ctx || !ctx.editable) return false;
  if (ctx.saving) { if (!autosave) ctx.saveAgain = true; return false; } // a click during an autosave runs right after it
  if (!ctx.dirty) { if (!autosave) announce(t('ed.noChanges')); return true; }
  if (ctx.correction) { if (!autosave) await saveCorrection(); return false; } // published: never saved directly
  const before = ctx.article.status;
  ctx.saving = true;
  setStatus(t('ed.saving'));
  const snap = collect();
  const sent = ctx.meta.confidential.map((c) => ({ c, isSent: isSent(c), text: c.saved || !c.id ? { label: c.label, note: c.note } : undefined }));
  try {
    const tr = await api.saveTranslation(ctx.id, 'fa', snap.text, { revision: ctx.rev, autosave });
    ctx.rev = tr.revision;
    const a = await api.updateArticle(ctx.id, snap.meta, { revision: ctx.rev });
    ctx.rev = a.revision;
    ctx.article = a;
    ctx.baseline = JSON.stringify(asStored(snap, a, sent));
    ctx.dirty = JSON.stringify(collect()) !== ctx.baseline; // typing during the save keeps it dirty
    if (!ctx.dirty) dropRecovery(ctx.id);
    setStatus(ctx.dirty ? t('ed.unsaved') : null, ctx.dirty ? '' : 'ok');
    if (!autosave) announce(t('ed.saved', { time: fmtDateTime(a.updatedAt) }));
    refreshHistory();
    if (a.status !== before) { // approved text changed -> back to review (server rule)
      toast(t('wf.reopened'), 'info');
      if (autosave) refreshBar(a); // don't interrupt typing with a full re-render
      else window.dispatchEvent(new HashChangeEvent('hashchange'));
    }
    return true;
  } catch (e) {
    showSaveProblem(e, autosave);
    return false;
  } finally {
    if (ctx) {
      ctx.saving = false;
      if (ctx.saveAgain) { ctx.saveAgain = false; setTimeout(() => { save(); }, 0); }
    }
  }
}

/** The snapshot as the server has it now: new sources have an id, and confidential ones need nothing but that. */
function asStored(snap, article, sent) {
  const ids = (confidential) => article.sources.filter((s) => Boolean(s.confidential) === confidential).map((s) => s.id);
  const [open, closed] = [ids(false), ids(true)];
  for (const { c, isSent: kept, text } of sent) Object.assign(c, kept ? { id: closed.shift(), saved: text } : { id: undefined, saved: undefined });
  const sources = snap.meta.sources.map((s) => (s.confidential ? null : { ...s, id: open.shift() })).filter(Boolean);
  return { ...snap, meta: { ...snap.meta, sources: [...sources, ...sent.filter((x) => x.isSent).map(({ c }) => ({ id: c.id, confidential: true }))] } };
}

/** Re-read the version list after a save so the history panel (and "latest" for restore) stays current. */
async function refreshHistory() {
  const c = ctx;
  try {
    const versions = await api.listVersions(c.id);
    if (ctx !== c) return;
    c.versions = versions;
    const el = $('#ed-history');
    if (el) render(el, historyList(versions));
  } catch { /* history is informational; the next screen load shows it */ }
}

function refreshBar(a) {
  const tmp = document.createElement('span');
  render(tmp, html`${statusBadge(a.status)}${actionButtons(ctx.me, a)}`);
  $('.ed__bar .badge')?.replaceWith(tmp.querySelector('.badge'));
  $$('.ed__bar [data-action="wf-action"]').forEach((b) => b.remove());
  $('.ed__bar-end')?.append(...tmp.querySelectorAll('button'));
}

// ---------------------------------------------------------------- readiness + submit
function draftArticle(snap) {
  const p = state.places.find((x) => x.id === snap.meta.place?.placeId);
  return {
    sectionIds: snap.meta.sectionIds, place: p ? { lat: p.lat, lon: p.lon } : null, sources: snap.meta.sources, images: snap.meta.images,
    translations: [{ language: 'fa', ...snap.text }],
  };
}
const READY_ORDER = ['headline', 'keyPoints', 'body', 'sections', 'place', 'sources', 'images'];
const READY_LABEL = { headline: 'ed.headline', keyPoints: 'ed.keyPoints', body: 'ed.body', sections: 'list.section', place: 'side.place', sources: 'ed.sources', images: 'side.lead' };
function updateReady(snap = ctx?.ed ? collect() : null) {
  const box = $('#ed-ready .ready-list');
  if (!box || !snap) return;
  const errors = validateForReview(draftArticle(snap), { mediaById: ctx.mediaById });
  render(box, html`${READY_ORDER.filter((k) => k !== 'images' || snap.meta.images.length).map((k) => html`<li class="${errors[k] ? 'is-missing' : 'is-ok'}">${icon(errors[k] ? 'alert' : 'check')}<span>${t(READY_LABEL[k])}${errors[k] ? html`<span class="vh">: ${t(errors[k])}</span>` : ''}</span></li>`)}`);
  return errors;
}

const ANCHOR = { headline: 'ed-headline', keyPoints: 'ed-surface', body: 'ed-surface', sections: 'ed-sec1', place: 'ed-place', sources: 'ed-surface', images: 'ed-lead', sectionIds: 'ed-sec1' };
export function showErrors(errors) {
  const box = $('#ed-errors');
  const keys = Object.keys(errors);
  for (const k of ['headline', 'body', 'sections', 'place', 'sources', 'images']) $(`[data-field="${k}"], #f-${k}`)?.classList.toggle('field--error', Boolean(errors[k] || (k === 'body' && (errors.keyPoints || errors.sources))));
  if (!keys.length) { box.hidden = true; return; }
  const msg = (v) => t(Array.isArray(v) ? v[0] : v);
  render(box, html`<h2>${t('err.summary')}</h2><ul>${keys.map((k) => html`<li><a href="#${ANCHOR[k] || 'ed-surface'}" data-action="focus-field">${msg(errors[k])}</a></li>`)}</ul>`);
  box.hidden = false;
  box.focus();
}

export async function submitForReview() {
  if (!ctx) return;
  const errors = updateReady() || {};
  if (Object.keys(errors).length) { showErrors(errors); return; }
  showErrors({});
  if (!(await save())) return;
  try {
    await api.transitionArticle(ctx.id, { action: 'submit' }, { revision: ctx.rev });
    ctx.dirty = false;
    dropRecovery(ctx.id);
    toast(t('ed.submitted'), 'success');
    location.hash = '#/dashboard';
  } catch (e) {
    const key = `err.${e.problem?.code}`;
    if (e.problem?.errors) showErrors(e.problem.errors);
    else toast(t(key) === key ? t('err.generic') : t(key), 'info');
  }
}

// ---------------------------------------------------------------- crash recovery
function offerRecovery() {
  const rec = readRecovery(localStorage, myId(), ctx.id);
  if (!rec?.data) return;
  if (JSON.stringify(rec.data) === JSON.stringify(stripConfidential(JSON.parse(ctx.baseline)))) { dropRecovery(ctx.id); return; }
  render($('#ed-recovery'), html`<div class="notice notice--warn recovery" role="alert">${icon('history')}<div><strong>${t('ed.recoveryTitle')}</strong>
    <p>${t('ed.recoveryBody', { time: fmtDateTime(rec.savedAt) })}</p>
    <div class="side-actions"><button type="button" class="btn btn--primary btn--sm" data-action="ed-restore">${t('ed.restore')}</button>
    <button type="button" class="btn btn--ghost btn--sm" data-action="ed-discard">${t('ed.discard')}</button></div></div></div>`);
}
export function restoreRecovery() {
  const rec = readRecovery(localStorage, myId(), ctx.id);
  if (!rec?.data) return;
  const { text, meta } = rec.data;
  $('#ed-headline').value = text.headline;
  ctx.ed.load({ keyPoints: text.keyPoints, bodyHtml: text.bodyHtml, sources: meta.sources.filter((s) => !s.confidential).map((s) => ({ label: s.label.fa, url: s.url })) });
  Object.assign(ctx.meta, {
    typeId: meta.typeId || ctx.meta.typeId, sectionIds: meta.sectionIds, placeId: meta.place?.placeId || '', bylineHidden: meta.bylineHidden, deadline: meta.deadline || '',
    leadId: meta.images[0]?.mediaId || '', // confidential sources: kept as saved on the server (never in the copy)
  });
  $('#ed-type').value = ctx.meta.typeId; $('#ed-sec1').value = ctx.meta.sectionIds[0] || ''; $('#ed-sec2').value = ctx.meta.sectionIds[1] || ''; $('#ed-place').value = ctx.meta.placeId;
  const by = $('[data-meta="byline"]'); if (by) by.checked = ctx.meta.bylineHidden;
  $('#ed-deadline').value = toLocalInput(ctx.meta.deadline);
  renderCoords(); renderLead(); renderConfidential();
  $('#ed-recovery').innerHTML = '';
  markDirty();
  toast(t('ed.restored'), 'success');
  $('#ed-headline').focus();
}
export function discardRecovery() { dropRecovery(ctx.id); $('#ed-recovery').innerHTML = ''; $('#ed-headline').focus(); }

/** Preview shows the saved text: save pending edits first (a pending correction is not saved silently). */
export async function openPreview() {
  if (!ctx) return;
  if (ctx.dirty && ctx.editable && ctx.correction) toast(t('pv.unsavedCorrection'), 'info');
  else if (ctx.dirty && ctx.editable && !(await save({ autosave: true }))) return;
  location.hash = `#/articles/${ctx.id}/preview?lang=fa`;
}
