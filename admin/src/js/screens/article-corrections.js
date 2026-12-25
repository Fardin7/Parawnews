// Corrections of published stories on the editor screens (v0.11.0): notice, before/after dialog with the decision,
// and "continue with this text" after a correction was sent back. Rules: domain/corrections.js.
import { html, raw, icon, render, $ } from '../ui/dom.js';
import { t, nameOf, fmtDateTime } from '../i18n/index.js';
import { correctionActions, checkNotes } from '../domain/corrections.js';
import { WF_LIMITS, checkCorrectionNote } from '../domain/workflow.js';
import { toast } from '../ui/components.js';
import { state, person } from '../state.js';
import { api } from '../api/index.js';

const DIR = { fa: 'rtl', en: 'ltr', de: 'ltr' };
const LANGS = Object.keys(DIR);

/** One public note per language whose readers see the correction. Ids: <prefix>-<lang>. */
export const noteFields = (prefix, languages) => html`${languages.map((l) => {
  const id = `${prefix}-${l}`;
  return html`<div class="field"><label class="field__label" for="${id}">${t(languages.length > 1 ? 'wf.correction.noteIn' : 'wf.correction.note', { lang: t(`lang.${l}`) })}</label>
    <textarea class="textarea" id="${id}" name="note-${l}" rows="${languages.length > 1 ? 2 : 3}" lang="${l}" dir="${DIR[l]}" maxlength="${WF_LIMITS.correctionMax}" required aria-describedby="${id}-err"></textarea>
    <p class="field__error" id="${id}-err" hidden>${icon('alert')}<span>${t('val.correctionNote')}</span></p></div>`;
})}`;
/** The notes, or null after marking what is missing and moving the focus there. */
export function readNotes(prefix, languages) {
  const notes = Object.fromEntries(languages.map((l) => [l, $(`#${prefix}-${l}`).value.trim()]));
  for (const l of languages) {
    const missing = Boolean(checkCorrectionNote(notes[l]));
    $(`#${prefix}-${l}-err`).hidden = !missing;
    $(`#${prefix}-${l}`).setAttribute('aria-invalid', String(missing));
  }
  const first = Object.keys(checkNotes(notes, languages))[0];
  if (first) { $(`#${prefix}-${first.split('.')[1]}`).focus(); return null; }
  return notes;
}
export const notesView = (notes) => html`${LANGS.filter((l) => notes?.[l]).map((l, i) => html`${i ? raw('<br>') : ''}<span lang="${l}" dir="${DIR[l]}">${notes[l]}</span>`)}`;
const notesText = (notes) => LANGS.map((l) => notes?.[l]).filter(Boolean).join(' / ');

let shown = null; // { id, revision, correction }

/** What waits for a second person, or came back. `canContinue` = the current screen can load the sent-back text. */
export function correctionNotice(me, article, { canContinue = false } = {}) {
  const c = article.pendingCorrection;
  if (!c) return '';
  const vars = { name: nameOf(person(c.proposedBy)), time: fmtDateTime(c.proposedAt), note: notesText(c.notes) };
  const compare = html`<button type="button" class="btn btn--secondary btn--sm" data-action="corr-view" data-id="${article.id}" data-correction="${c.id}" data-revision="${article.revision}" aria-haspopup="dialog">${t('corr.compare')}</button>`;
  if (c.status === 'open') {
    const decide = correctionActions(me, c).includes('approve');
    const why = decide ? t('corr.decide') : c.proposedBy === me.id ? t('corr.ownWaiting') : t('corr.othersWaiting');
    return html`<div class="notice notice--info" id="corr-notice" dir="auto">${icon('inbox')}<div><strong>${t('corr.waiting')}</strong>
      <p>${t('corr.waitingBody', vars)}</p><p>${why}</p><div class="side-actions">${compare}</div></div></div>`;
  }
  return html`<div class="notice notice--warn" id="corr-notice" dir="auto">${icon('edit')}<div><strong>${t('corr.sentBack')}</strong>
    <p>${t('ed.sentBack', { name: nameOf(person(c.decidedBy)), text: c.decisionComment || '' })}</p>
    <div class="side-actions">${canContinue ? html`<button type="button" class="btn btn--primary btn--sm" data-action="corr-continue" data-correction="${c.id}">${t('corr.continue')}</button>` : ''}${compare}</div></div></div>`;
}

