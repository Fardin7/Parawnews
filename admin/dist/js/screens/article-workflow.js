// Phase 3: workflow actions, status notices, version history for the editor screen.
// Which buttons appear comes from domain/workflow.js (the same table the server enforces).
import { html, raw, icon, render, $ } from '../ui/dom.js';
import { t, nameOf, fmtDateTime, fmtNum } from '../i18n/index.js';
import { availableActions, approvedLanguages, liveLanguages, unpublishedApproved, WF_LIMITS } from '../domain/workflow.js';
import { notConnectedNote, toast, announce } from '../ui/components.js';
import { can, state, person } from '../state.js';
import { removeRecovery } from '../editor/recovery.js';
import { api } from '../api/index.js';
import { getEditorCtx, save, proposeCorrection, submitForReview, showErrors } from './article-edit.js';

// action -> button label + style. "submit" keeps the editor's own readiness flow.
const BUTTONS = {
  submit: ['ed.submit', 'primary'], approve: ['wf.approve', 'primary'], publish: ['wf.publish', 'primary'],
  send_back: ['wf.sendBack', 'secondary'], schedule: ['wf.schedule', 'secondary'], unschedule: ['wf.unschedule', 'secondary'],
  unpublish: ['wf.unpublish', 'secondary'], restore: ['wf.restore', 'secondary'], publish_languages: ['wf.publishLanguages', 'primary'],
};
const ORDER = ['send_back', 'unschedule', 'schedule', 'unpublish', 'restore', 'submit', 'approve', 'publish', 'publish_languages'];
const DIALOG = new Set(['send_back', 'schedule', 'publish', 'unpublish', 'publish_languages']);

export const isCorrectionMode = (me, article) => article.status === 'published' && can('article.correct');

/** Buttons for the top bar (secondary first, primary last = visually at the end). */
export function actionButtons(me, article) {
  const acts = availableActions(me, article);
  return html`${ORDER.filter((a) => acts.includes(a)).map((a) => {
    const [key, style] = BUTTONS[a];
    return html`<button type="button" class="btn btn--${style}" data-action="wf-action" data-wf="${a}"${DIALOG.has(a) ? html` aria-haspopup="dialog"` : ''}>${t(key)}</button>`;
  })}`;
}

/** Notices at the top of the editor: what the status means for this person. */
export function statusNotices(me, article, editable) {
  const out = [];
  const who = (id) => nameOf(person(id));
  if (article.status === 'in_review' && can('article.approve')) out.push(html`<p class="notice notice--info">${icon('inbox')}<span>${t('wf.note.review')}</span></p>`);
  if (['approved', 'scheduled'].includes(article.status) && editable) out.push(html`<p class="notice notice--warn">${icon('alert')}<span>${t('wf.note.approvedEdit')}</span></p>`);
  if (article.status === 'scheduled' && article.scheduledAt) {
    out.push(html`<div class="notice notice--info">${icon('calendar')}<span>${t('wf.note.scheduled', { time: fmtDateTime(article.scheduledAt) })}
      ${notConnectedNote('scheduledPublishing', t('wf.autoPublish'))}</span></div>`);
  }
  if (article.status === 'unpublished') {
    out.push(html`<p class="notice notice--warn" dir="auto">${icon('alert')}<span>${t('wf.note.unpublished', { name: who(article.unpublishedBy) || '—', time: fmtDateTime(article.unpublishedAt), reason: article.unpublishReason || '' })}</span></p>`);
  }
  if (editable && isCorrectionMode(me, article)) {
    out.push(html`<div class="notice notice--warn">${icon('edit')}<span><strong>${t('wf.correction.title')}</strong> ${t('wf.correction.body')}</span></div>`);
  }
  if (article.corrections?.length) {
    out.push(html`<details class="corrections"><summary>${t('wf.corrections', { n: fmtNum(article.corrections.length) })}</summary><ul>${article.corrections.slice().reverse().map((c) => html`<li><time datetime="${c.at}">${fmtDateTime(c.at)}</time> · ${who(c.by)}${c.approvedBy ? html` · ${t('corr.approvedBy', { name: who(c.approvedBy) })}` : ''}<br><span dir="auto">${c.note}</span></li>`)}</ul></details>`);
  }
  return html`${out}`;
}

// ---------------------------------------------------------------- dialogs
export function workflowDialog() {
  return html`<dialog class="dialog" id="wf-dialog" aria-labelledby="wf-title"><form method="dialog" data-form="wf" novalidate></form></dialog>`;
}

let pending = null; // action whose dialog is open

