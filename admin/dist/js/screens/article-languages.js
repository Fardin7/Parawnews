// English / German version of a story (phase 4), side by side with the Persian original.
// - Each language has its own status: not started -> draft -> awaiting review -> approved (domain/workflow.js).
// - Only a native reviewer for that language approves (user.reviewLanguages); not the person who last edited it.
// - Text is typed or pasted by hand. "Translate from Persian" is visible, disabled, "Not connected yet".
// - Autosave + crash recovery like the Persian editor; a LIVE language changes only through a correction note.
import { html, raw, icon, render as renderDom, $, $$ } from '../ui/dom.js';
import { t, nameOf, fmtDateTime, fmtNum } from '../i18n/index.js';
import { canEditArticle, canApproveTranslation } from '../config/permissions.js';
import { APP_CONFIG } from '../config/app-config.js';
import { LIMITS, validateTranslation } from '../domain/article-rules.js';
import { translationActions, isLive, needsCheck, liveLanguages, WF_LIMITS, checkCorrectionNote } from '../domain/workflow.js';
import { statusBadge, langChip, notConnected, toast, announce } from '../ui/components.js';
import { state, person } from '../state.js';
import { writeRecovery, readRecovery, removeRecovery } from '../editor/recovery.js';
import { correctionNotice, reviewDialog } from './article-corrections.js';
import { openCorrection as waitingCorrection } from '../domain/corrections.js';
import { api } from '../api/index.js';

export const LANG_DIR = { fa: 'rtl', en: 'ltr', de: 'ltr' };
const recKey = (id, lang) => `${id}.${lang}`;
const dropRecovery = (id, lang) => removeRecovery(localStorage, state.me?.id, recKey(id, lang));
let ctx = null;
export const isActive = () => Boolean(ctx);

export const title = () => t('tr.screenTitle');

