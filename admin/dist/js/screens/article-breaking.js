// Breaking-news lane in the editor side panel (phase 5).
// Flag + ticker text are saved on their own ("fast lane"): they are not story text, so they need no correction
// note on a published story. The chief editor confirms; only then (and once the story is live) the ticker shows it.
import { html, icon, render, $ } from '../ui/dom.js';
import { t, nameOf, fmtDateTime, fmtNum } from '../i18n/index.js';
import { canEditArticle } from '../config/permissions.js';
import { TICKER_MAX, WITHDRAW_MIN, confirmChecks, tickerState, checkTickerLabel } from '../domain/breaking.js';
import { toast } from '../ui/components.js';
import { can, person } from '../state.js';
import { api } from '../api/index.js';
import { getEditorCtx, save } from './article-edit.js';

const LANG_DIR = { fa: 'rtl', en: 'ltr', de: 'ltr' };
const errText = (e) => { const k = `err.${e?.problem?.code}`; return t(k) === k ? t('err.generic') : t(k); };

export const canUseBreaking = (me, a) => canEditArticle(me, a) && a.status !== 'unpublished'; // whoever may edit the story may flag it

/** The side-panel box. Shown to everyone who can see the story; controls only for those allowed. */
export function breakingBox(me, a) {
  const editable = canUseBreaking(me, a);
  const st = tickerState(a);
  if (!editable && st === 'none') return '';
  const b = a.breaking || {};
  const label = b.tickerLabel || {};
  const confirmed = Boolean(b.confirmedAt);
  const stateLine = {
    none: '',
    awaiting: html`<p class="brk-state brk-state--awaiting">${icon('clock')}<span>${t('brk.awaiting', { name: nameOf(person(b.flaggedBy)), time: fmtDateTime(b.flaggedAt) })}</span></p>`,
    confirmed: html`<p class="brk-state brk-state--ok">${icon('check')}<span>${t('brk.confirmedWaiting', { name: nameOf(person(b.confirmedBy)), time: fmtDateTime(b.confirmedAt) })}</span></p>`,
    live: html`<p class="brk-state brk-state--live">${icon('bolt')}<span>${t('brk.live', { name: nameOf(person(b.confirmedBy)), time: fmtDateTime(b.confirmedAt) })}</span></p>`,
  }[st];
  const checks = a.isBreaking && !confirmed ? html`<ul class="ready-list brk-checks" aria-label="${t('brk.checks')}">${confirmChecks(a).map((c) => html`<li class="${c.ok ? 'is-ok' : 'is-missing'}">${icon(c.ok ? 'check' : 'alert')}<span>${t(`brk.check.${c.key}`)}${c.ok ? '' : html`<span class="vh">: ${t('brk.missing')}</span>`}</span></li>`)}</ul>` : '';
  return html`<section class="side-box side-box--breaking" id="f-breaking" aria-labelledby="brk-h">
  <h2 id="brk-h">${icon('bolt')}${t('brk.title')}</h2>
  ${stateLine}
  ${editable ? html`<label class="check"><input type="checkbox" id="brk-flag" ${a.isBreaking ? html`checked` : ''} ${confirmed ? html`disabled aria-describedby="brk-flag-hint"` : ''}><span>${t('side.breakingCheck')}</span></label>
    ${confirmed ? html`<p class="field__hint" id="brk-flag-hint">${t('brk.flagLocked')}</p>` : ''}
    <div id="brk-fields" ${a.isBreaking ? '' : html`hidden`}>
      <p class="field__hint">${t('brk.labelHint', { max: fmtNum(TICKER_MAX) })}</p>
      ${['fa', 'en', 'de'].map((l) => html`<div class="field"><label class="field__label" for="brk-l-${l}">${t('brk.label', { lang: t(`lang.${l}`) })}${l === 'fa' ? html` <span class="req">${t('brk.required')}</span>` : ''}</label>
        <input class="input" id="brk-l-${l}" data-brk-lang="${l}" lang="${l}" dir="${LANG_DIR[l]}" maxlength="${TICKER_MAX}" value="${label[l] || ''}" aria-describedby="brk-err"></div>`)}
      ${confirmed ? html`<p class="field__hint">${t('brk.editResets')}</p>` : ''}
    </div>
    <p class="field__error" id="brk-err" hidden></p>
    <div class="side-actions"><button type="button" class="btn btn--secondary btn--sm" data-action="brk-save">${t('brk.save')}</button></div>`
    : (label.fa ? html`<p class="brk-label" lang="fa" dir="rtl">${label.fa}</p>` : '')}
  ${checks}
  <div class="side-actions">
    ${a.isBreaking && !confirmed && can('breaking.confirm') ? html`<button type="button" class="btn btn--primary btn--sm" data-action="brk-confirm" aria-haspopup="dialog">${icon('check')}${t('brk.confirm')}</button>` : ''}
    ${a.isBreaking && !confirmed && !can('breaking.confirm') ? html`<p class="field__hint">${t('brk.onlyChief')}</p>` : ''}
    ${a.isBreaking && can('breaking.withdraw') ? html`<button type="button" class="btn btn--ghost btn--sm" data-action="brk-withdraw" aria-haspopup="dialog">${icon('close')}${t('brk.withdraw')}</button>` : ''}
  </div>
</section>`;
}

export function breakingDialog() {
  return html`<dialog class="dialog" id="brk-dialog" aria-labelledby="brk-d-title"><form method="dialog" data-form="brk" novalidate></form></dialog>`;
}

