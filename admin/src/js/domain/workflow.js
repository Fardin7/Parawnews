// Article workflow (state machine). Pure: used by the editor UI (which buttons to show) AND by the mock server
// (what to accept). The C# Admin.Api must enforce the same table server-side.
//
//   draft --submit--> in_review --approve--> approved --schedule--> scheduled
//     ^                  |                     |  ^                    |
//     |               send_back            publish unschedule       publish
//     +---- send_back ---+---------------------+  +--------------------+--> published --unpublish--> unpublished
//     +------------------------------------------- restore -------------------------------------------+
import { can, canEditArticle } from '../config/permissions.js';
import { validateForReview } from './article-rules.js';

export const TRANSITIONS = Object.freeze({
  submit:     { from: ['draft'], to: 'in_review', perm: 'article.submit' },
  approve:    { from: ['in_review'], to: 'approved', perm: 'article.approve' },
  send_back:  { from: ['in_review', 'approved', 'scheduled'], to: 'draft', perm: 'article.sendBack' },
  schedule:   { from: ['approved'], to: 'scheduled', perm: 'article.schedule' },
  unschedule: { from: ['scheduled'], to: 'approved', perm: 'article.schedule' },
  publish:    { from: ['approved', 'scheduled'], to: 'published', perm: 'article.publish' },
  unpublish:  { from: ['published'], to: 'unpublished', perm: 'article.unpublish' },
  restore:    { from: ['unpublished'], to: 'draft', perm: 'article.restore' },
});
export const ACTIONS = Object.freeze(Object.keys(TRANSITIONS));

export const WF_LIMITS = Object.freeze({
  commentMin: 5, commentMax: 2000, reasonMin: 5, reasonMax: 1000, correctionMin: 10, correctionMax: 1000,
  scheduleMinMinutes: 5, scheduleMaxDays: 365,
});
const LANGS = ['fa', 'en', 'de'];

/** Four-eyes rule: nobody approves their own story, except the chief editor (workflow.override). */
export const isOwnStory = (user, article) => article.authorId === user.id || article.createdBy === user.id;

/** Why an action is not available (null = available). Status and role only; input is checked by checkTransition. */
export function blockReason(user, article, action) {
  const tr = TRANSITIONS[action];
  if (!tr) return 'unknown_action';
  if (!tr.from.includes(article.status)) return 'transition_not_allowed';
  if (!can(user, tr.perm)) return 'forbidden';
  if (action === 'submit' && !canEditArticle(user, article)) return 'forbidden';
  if (action === 'approve' && isOwnStory(user, article) && !can(user, 'workflow.override')) return 'own_story';
  return null;
}

/** Actions this user may take on this article now (UI shows exactly these). */
export const availableActions = (user, article) => ACTIONS.filter((a) => !blockReason(user, article, a));

/** Languages that are approved and can go live. */
export const approvedLanguages = (article) => (article.translations || []).filter((t) => t.status === 'approved').map((t) => t.language);

/**
 * Full check of one transition request. Returns null if allowed, otherwise
 * { status, code, errors? } (HTTP status + problem code; errors map field -> i18n key).
 */
export function checkTransition(user, article, req = {}, { now = Date.now(), mediaById = {} } = {}) {
  const action = req.action;
  const block = blockReason(user, article, action);
  if (block === 'unknown_action') return { status: 400, code: 'validation', errors: { action: 'val.action' } };
  if (block === 'transition_not_allowed') return { status: 409, code: 'transition_not_allowed' };
  if (block === 'forbidden') return { status: 403, code: 'forbidden' };
  if (block === 'own_story') return { status: 403, code: 'own_story' };

  const errors = {};
  if (action === 'submit' || action === 'approve') Object.assign(errors, validateForReview(article, { mediaById }));
  if (action === 'send_back') {
    const c = String(req.comment || '').trim();
    if (c.length < WF_LIMITS.commentMin) errors.comment = 'val.comment';
    else if (c.length > WF_LIMITS.commentMax) errors.comment = 'val.tooLong';
  }
  if (action === 'unpublish') {
    const r = String(req.reason || '').trim();
    if (r.length < WF_LIMITS.reasonMin) errors.reason = 'val.reason';
    else if (r.length > WF_LIMITS.reasonMax) errors.reason = 'val.tooLong';
  }
  if (action === 'schedule') {
    const at = Date.parse(req.scheduledAt || '');
    if (Number.isNaN(at)) errors.scheduledAt = 'val.scheduleMissing';
    else if (at < now + WF_LIMITS.scheduleMinMinutes * 60000) errors.scheduledAt = 'val.schedulePast';
    else if (at > now + WF_LIMITS.scheduleMaxDays * 86400000) errors.scheduledAt = 'val.scheduleFar';
  }
  if (action === 'publish') {
    const approved = approvedLanguages(article);
    const langs = req.languages?.length ? req.languages : approved;
    if (!approved.includes('fa')) errors.languages = 'val.sourceNotApproved';
    else if (langs.some((l) => !LANGS.includes(l) || !approved.includes(l))) errors.languages = 'val.langNotApproved';
    else if (!langs.includes('fa')) errors.languages = 'val.sourceRequired';
  }
  if (Object.keys(errors).length) return { status: 422, code: 'preconditions_failed', errors };
  return null;
}

/** Correction note for edits to a published story ("corrected on" is shown publicly). */
export function checkCorrectionNote(note) {
  const n = String(note || '').trim();
  if (n.length < WF_LIMITS.correctionMin) return 'val.correctionNote';
  if (n.length > WF_LIMITS.correctionMax) return 'val.tooLong';
  return null;
}