export function reviewDialog() {
  return html`<dialog class="dialog dialog--wide" id="corr-view-dialog" aria-labelledby="corr-view-title"><form method="dialog" data-form="corr-view" novalidate></form></dialog>`;
}

const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

const sourceText = (s) => [s.label?.fa, s.label?.en, s.label?.de, s.url, s.note].filter(Boolean).join(' · ');

/** Rows of the comparison: only what differs. Values are trusted markup built with html``/sanitised HTML. */
function differences(before, after, { sanitizeHtml, media }) {
  const rows = [];
  const add = (label, b, a, lang) => rows.push({ label, before: b, after: a, lang });
  const list = (items) => html`<ul>${items.map((x) => html`<li>${x || '—'}</li>`)}</ul>`;
  for (const next of after.translations) {
    const old = before.translations.find((x) => x.language === next.language) || {};
    const L = t(`lang.${next.language}`);
    if (!same(old.headline, next.headline)) add(`${L}: ${t('ed.headline')}`, old.headline, next.headline, next.language);
    if (!same(old.standfirst, next.standfirst)) add(`${L}: ${t('corr.standfirst')}`, old.standfirst, next.standfirst, next.language);
    if (!same(old.keyPoints, next.keyPoints)) add(`${L}: ${t('ed.keyPoints')}`, list(old.keyPoints || []), list(next.keyPoints || []), next.language);
    if (!same(old.bodyHtml, next.bodyHtml)) add(`${L}: ${t('ed.body')}`, raw(sanitizeHtml(old.bodyHtml || '')), raw(sanitizeHtml(next.bodyHtml || '')), next.language);
  }
  const open = (x) => (x.sources || []).filter((s) => !s.confidential);
  const sources = (x) => list(open(x).map(sourceText));
  if (!same(open(before), open(after))) add(t('ed.sources'), sources(before), sources(after));
  const images = (x) => list((x.images || []).map((im) => { const m = media.find((y) => y.id === im.mediaId); return m?.alt?.fa || m?.fileName || im.mediaId; }));
  if (!same(before.images, after.images)) add(t('side.lead'), images(before), images(after));
  const byline = (x) => (x.bylineHidden ? t('byline.hidden') : t('corr.bylineShown'));
  if (Boolean(before.bylineHidden) !== Boolean(after.bylineHidden)) add(t('side.byline'), byline(before), byline(after));
  if (!same(before.tags, after.tags)) add(t('corr.tags'), (before.tags || []).join('، '), (after.tags || []).join('، '));
  return rows;
}