function dialogBody(action, article) {
  const err = html`<p class="field__error" id="wf-err" hidden></p>`;
  const actions = (label, danger = false) => html`<div class="dialog__actions">
    <button class="btn btn--${danger ? 'secondary' : 'primary'}" type="submit" value="ok">${label}</button>
    <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>`;
  if (action === 'send_back') {
    return html`<h2 id="wf-title">${t('wf.sendBack')}</h2><p>${t('wf.sendBackHelp')}</p>
      <div class="field"><label class="field__label" for="wf-text">${t('wf.comment')}</label>
      <textarea class="textarea" id="wf-text" name="text" rows="4" dir="auto" maxlength="${WF_LIMITS.commentMax}" required aria-describedby="wf-err"></textarea>${err}</div>
      ${actions(t('wf.sendBack'))}`;
  }
  if (action === 'unpublish') {
    return html`<h2 id="wf-title">${t('wf.unpublish')}</h2><p>${t('wf.unpublishHelp')}</p>
      <div class="field"><label class="field__label" for="wf-text">${t('wf.reason')}</label>
      <textarea class="textarea" id="wf-text" name="text" rows="3" dir="auto" maxlength="${WF_LIMITS.reasonMax}" required aria-describedby="wf-err"></textarea>${err}</div>
      ${actions(t('wf.unpublish'), true)}`;
  }
  if (action === 'schedule') {
    return html`<h2 id="wf-title">${t('wf.schedule')}</h2>
      <div class="field"><label class="field__label" for="wf-when">${t('wf.when')}</label>
      <p class="field__hint" id="wf-when-hint">${t('wf.whenHint')}</p>
      <input class="input" type="datetime-local" id="wf-when" name="when" dir="ltr" required aria-describedby="wf-when-hint wf-when-preview wf-err">
      <p class="field__hint" id="wf-when-preview" aria-live="polite"></p>${err}</div>
      ${notConnectedNote('scheduledPublishing', t('wf.autoPublish'))}
      ${actions(t('wf.schedule'))}`;
  }
  if (action === 'publish') {
    const approved = approvedLanguages(article);
    return html`<h2 id="wf-title">${t('wf.publish')}</h2><p>${t('wf.publishHelp')}</p>
      <fieldset class="field"><legend class="field__label">${t('wf.languages')}</legend>
      ${article.translations.map((tr) => {
        const ok = approved.includes(tr.language);
        const src = tr.language === 'fa';
        return html`<label class="check"><input type="checkbox" name="lang" value="${tr.language}" ${ok ? html`checked` : html`disabled`} ${src && ok ? html`disabled data-locked="true"` : ''}>
          <span>${t(`lang.${tr.language}`)} · ${t(`tstatus.${tr.status}`)}${src ? ` (${t('wf.sourceAlways')})` : ''}</span></label>`;
      })}${err}</fieldset>
      ${actions(t('wf.publishNow'))}`;
  }
  if (action === 'publish_languages') {
    const open = unpublishedApproved(article);
    const live = liveLanguages(article);
    return html`<h2 id="wf-title">${t('wf.publishLanguages')}</h2><p>${t('wf.publishLanguagesHelp')}</p>
      <fieldset class="field"><legend class="field__label">${t('wf.languages')}</legend>
      ${article.translations.map((tr) => {
        const isLiveLang = live.includes(tr.language);
        const ok = open.includes(tr.language);
        return html`<label class="check"><input type="checkbox" name="lang" value="${tr.language}" ${isLiveLang ? html`checked disabled data-live="true"` : ok ? html`checked` : html`disabled`}>
          <span>${t(`lang.${tr.language}`)} · ${isLiveLang ? t('wf.live') : t(`tstatus.${tr.status}`)}</span></label>`;
      })}${err}</fieldset>
      ${actions(t('wf.publishNow'))}`;
  }
  return html``;
}

export async function runAction(action) {
  const c = getEditorCtx();
  if (!c) return;
  if (action === 'submit') { await submitForReview(); return; }
  if (DIALOG.has(action)) {
    pending = action;
    const dlg = $('#wf-dialog');
    render(dlg.querySelector('form'), dialogBody(action, c.article));
    dlg.showModal();
    const when = $('#wf-when');
    if (when) {
      when.addEventListener('input', () => {
        const d = new Date(when.value);
        $('#wf-when-preview').textContent = Number.isNaN(d.getTime()) ? '' : t('wf.whenPreview', { time: fmtDateTime(d.toISOString()) });
      });
    }
    return;
  }
  await transition({ action });
}