/** Language tabs shared by the Persian editor and this screen: links, each with its own status. */
export function languageTabs(article, current) {
  const live = liveLanguages(article);
  return html`<nav class="lang-tabs" aria-label="${t('side.languages')}"><ul>${article.translations.map((tr) => {
    const href = tr.language === 'fa' ? `#/articles/${article.id}` : `#/articles/${article.id}/lang/${tr.language}`;
    const cur = tr.language === current;
    return html`<li><a class="lang-tab${cur ? ' is-active' : ''}" href="${href}" ${cur ? html`aria-current="page"` : ''}>
      <span>${t(`lang.${tr.language}`)}${tr.language === 'fa' ? ` (${t('side.source')})` : ''}</span> ${langChip(tr.language, tr.status)}
      ${live.includes(tr.language) ? html`<span class="live-mark">${t('wf.live')}</span>` : ''}</a></li>`;
  })}</ul></nav>`;
}

/** Who may approve this language (shown so a reporter or editor knows whom to ask). */
const reviewersOf = (lang) => state.people.filter((p) => p.active !== false && (p.reviewLanguages || []).includes(lang) && (p.permissions || []).includes('translation.approve')).map(nameOf);

// ---------------------------------------------------------------- render
export async function render(main, { id, lang }) {
  if (!['en', 'de'].includes(lang)) { location.hash = `#/articles/${id}`; return undefined; }
  const article = await api.getArticle(id);
  if (!main.isConnected) return undefined;
  const me = state.me;
  const tr = article.translations.find((x) => x.language === lang);
  const fa = article.translations.find((x) => x.language === 'fa');
  const waiting = isLive(article, lang) && waitingCorrection(article); // live text: read-only while a correction waits
  const editable = canEditArticle(me, article) && !waiting;
  const correction = editable && isLive(article, lang);
  const publicSources = article.sources.filter((s) => !s.confidential);
  ctx = { id, lang, me, article, tr, rev: article.revision, editable, correction, dirty: false, saving: false, timer: null, ed: null, stopped: false, baseline: '' };
  const dir = LANG_DIR[lang];
  const kpLen = (s) => fmtNum((s || '').length);

  renderDom(main, html`<div class="ed ed--tr" data-editable="${editable}">
  <div class="ed__bar">
    <a class="btn btn--ghost btn--sm" href="#/articles/${id}">${icon('back', { dir: true })}${t('tr.backToSource')}</a>
    ${statusBadge(article.status)}
    <span class="ed__status" id="ed-status" role="status">${correction ? t('wf.correction.noAutosave') : editable && tr.updatedAt ? t('ed.saved', { time: fmtDateTime(tr.updatedAt) }) : ''}</span>
    <span class="ed__bar-end">
      ${editable && !correction ? html`<button type="button" class="btn btn--secondary" data-action="tr-save">${t('ed.save')}</button>` : ''}
      ${correction ? html`<button type="button" class="btn btn--secondary" data-action="tr-correct" aria-haspopup="dialog">${t('wf.correction.save')}</button>` : ''}
      <button type="button" class="btn btn--ghost" data-action="tr-preview">${icon('eye')}${t('pv.open')}</button>
      ${actionButtons(me, article, lang)}
    </span>
  </div>
  <h1 class="ed-tr__title" tabindex="-1">${t('tr.title', { lang: t(`lang.${lang}`) })}: <span lang="fa" dir="rtl">${fa.headline || t('new.title')}</span></h1>
  ${languageTabs(article, lang)}
  ${correctionNotice(me, article, { canContinue: correction && (article.pendingCorrection?.languages || []).includes(lang) })}
  ${notices(me, article, tr, editable, correction, waiting)}
  <div id="ed-recovery"></div>
  <div class="error-summary" id="ed-errors" tabindex="-1" hidden></div>
  <div class="tr-grid">
    <section class="tr-source" aria-labelledby="tr-src-h">
      <details class="tr-source__details" id="tr-src-details">
        <summary><h2 id="tr-src-h">${t('tr.sourceTitle')} ${langChip('fa', fa.status)}</h2></summary>
        <p class="tr-source__label">${t('ed.headline')}</p>
        <p class="tr-source__headline" lang="fa" dir="rtl">${fa.headline}</p>
        <div class="ver-kp"><p class="ver-kp__label">${t('ed.keyPoints')}</p><ul lang="fa" dir="rtl">${(fa.keyPoints || []).map((k) => html`<li>${k}</li>`)}</ul></div>
        <div class="ver-body tr-source__body" id="tr-src-body" lang="fa" dir="rtl"></div>
        ${publicSources.length ? html`<p class="tr-source__label">${t('ed.sources')}</p><ul class="tr-source__list" lang="fa" dir="rtl">${publicSources.map((s) => html`<li>${s.label?.fa || ''}${s.url ? html` · <span dir="ltr">${s.url}</span>` : ''}</li>`)}</ul>` : ''}
      </details>
    </section>
    <section class="tr-target" aria-labelledby="tr-tgt-h">
      <h2 id="tr-tgt-h">${t('tr.targetTitle', { lang: t(`lang.${lang}`) })} ${langChip(lang, tr.status)}</h2>
      ${tr.origin === 'pasted_from_tool' ? html`<p class="notice notice--warn">${icon('alert')}<span>${t('tr.pastedNote')}</span></p>` : ''}
      <div class="field" id="f-headline" data-field="headline">
        <label class="field__label" for="tr-headline">${t('ed.headline')}</label>
        <textarea class="textarea ed-headline" id="tr-headline" rows="2" maxlength="${LIMITS.headline}" lang="${lang}" dir="${dir}" aria-describedby="tr-headline-count" ${editable ? '' : html`readonly`}>${tr.headline || ''}</textarea>
        <p class="field__count" id="tr-headline-count" aria-live="off">${t('ed.counter', { n: kpLen(tr.headline), max: fmtNum(LIMITS.headline) })}</p>
      </div>
      <div class="field" id="f-body" data-field="body">
        <span class="field__label" id="tr-body-label">${t('tr.bodyLabel')}</span>
        ${editable ? toolbar() : ''}
        <div class="ed-surface" id="tr-surface" aria-labelledby="tr-body-label" data-loading="true"><p class="loading">${t('ed.loadingEditor')}</p></div>
      </div>
      ${publicSources.length ? html`<fieldset class="field" id="f-sourceLabels" data-field="sourceLabels"><legend class="field__label">${t('tr.sourceLabels', { lang: t(`lang.${lang}`) })}</legend>
        ${publicSources.map((s, i) => html`<div class="field"><label class="field__label field__label--sub" for="tr-src-${i}"><span lang="fa" dir="rtl">${s.label?.fa || s.url || ''}</span></label>
          <input class="input" id="tr-src-${i}" data-src-id="${s.id}" value="${s.label?.[lang] || ''}" lang="${lang}" dir="${dir}" maxlength="${LIMITS.sourceLabel}" ${editable ? '' : html`readonly`}></div>`)}
      </fieldset>` : ''}
      <div class="tr-tools">
        ${editable ? html`<label class="check"><input type="checkbox" id="tr-origin" ${tr.origin === 'pasted_from_tool' ? html`checked` : ''}><span>${t('tr.originTool')}</span></label>` : ''}
        ${notConnected('aiTranslation', t('side.translate'), { iconName: 'translate', block: true })}
      </div>
    </section>
  </div>
  ${trDialog()}${correctionDialog()}${reviewDialog()}
</div>`);

  // Persian body: sanitised again before it is shown (sanitise on render).
  const { sanitizeHtml } = await import('../editor/sanitize.js');
  if (!main.isConnected || ctx?.id !== id || ctx.lang !== lang) return undefined; // stale render
  renderDom($('#tr-src-body'), raw(sanitizeHtml(fa.bodyHtml || '')));
  // Side by side on wide screens (open); on phones the Persian original starts folded so the text to edit comes first.
  if (window.matchMedia('(min-width: 1024px)').matches) $('#tr-src-details').open = true;
  wireFields(main);

  const mine = ctx;
  const mod = await import('../editor/editor.js');
  const surface = $('#tr-surface', main);
  if (ctx !== mine || !main.isConnected || !surface) return undefined; // stale render
  surface.innerHTML = '';
  surface.removeAttribute('data-loading');
  ctx.ed = mod.createArticleEditor(surface, {
    lang, editable, withSources: false,
    labels: { keyPoints: t('ed.keyPoints'), sources: t('ed.sources'), keyPointN: t('ed.keyPointN'), num: fmtNum, sourcePlaceholder: '', bodyPlaceholder: t('tr.bodyPlaceholder'), bodyLabel: t('tr.bodyLabel') },
    content: { keyPoints: tr.keyPoints || [], bodyHtml: tr.bodyHtml || '' },
    onChange: () => markDirty(),
  });
  ctx.baseline = JSON.stringify(collect());
  if (editable) {
    offerRecovery();
    if (!correction) ctx.timer = setInterval(() => { if (ctx?.dirty && !ctx.saving && !ctx.stopped) save({ autosave: true }); }, APP_CONFIG.autosaveSeconds * 1000);
    window.addEventListener('beforeunload', beforeUnload);
  }
  return cleanup;
}