export async function openReview({ id, correction: correctionId, revision }) {
  let c, media, sanitize;
  try {
    [c, media, sanitize] = await Promise.all([api.getCorrection(id, correctionId), api.listMedia({ pageSize: 100 }), import('../editor/sanitize.js')]);
  } catch { toast(t('err.generic'), 'info'); return; }
  const dlg = $('#corr-view-dialog');
  if (!dlg) return;
  shown = { id, revision: Number(revision), correction: c };
  const acts = correctionActions(state.me, c);
  const rows = differences(c.before, c.after, { sanitizeHtml: sanitize.sanitizeHtml, media: media.items });
  const cell = (row, side) => html`<div class="corr-side corr-side--${side}"><p class="corr-side__label">${t(`corr.${side}`)}</p><div class="ver-body"${row.lang ? html` lang="${row.lang}" dir="${DIR[row.lang]}"` : html` dir="auto"`}>${row[side] || '—'}</div></div>`;
  render(dlg.querySelector('form'), html`<h2 id="corr-view-title">${t('corr.title')}</h2>
    <p class="muted">${t('corr.by', { name: nameOf(person(c.proposedBy)), time: fmtDateTime(c.proposedAt) })}</p>
    <p dir="auto"><strong>${t('ver.note')}:</strong> ${notesView(c.notes)}</p>
    <div class="corr-diff" tabindex="0" role="region" aria-labelledby="corr-view-title">${rows.map((r) => html`<section class="corr-row"><h3>${r.label}</h3><div class="corr-cols">${cell(r, 'before')}${cell(r, 'after')}</div></section>`)}
      ${[c.before, c.after].some((x) => x.sources.some((s) => s.confidential)) ? html`<section class="corr-row" id="corr-conf"><h3>${t('side.confidential')}</h3><p>${t('corr.confClosed')}</p>
        <button type="button" class="btn btn--secondary btn--sm" data-action="corr-show-conf">${icon('eye')}${t('side.confShow')}</button></section>` : ''}</div>
    ${acts.includes('send_back') ? html`<div class="field"><label class="field__label" for="corr-comment">${t('corr.comment')}</label>
      <textarea class="textarea" id="corr-comment" name="comment" rows="2" dir="auto" maxlength="${WF_LIMITS.commentMax}" aria-describedby="corr-comment-err"></textarea>
      <p class="field__error" id="corr-comment-err" hidden>${icon('alert')}<span>${t('val.comment')}</span></p></div>
      <p class="field__hint">${t('corr.approveHelp')}</p>` : ''}
    <div class="dialog__actions">
      ${acts.includes('approve') ? html`<button class="btn btn--primary" type="submit" value="approve">${t('corr.approve')}</button>` : ''}
      ${acts.includes('send_back') ? html`<button class="btn btn--secondary" type="submit" value="send_back">${t('wf.sendBack')}</button>` : ''}
      ${acts.includes('withdraw') ? html`<button class="btn btn--secondary" type="submit" value="withdraw">${t('corr.withdraw')}</button>` : ''}
      <button class="btn btn--ghost" type="submit" value="close">${t('ver.close')}</button></div>`);
  dlg.showModal();
}

/** Whether a confidential source changed can only be seen by reading both sides; the server writes that down. */
export async function showConfidential() {
  const { id, correction } = shown;
  let sides;
  try { sides = await Promise.all([api.showConfidentialSources(id, {}), api.showConfidentialSources(id, { correctionId: correction.id })]); } catch { toast(t('err.generic'), 'info'); return; }
  const box = $('#corr-conf');
  if (!box) return;
  const side = (name, list) => html`<div class="corr-side corr-side--${name}"><p class="corr-side__label">${t(`corr.${name}`)}</p><div class="ver-body" dir="auto">${list.length ? html`<ul>${list.map((s) => html`<li>${sourceText(s)}</li>`)}</ul>` : '—'}</div></div>`;
  render(box, html`<h3 tabindex="-1">${t('side.confidential')}</h3><div class="corr-cols">${side('before', sides[0])}${side('after', sides[1])}</div>`);
  box.querySelector('h3').focus();
}

export async function submitReview(form, submitter) {
  const dlg = $('#corr-view-dialog');
  const action = submitter?.value;
  if (!shown || !['approve', 'send_back', 'withdraw'].includes(action)) { dlg.close(); return; }
  const req = { action };
  if (action === 'send_back') {
    req.comment = form.comment.value.trim();
    if (req.comment.length < WF_LIMITS.commentMin) { $('#corr-comment-err').hidden = false; form.comment.setAttribute('aria-invalid', 'true'); form.comment.focus(); return; }
  }
  try {
    await api.transitionCorrection(shown.id, shown.correction.id, req, { revision: shown.revision });
  } catch (e) {
    const key = `err.${e.problem?.code}`;
    toast(t(key) === key ? t('err.generic') : t(key), 'info');
    return;
  }
  dlg.close();
  shown = null;
  toast(t(`corr.done.${action}`), 'success');
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