/** Called from the editor's change handler. */
export function onFlagChange(checked) { const f = $('#brk-fields'); if (f) f.hidden = !checked; }

function readForm() {
  const tickerLabel = {};
  document.querySelectorAll('[data-brk-lang]').forEach((el) => { tickerLabel[el.dataset.brkLang] = el.value.trim(); });
  return { isBreaking: Boolean($('#brk-flag')?.checked), tickerLabel };
}

function showErr(key) {
  const e = $('#brk-err');
  if (!e) return toast(t(key), 'info');
  e.hidden = false;
  render(e, html`${icon('alert')}<span>${t(key)}</span>`);
}

/** Unsaved story text is saved first (same rule as workflow buttons); a pending correction must be saved by hand. */
async function flushFirst() {
  const c = getEditorCtx();
  if (!c?.dirty || !c.editable) return true;
  if (c.correction) { toast(t('brk.saveCorrectionFirst'), 'info'); return false; }
  return save();
}

async function reloadWith(fn, doneKey) {
  if (!(await flushFirst())) return false;
  const c = getEditorCtx();
  try {
    await fn(c);
  } catch (e) {
    const errs = e.problem?.errors;
    if (errs) { showErr(Object.values(errs)[0]); return false; }
    toast(errText(e), 'info');
    return false;
  }
  toast(t(doneKey), 'success');
  window.dispatchEvent(new HashChangeEvent('hashchange')); // re-render with the new state
  return true;
}

export async function saveBreaking() {
  const c = getEditorCtx();
  if (!c) return;
  const f = readForm();
  const err = checkTickerLabel(f.tickerLabel);
  if (err) return showErr(Object.values(err)[0]);
  if (f.isBreaking && !f.tickerLabel.fa) return showErr('val.breaking.label');
  const patch = {};
  if (f.isBreaking !== c.article.isBreaking) patch.isBreaking = f.isBreaking;
  if (f.isBreaking) patch.tickerLabel = f.tickerLabel;
  if (!Object.keys(patch).length) return toast(t('brk.nothing'), 'info');
  // Text changes that are still unsaved are kept: run the breaking save on the stored revision, then reload.
  await reloadWith((ctx) => api.updateArticle(ctx.id, patch, { revision: ctx.rev }), f.isBreaking ? 'brk.done.saved' : 'brk.done.unflagged');
}

let mode = null;
export function openDialog(which) {
  mode = which;
  const form = $('#brk-dialog form');
  const err = html`<p class="field__error" id="brk-d-err" hidden></p>`;
  const a = getEditorCtx().article;
  const label = a.breaking?.tickerLabel || {};
  render(form, which === 'confirm'
    ? html`<h2 id="brk-d-title">${t('brk.confirm')}</h2><p>${t('brk.confirmHelp')}</p>
      <dl class="brk-summary">
        <dt>${t('brk.label', { lang: t('lang.fa') })}</dt><dd lang="fa" dir="rtl">${label.fa || '—'}</dd>
        ${label.en ? html`<dt>${t('brk.label', { lang: t('lang.en') })}</dt><dd lang="en" dir="ltr">${label.en}</dd>` : ''}
        ${label.de ? html`<dt>${t('brk.label', { lang: t('lang.de') })}</dt><dd lang="de" dir="ltr">${label.de}</dd>` : ''}
        <dt>${t('brk.flaggedAt')}</dt><dd>${fmtDateTime(a.breaking?.flaggedAt)}</dd>
        <dt>${t('brk.sources')}</dt><dd><ul>${a.sources.filter((s) => !s.confidential).map((s) => html`<li dir="auto">${s.label.fa || s.label.en || s.label.de}</li>`)}</ul></dd>
      </dl>
      <label class="check"><input type="checkbox" name="ok" id="brk-ok" aria-describedby="brk-d-err"><span>${t('brk.confirmCheck')}</span></label>${err}
      <div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${t('brk.confirm')}</button>
      <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>`
    : html`<h2 id="brk-d-title">${t('brk.withdraw')}</h2><p>${t('brk.withdrawHelp')}</p>
      <div class="field"><label class="field__label" for="brk-reason">${t('brk.reason')}</label>
      <textarea class="textarea" id="brk-reason" name="reason" rows="3" dir="auto" maxlength="1000" required aria-describedby="brk-d-err"></textarea>${err}</div>
      <div class="dialog__actions"><button class="btn btn--secondary" type="submit" value="ok">${t('brk.withdraw')}</button>
      <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>`);
  $('#brk-dialog').showModal();
}

export async function submitDialog(form, submitter) {
  const dlg = $('#brk-dialog');
  if (submitter?.value !== 'ok') { dlg.close(); mode = null; return; }
  const fail = (key, el) => { const e = $('#brk-d-err'); e.hidden = false; render(e, html`${icon('alert')}<span>${t(key)}</span>`); el?.setAttribute('aria-invalid', 'true'); el?.focus(); };
  if (mode === 'confirm') {
    if (!form.ok.checked) return fail('brk.confirmNeedsCheck', form.ok);
    dlg.close();
    await reloadWith((c) => api.confirmBreaking(c.id, { revision: c.rev }), 'brk.done.confirmed');
    return;
  }
  const reason = form.reason.value.trim();
  if (reason.length < WITHDRAW_MIN) return fail('val.reason', form.reason);
  dlg.close();
  await reloadWith((c) => api.withdrawBreaking(c.id, { reason }, { revision: c.rev }), 'brk.done.withdrawn');
}