export async function submitDialog(form, submitter) {
  const dlg = $('#wf-dialog');
  if (submitter?.value !== 'ok') { dlg.close(); pending = null; return; }
  const action = pending;
  const req = { action };
  const fail = (key) => { const e = $('#wf-err'); e.hidden = false; render(e, html`${icon('alert')}<span>${t(key)}</span>`); const f = form.querySelector('[required], input[name=lang]:not([disabled])'); f?.setAttribute('aria-invalid', 'true'); f?.focus(); };
  if (action === 'send_back' || action === 'unpublish') {
    const text = form.text.value.trim();
    const min = action === 'send_back' ? WF_LIMITS.commentMin : WF_LIMITS.reasonMin;
    if (text.length < min) return fail(action === 'send_back' ? 'val.comment' : 'val.reason');
    req[action === 'send_back' ? 'comment' : 'reason'] = text;
  }
  if (action === 'schedule') {
    const d = new Date(form.when.value);
    if (Number.isNaN(d.getTime())) return fail('val.scheduleMissing');
    if (d.getTime() < Date.now() + WF_LIMITS.scheduleMinMinutes * 60000) return fail('val.schedulePast');
    req.scheduledAt = d.toISOString();
  }
  if (action === 'publish' || action === 'publish_languages') req.languages = [...form.querySelectorAll('input[name=lang]')].filter((x) => x.checked && !x.dataset.live).map((x) => x.value);
  if (action === 'publish_languages' && !req.languages.length) return fail('val.langNotApproved');
  const res = await transition(req, { onFieldError: (key) => fail(key) });
  if (res) { dlg.close(); pending = null; }
}

/** Save pending edits first (not in correction mode), then run the transition and reload the screen. */
async function transition(req, { onFieldError } = {}) {
  const c = getEditorCtx();
  if (c.dirty && c.editable && !c.correction) { if (!(await save())) return false; }
  try {
    await api.transitionArticle(c.id, req, { revision: getEditorCtx().rev });
  } catch (e) {
    const errs = e.problem?.errors;
    if (errs && onFieldError) { onFieldError(Object.values(errs)[0]); return false; }
    if (errs) { showErrors(errs); return false; }
    toast(t(`err.${e.problem?.code}`) === `err.${e.problem?.code}` ? t('err.generic') : t(`err.${e.problem?.code}`), 'info');
    return false;
  }
  c.dirty = false;
  removeRecovery(localStorage, state.me?.id, c.id);
  toast(t(`wf.done.${req.action}`), 'success');
  window.dispatchEvent(new HashChangeEvent('hashchange')); // re-render with the new status
  return true;
}

// ---------------------------------------------------------------- correction note before saving a published story
export function correctionDialog() {
  return html`<dialog class="dialog" id="corr-dialog" aria-labelledby="corr-title"><form method="dialog" data-form="correction" novalidate>
    <h2 id="corr-title">${t('wf.correction.save')}</h2><p>${t('wf.correction.help')}</p>
    <div class="field"><label class="field__label" for="corr-note">${t('wf.correction.note')}</label>
    <textarea class="textarea" id="corr-note" name="note" rows="3" dir="auto" maxlength="${WF_LIMITS.correctionMax}" required aria-describedby="corr-err"></textarea>
    <p class="field__error" id="corr-err" hidden>${icon('alert')}<span>${t('val.correctionNote')}</span></p></div>
    <div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${t('wf.correction.publish')}</button>
    <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>
  </form></dialog>`;
}
export function openCorrection() { const d = $('#corr-dialog'); d.querySelector('form').reset(); $('#corr-err').hidden = true; d.showModal(); }
export async function submitCorrection(form, submitter) {
  const d = $('#corr-dialog');
  if (submitter?.value !== 'ok') { d.close(); return; }
  const note = form.note.value.trim();
  if (note.length < WF_LIMITS.correctionMin) { $('#corr-err').hidden = false; form.note.setAttribute('aria-invalid', 'true'); form.note.focus(); return; }
  d.close();
  await proposeCorrection(note);
}