function cleanup() {
  if (!ctx) return;
  clearInterval(ctx.timer);
  window.removeEventListener('beforeunload', beforeUnload);
  if (ctx.dirty && !ctx.stopped && !ctx.correction) save({ autosave: true }).catch(() => {});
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

// ---------------------------------------------------------------- notices + buttons
const TR_BUTTONS = { request_review: ['tr.requestReview', 'primary'], approve: ['tr.approve', 'primary'], send_back: ['tr.sendBack', 'secondary'], confirm: ['tr.confirm', 'primary'] };
const TR_ORDER = ['send_back', 'request_review', 'approve', 'confirm'];
function actionButtons(me, article, lang) {
  const acts = translationActions(me, article, lang);
  return html`${TR_ORDER.filter((a) => acts.includes(a)).map((a) => {
    const [key, style] = TR_BUTTONS[a];
    return html`<button type="button" class="btn btn--${style}" data-action="tr-action" data-tr="${a}" ${a === 'request_review' ? '' : html`aria-haspopup="dialog"`}>${t(key)}</button>`;
  })}`;
}

function notices(me, article, tr, editable, correction, waiting) {
  const out = [];
  const lang = tr.language;
  const L = t(`lang.${lang}`);
  if (!editable && !waiting) out.push(html`<p class="notice notice--info">${icon('lock')}<span>${t('tr.readOnly')}</span></p>`);
  if (tr.status === 'draft' && tr.lastReview) out.push(html`<p class="notice notice--warn" dir="auto">${icon('edit')}<span>${t('tr.sentBack', { name: nameOf(person(tr.lastReview.by)), text: tr.lastReview.text })}</span></p>`);
  if (tr.status === 'awaiting_review') {
    if (canApproveTranslation(me, lang)) {
      const own = tr.updatedBy === me.id && !translationActions(me, article, lang).includes('approve');
      out.push(html`<p class="notice notice--info">${icon('inbox')}<span>${own ? t('tr.ownText', { lang: L }) : t('tr.reviewYou', { lang: L })}</span></p>`);
    } else out.push(html`<p class="notice notice--info">${icon('inbox')}<span>${t('tr.reviewOthers', { lang: L, names: reviewersOf(lang).join('، ') || '—' })}</span></p>`);
  }
  if (tr.status === 'approved' && tr.reviewerId) out.push(html`<p class="notice notice--success">${icon('check')}<span>${t('tr.approvedBy', { name: nameOf(person(tr.reviewerId)), time: fmtDateTime(tr.reviewedAt) })}${!isLive(article, lang) && article.status === 'published' ? ` ${t('tr.notLiveYet')}` : ''}</span></p>`);
  if (tr.status === 'approved' && editable && !correction) out.push(html`<p class="notice notice--warn">${icon('alert')}<span>${t('tr.approvedEdit')}</span></p>`);
  if (needsCheck(article, lang)) {
    const mine = translationActions(me, article, lang).includes('confirm');
    out.push(html`<div class="notice notice--warn" id="tr-needs-check">${icon('alert')}<span><strong>${t('tr.needsCheck')}</strong> ${mine ? t('tr.needsCheckYou', { lang: L }) : t('tr.needsCheckOthers', { lang: L, names: reviewersOf(lang).join('، ') || '—' })}</span></div>`);
  }
  if (correction) out.push(html`<div class="notice notice--warn">${icon('edit')}<span><strong>${t('wf.correction.title')}</strong> ${t('tr.correctionBody', { lang: L })}</span></div>`);
  return html`${out}`;
}

// ---------------------------------------------------------------- toolbar (body formatting)
const TB = [['undo', 'history', 'tb.undo'], ['redo', 'arrow', 'tb.redo'], null, ['h2', null, 'tb.h2', 'H2'], ['h3', null, 'tb.h3', 'H3'], ['paragraph', null, 'tb.paragraph', '¶'], null,
  ['bold', null, 'tb.bold', 'B'], ['italic', null, 'tb.italic', 'I'], null, ['bullets', 'listBullet', 'tb.bullets'], ['numbers', 'listNumber', 'tb.numbers'], ['quote', 'quote', 'tb.quote']];
function toolbar() {
  return html`<div class="tb" role="toolbar" aria-label="${t('tb.label')}" aria-controls="tr-surface">${TB.map((b) => (b === null
    ? html`<span class="tb__sep" aria-hidden="true"></span>`
    : html`<button type="button" class="tb__btn tb__btn--${b[0]}" data-tr-tb="${b[0]}" aria-label="${b[3] ? `${b[3]} ${t(b[2])}` : t(b[2])}" title="${t(b[2])}">${b[1] ? icon(b[1], { dir: b[0] === 'redo' || b[0] === 'undo' }) : html`<span aria-hidden="true" lang="en">${b[3]}</span>`}</button>`))}</div>`;
}
export function runTool(name) {
  const ed = ctx?.ed?.editor;
  if (!ed) return;
  const inBody = ed.state.selection.$from.parent.type.name !== 'keyPoint';
  const c = ed.chain().focus();
  if (!inBody && !['undo', 'redo'].includes(name)) return;
  ({
    undo: () => c.undo().run(), redo: () => c.redo().run(), h2: () => c.toggleHeading({ level: 2 }).run(), h3: () => c.toggleHeading({ level: 3 }).run(),
    paragraph: () => c.setParagraph().run(), bold: () => c.toggleBold().run(), italic: () => c.toggleItalic().run(),
    bullets: () => c.toggleBulletList().run(), numbers: () => c.toggleOrderedList().run(), quote: () => c.toggleBlockquote().run(),
  }[name] || (() => {}))();
}

// ---------------------------------------------------------------- fields, saving, recovery
function wireFields(main) {
  const head = $('#tr-headline');
  head?.addEventListener('input', () => { $('#tr-headline-count').textContent = t('ed.counter', { n: fmtNum(head.value.length), max: fmtNum(LIMITS.headline) }); markDirty(); });
  for (const inp of $$('[data-src-id]', main)) inp.addEventListener('input', markDirty);
  $('#tr-origin')?.addEventListener('change', markDirty);
}

function collect() {
  const read = ctx.ed ? ctx.ed.read() : { keyPoints: ctx.tr.keyPoints || [], bodyHtml: ctx.tr.bodyHtml || '' };
  return {
    headline: $('#tr-headline')?.value.trim() ?? '',
    keyPoints: [0, 1, 2].map((i) => (read.keyPoints[i] || '').trim()),
    bodyHtml: read.bodyHtml,
    sourceLabels: Object.fromEntries($$('[data-src-id]').map((i) => [i.dataset.srcId, i.value.trim()])),
    origin: $('#tr-origin')?.checked ? 'pasted_from_tool' : 'human',
  };
}

function markDirty() {
  if (!ctx || !ctx.editable) return;
  const snap = collect();
  ctx.dirty = JSON.stringify(snap) !== ctx.baseline;
  if (ctx.dirty) {
    writeRecovery(localStorage, state.me?.id, recKey(ctx.id, ctx.lang), { at: new Date().toISOString(), rev: ctx.rev, snap });
    setStatus(t('ed.unsaved'));
  }
}
function setStatus(text, kind = '') {
  const el = $('#ed-status');
  if (!el) return;
  el.dataset.kind = kind;
  el.textContent = text ?? t('ed.saved', { time: fmtDateTime(new Date().toISOString()) });
}

function showSaveProblem(e, autosave = false) {
  const known = `err.${e.problem?.code}`;
  if (e.status === 412) { ctx.stopped = true; setStatus(t('ed.conflict'), 'error'); announce(t('ed.conflict')); }
  else if (e.status === 400 || e.status === 422) { showErrors(e.problem?.errors || {}); setStatus(t('err.validation'), 'error'); }
  else if (e.status === 409 && t(known) !== known) { setStatus(t(known), 'error'); if (!autosave) announce(t(known)); }
  else { setStatus(t('ed.saveError'), 'error'); if (!autosave) announce(t('ed.saveError')); }
}

/** Live language: the change waits for a second person (no direct save). */
async function proposeCorrection(note) {
  const c = ctx;
  if (!c?.correction || c.saving) return false;
  c.saving = true;
  setStatus(t('ed.saving'));
  const { origin: _origin, ...text } = collect();
  try {
    await api.proposeCorrection(c.id, { note, translations: [{ language: c.lang, ...text }] }, { revision: c.rev });
    c.dirty = false;
    dropRecovery(c.id, c.lang);
    toast(t('wf.done.correction'), 'success');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    return true;
  } catch (e) {
    showSaveProblem(e);
    return false;
  } finally { c.saving = false; }
}
/** Puts the text of a correction that was sent back into the editor again. */
export async function continueCorrection(correctionId) {
  const c = ctx;
  const { after } = await api.getCorrection(c.id, correctionId);
  if (ctx !== c || !c.ed) return;
  const text = after.translations.find((x) => x.language === c.lang);
  $('#tr-headline').value = text.headline || '';
  c.ed.load({ keyPoints: text.keyPoints, bodyHtml: text.bodyHtml });
  for (const i of $$('[data-src-id]')) i.value = after.sources.find((s) => s.id === i.dataset.srcId)?.label?.[c.lang] || '';
  markDirty();
  toast(t('corr.continued'), 'info');
  $('#tr-headline').focus();
}

export async function save({ autosave = false } = {}) {
  if (!ctx || !ctx.editable || ctx.stopped) return false;
  if (ctx.saving) { if (!autosave) ctx.saveAgain = true; return false; } // a click during an autosave runs right after it
  if (ctx.correction) { if (!autosave) openCorrection(); return false; } // live: never saved directly
  const c = ctx;
  c.saving = true;
  setStatus(t('ed.saving'));
  const snap = collect();
  try {
    const res = await api.saveTranslation(c.id, c.lang, snap, { revision: c.rev, autosave });
    c.rev = res.revision;
    const before = c.tr.status;
    c.tr = res;
    c.baseline = JSON.stringify(snap);
    c.dirty = JSON.stringify(collect()) !== c.baseline;
    if (!c.dirty) dropRecovery(c.id, c.lang);
    setStatus(c.dirty ? t('ed.unsaved') : null, c.dirty ? '' : 'ok');
    if (!autosave) announce(t('ed.saved', { time: fmtDateTime(res.updatedAt) }));
    if (res.status !== before) toast(t('tr.backToDraft', { lang: t(`lang.${c.lang}`) }), 'info');
    if (!autosave && res.status !== before) window.dispatchEvent(new HashChangeEvent('hashchange'));
    return true;
  } catch (e) {
    if (ctx === c) showSaveProblem(e, autosave);
    return false;
  } finally {
    c.saving = false;
    if (c.saveAgain && ctx === c) { c.saveAgain = false; setTimeout(() => { save(); }, 0); }
  }
}

function offerRecovery() {
  const rec = readRecovery(localStorage, state.me?.id, recKey(ctx.id, ctx.lang));
  if (!rec?.snap) return;
  if (JSON.stringify(rec.snap) === ctx.baseline) { dropRecovery(ctx.id, ctx.lang); return; }
  renderDom($('#ed-recovery'), html`<div class="notice notice--warn recovery" role="alert">${icon('history')}<div><strong>${t('ed.recoveryTitle')}</strong>
    <p>${t('ed.recoveryBody', { time: fmtDateTime(rec.at) })}</p>
    <div class="side-actions"><button type="button" class="btn btn--primary btn--sm" data-action="tr-restore">${t('ed.restore')}</button>
    <button type="button" class="btn btn--ghost btn--sm" data-action="tr-discard">${t('ed.discard')}</button></div></div></div>`);
}
export function restoreRecovery() {
  const rec = readRecovery(localStorage, state.me?.id, recKey(ctx.id, ctx.lang));
  if (!rec?.snap) return;
  const s = rec.snap;
  $('#tr-headline').value = s.headline;
  ctx.ed?.load({ keyPoints: s.keyPoints, bodyHtml: s.bodyHtml });
  for (const i of $$('[data-src-id]')) if (s.sourceLabels?.[i.dataset.srcId] !== undefined) i.value = s.sourceLabels[i.dataset.srcId];
  if ($('#tr-origin')) $('#tr-origin').checked = s.origin === 'pasted_from_tool';
  renderDom($('#ed-recovery'), html``);
  markDirty();
  toast(t('ed.restored'), 'success');
}
export function discardRecovery() {
  dropRecovery(ctx.id, ctx.lang);
  renderDom($('#ed-recovery'), html``);
}

function showErrors(errors) {
  const box = $('#ed-errors');
  const keys = Object.keys(errors);
  if (!box || !keys.length) return;
  const label = { headline: 'ed.headline', keyPoints: 'ed.keyPoints', body: 'tr.bodyLabel', sourceLabels: 'ed.sources', comment: 'wf.comment' };
  const anchor = { keyPoints: 'f-body', body: 'f-body' };
  box.hidden = false;
  renderDom(box, html`<h2>${t('err.summary')}</h2><ul>${keys.map((k) => html`<li><a href="#${anchor[k] || `f-${k}`}" data-action="focus-field">${t(label[k] || 'err.validation')}: ${t([].concat(errors[k])[0])}</a></li>`)}</ul>`);
  box.focus();
}

// ---------------------------------------------------------------- language actions
function trDialog() {
  return html`<dialog class="dialog" id="tr-dialog" aria-labelledby="tr-dlg-title"><form method="dialog" data-form="tr" novalidate></form></dialog>`;
}
let pending = null;
export async function runAction(action) {
  if (!ctx) return;
  const L = t(`lang.${ctx.lang}`);
  if (action === 'confirm') { await transition({ action }); return; }
  if (action === 'request_review') {
    if (ctx.dirty && !(await save())) return;
    const errs = validateTranslation(collect());
    if (Object.keys(errs).length) { showErrors(errs); return; }
    await transition({ action });
    return;
  }
  pending = action;
  const dlg = $('#tr-dialog');
  const err = html`<p class="field__error" id="tr-err" hidden></p>`;
  const buttons = (label) => html`<div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${label}</button>
    <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>`;
  renderDom(dlg.querySelector('form'), action === 'approve'
    ? html`<h2 id="tr-dlg-title">${t('tr.approveTitle', { lang: L })}</h2><p>${t('tr.approveHelp')}</p>
      ${ctx.tr.origin === 'pasted_from_tool' ? html`<p class="notice notice--warn">${icon('alert')}<span>${t('tr.pastedNote')}</span></p>` : ''}
      <label class="check"><input type="checkbox" id="tr-confirm" name="confirm" required aria-describedby="tr-err"><span>${t('tr.approveConfirm', { lang: L })}</span></label>${err}
      ${buttons(t('tr.approve'))}`
    : html`<h2 id="tr-dlg-title">${t('tr.sendBackTitle', { lang: L })}</h2><p>${t('wf.sendBackHelp')}</p>
      <div class="field"><label class="field__label" for="tr-text">${t('wf.comment')}</label>
      <textarea class="textarea" id="tr-text" name="text" rows="4" dir="auto" maxlength="${WF_LIMITS.commentMax}" required aria-describedby="tr-err"></textarea>${err}</div>
      ${buttons(t('tr.sendBack'))}`);
  dlg.showModal();
}
export async function submitDialog(form, submitter) {
  const dlg = $('#tr-dialog');
  if (submitter?.value !== 'ok') { dlg.close(); pending = null; return; }
  const fail = (key) => { const e = $('#tr-err'); e.hidden = false; renderDom(e, html`${icon('alert')}<span>${t(key)}</span>`); const f = form.querySelector('[required]'); f?.setAttribute('aria-invalid', 'true'); f?.focus(); };
  const req = { action: pending };
  if (pending === 'approve' && !form.confirm.checked) return fail('tr.val.confirm');
  if (pending === 'send_back') {
    const text = form.text.value.trim();
    if (text.length < WF_LIMITS.commentMin) return fail('val.comment');
    req.comment = text;
  }
  if (await transition(req, fail)) { dlg.close(); pending = null; }
}
async function transition(req, onFieldError) {
  const c = ctx;
  if (c.dirty && c.editable && !c.correction && !(await save())) return false;
  try {
    await api.transitionTranslation(c.id, c.lang, req, { revision: c.rev });
  } catch (e) {
    const errs = e.problem?.errors;
    if (errs && onFieldError && errs.comment) { onFieldError(errs.comment); return false; }
    if (errs) { $('#tr-dialog')?.close(); showErrors(errs); return false; }
    const key = `err.${e.problem?.code}`;
    toast(t(key) === key ? t('err.generic') : t(key), 'info');
    return false;
  }
  dropRecovery(c.id, c.lang);
  toast(t(`tr.done.${req.action}`, { lang: t(`lang.${c.lang}`) }), 'success');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  return true;
}

// ---------------------------------------------------------------- correction (live language)
function correctionDialog() {
  return html`<dialog class="dialog" id="trc-dialog" aria-labelledby="trc-title"><form method="dialog" data-form="tr-correction" novalidate>
    <h2 id="trc-title">${t('wf.correction.save')}</h2><p>${t('wf.correction.help')}</p>
    <div class="field"><label class="field__label" for="trc-note">${t('wf.correction.note')}</label>
    <textarea class="textarea" id="trc-note" name="note" rows="3" dir="auto" maxlength="${WF_LIMITS.correctionMax}" required aria-describedby="trc-err"></textarea>
    <p class="field__error" id="trc-err" hidden>${icon('alert')}<span>${t('val.correctionNote')}</span></p></div>
    <div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${t('wf.correction.publish')}</button>
    <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div></form></dialog>`;
}
export function openCorrection() {
  if (!ctx?.correction) return;
  if (!ctx.dirty) { announce(t('ed.noChanges')); return; }
  $('#trc-dialog').showModal();
}
export async function submitCorrection(form, submitter) {
  const dlg = $('#trc-dialog');
  if (submitter?.value !== 'ok') { dlg.close(); return; }
  const note = form.note.value.trim();
  if (checkCorrectionNote(note)) { $('#trc-err').hidden = false; form.note.setAttribute('aria-invalid', 'true'); form.note.focus(); return; }
  dlg.close();
  await proposeCorrection(note);
}

/** Preview shows the saved text: save pending edits first (a pending correction is not saved silently). */
export async function openPreview() {
  if (!ctx) return;
  if (ctx.dirty && ctx.editable && ctx.correction) toast(t('pv.unsavedCorrection'), 'info');
  else if (ctx.dirty && ctx.editable && !(await save({ autosave: true }))) return;
  location.hash = `#/articles/${ctx.id}/preview?lang=${ctx.lang}`;
}