// ---------------------------------------------------------------- version history
const KIND = { created: 'ver.kind.created', edit: 'ver.kind.edit', transition: 'ver.kind.transition', correction: 'ver.kind.correction', restore: 'ver.kind.restore', translation: 'ver.kind.edit' };
export function historyList(versions) {
  if (!versions.length) return html`<p class="muted">${t('side.historyEmpty')}</p>`;
  return html`<ol class="history">${versions.slice(0, 20).map((v, i) => html`<li>
    <span class="history__head"><strong>${t('ver.number', { n: fmtNum(v.number) })}</strong> · ${t(KIND[v.kind] || 'ver.kind.edit')}${i === 0 ? html` · <em>${t('ver.current')}</em>` : ''}</span>
    <time datetime="${v.createdAt}">${fmtDateTime(v.createdAt)}</time> · ${nameOf(person(v.createdBy))}${v.approvedBy ? html` · ${t('corr.approvedBy', { name: nameOf(person(v.approvedBy)) })}` : ''}
    ${v.correctionNote ? html`<br><span dir="auto">${t('ver.note')}: ${v.correctionNote}</span>` : ''}
    <br><span class="muted" dir="ltr" lang="en">${v.summary}</span>
    <br><button type="button" class="btn btn--ghost btn--sm" data-action="ver-view" data-id="${v.id}" aria-haspopup="dialog" aria-label="${t('ver.viewN', { n: fmtNum(v.number) })}">${t('ver.view')}</button>
  </li>`)}</ol>`;
}
export function versionDialog() {
  return html`<dialog class="dialog dialog--wide" id="ver-dialog" aria-labelledby="ver-title"><form method="dialog" data-form="version" novalidate></form></dialog>`;
}
let viewing = null;
export async function viewVersion(versionId) {
  const c = getEditorCtx();
  const v = await api.getVersion(c.id, versionId);
  viewing = v;
  const { sanitizeHtml } = await import('../editor/sanitize.js');
  const fa = v.snapshot.translations.find((x) => x.language === 'fa') || {};
  const isLatest = c.versions?.[0]?.id === v.id;
  const canRestore = can('article.edit.any') && c.editable && !isLatest;
  const needNote = c.article.status === 'published';
  const dlg = $('#ver-dialog');
  render(dlg.querySelector('form'), html`<h2 id="ver-title">${t('ver.number', { n: fmtNum(v.number) })} · ${t(KIND[v.kind] || 'ver.kind.edit')}</h2>
    <p class="muted"><time datetime="${v.createdAt}">${fmtDateTime(v.createdAt)}</time> · ${nameOf(person(v.createdBy))} · ${t(`status.${v.snapshot.status}`)}</p>
    <div class="ver-preview" lang="fa" dir="rtl" tabindex="0" role="region" aria-labelledby="ver-title">
      <h3>${fa.headline || '—'}</h3>
      <aside class="ver-kp"><strong>${t('ed.keyPoints')}</strong><ul>${(fa.keyPoints || []).map((k) => html`<li>${k || '—'}</li>`)}</ul></aside>
      <div class="ver-body">${raw(sanitizeHtml(fa.bodyHtml || ''))}</div>
    </div>
    ${canRestore && needNote ? html`<div class="field"><label class="field__label" for="ver-note">${t('wf.correction.note')}</label>
      <textarea class="textarea" id="ver-note" name="note" rows="2" dir="auto" aria-describedby="ver-err"></textarea>
      <p class="field__error" id="ver-err" hidden>${icon('alert')}<span>${t('val.correctionNote')}</span></p></div>` : ''}
    ${canRestore ? html`<p class="field__hint">${t(needNote ? 'ver.restoreCorrection' : 'ver.restoreHelp')}</p>` : ''}
    <div class="dialog__actions">${canRestore ? html`<button class="btn btn--primary" type="submit" value="restore">${t('ver.restore')}</button>` : ''}
      <button class="btn btn--ghost" type="submit" value="close">${t('ver.close')}</button></div>`);
  dlg.showModal();
}
export async function submitVersion(form, submitter) {
  const dlg = $('#ver-dialog');
  if (submitter?.value !== 'restore' || !viewing) { dlg.close(); return; }
  const c = getEditorCtx();
  const body = {};
  if (c.article.status === 'published') {
    const note = form.note.value.trim();
    if (note.length < WF_LIMITS.correctionMin) { $('#ver-err').hidden = false; form.note.setAttribute('aria-invalid', 'true'); form.note.focus(); return; }
    body.correctionNote = note;
  }
  if (c.dirty && !c.correction) { if (!(await save())) return; }
  try {
    await api.restoreVersion(c.id, viewing.id, body, { revision: getEditorCtx().rev });
  } catch (e) {
    toast(t(`err.${e.problem?.code}`) === `err.${e.problem?.code}` ? t('err.generic') : t(`err.${e.problem?.code}`), 'info');
    return;
  }
  dlg.close();
  c.dirty = false;
  removeRecovery(localStorage, state.me?.id, c.id);
  const done = body.correctionNote ? t('wf.done.correction') : t('ver.restored', { n: fmtNum(viewing.number) });
  toast(done, 'success');
  announce(done);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
