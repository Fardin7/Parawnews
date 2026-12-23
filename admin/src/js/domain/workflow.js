// Article workflow (state machine). Pure: used by the editor UI (which buttons to show) AND by the mock server
// (what to accept). The C# Admin.Api must enforce the same table server-side.
//
//   draft --submit--> in_review --approve--> approved --schedule--> scheduled
//     ^                  |                     |  ^                    |
//     |               send_back            publish unschedule       publish
//     +---- send_back ---+---------------------+  +--------------------+--> published --unpublish--> unpublished
//     +------------------------------------------- restore -------------------------------------------+
import { can, canEditArticle, canApproveTranslation } from '../config/permissions.js';
import { validateForReview, validateTranslation } from './article-rules.js';

export const TRANSITIONS = Object.freeze({
  submit:     { from: ['draft'], to: 'in_review', perm: 'article.submit' },
  approve:    { from: ['in_review'], to: 'approved', perm: 'article.approve' },
  send_back:  { from: ['in_review', 'approved', 'scheduled'], to: 'draft', perm: 'article.review' },
  schedule:   { from: ['approved'], to: 'scheduled', perm: 'article.schedule' },
  unschedule: { from: ['scheduled'], to: 'approved', perm: 'article.schedule' },
  publish:    { from: ['approved', 'scheduled'], to: 'published', perm: 'article.publish' },
  // A published story can take more languages later, once each is approved (Persian is already live).
  publish_languages: { from: ['published'], to: 'published', perm: 'article.publish' },
  unpublish:  { from: ['published'], to: 'unpublished', perm: 'article.unpublish' },
  restore:    { from: ['unpublished'], to: 'draft', perm: 'article.unpublish' },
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
  if (action === 'approve' && !(user.reviewLanguages || []).includes('fa')) return 'not_native_reviewer'; // the Persian text needs a native reviewer too
  if (action === 'publish_languages' && !unpublishedApproved(article).length) return 'transition_not_allowed';
  return null;
}

/** Actions this user may take on this article now (UI shows exactly these). */
export const availableActions = (user, article) => ACTIONS.filter((a) => !blockReason(user, article, a));

/** Languages that are approved and can go live. */
export const approvedLanguages = (article) => (article.translations || []).filter((t) => t.status === 'approved').map((t) => t.language);
/** Languages readers can see now. Older records without publishedLanguages: every approved language. */
export const liveLanguages = (article) => (article.status === 'published' ? (article.publishedLanguages ?? approvedLanguages(article)) : []);
export const isLive = (article, lang) => liveLanguages(article).includes(lang);
/** Approved languages of a published story that are not live yet ("Publish languages…"). */
export const unpublishedApproved = (article) => (article.status === 'published' ? approvedLanguages(article).filter((l) => !isLive(article, l)) : []);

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
  if (block) return { status: 403, code: block }; // own_story, not_native_reviewer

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
  if (action === 'publish_languages') {
    const open = unpublishedApproved(article);
    const langs = req.languages?.length ? req.languages : open;
    if (langs.some((l) => !open.includes(l))) errors.languages = 'val.langNotApproved';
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

/** Public note of a correction ("corrected on"). Who may write and approve one: corrections.js. */
export function checkCorrectionNote(note) {
  const n = String(note || '').trim();
  if (n.length < WF_LIMITS.correctionMin) return 'val.correctionNote';
  if (n.length > WF_LIMITS.correctionMax) return 'val.tooLong';
  return null;
}

// ---------------------------------------------------------------- per-language workflow (English, German)
// Persian is the source: its status follows the article workflow above. Each translation has its own status
// (not_started -> draft -> awaiting_review -> approved) and needs a NATIVE reviewer (user.reviewLanguages).
// Machine or tool translations are never published unreviewed: only approved languages can go live.
export const TR_TRANSITIONS = Object.freeze({
  request_review: { from: ['draft'], to: 'awaiting_review' },
  approve:        { from: ['awaiting_review'], to: 'approved' },
  send_back:      { from: ['awaiting_review', 'approved'], to: 'draft' },
  // Live text is still right although the Persian text changed (removes the "needs checking" mark).
  confirm:        { from: ['approved'], to: 'approved' },
});
export const TR_ACTIONS = Object.freeze(Object.keys(TR_TRANSITIONS));
/** Readers see this text, but the Persian text changed after it was approved. */
export const needsCheck = (article, lang) => isLive(article, lang) && Boolean((article.translations || []).find((t) => t.language === lang)?.sourceChangedAt);

/** Why a language action is blocked (null = available). */
export function translationBlockReason(user, article, lang, action) {
  const tr = TR_TRANSITIONS[action];
  if (!tr) return 'unknown_action';
  if (lang === 'fa') return 'source_language'; // use the article workflow
  const t = (article.translations || []).find((x) => x.language === lang);
  if (!t || !tr.from.includes(t.status)) return 'transition_not_allowed';
  if (action === 'confirm' && !t.sourceChangedAt) return 'transition_not_allowed';
  if (action === 'request_review') return canEditArticle(user, article) ? null : 'forbidden';
  if (!canApproveTranslation(user, lang)) return 'not_native_reviewer';
  if (action === 'send_back' && isLive(article, lang)) return 'language_live'; // live text changes only by correction
  if (action === 'approve' && t.updatedBy === user.id && !can(user, 'workflow.override')) return 'own_text';
  return null;
}
export const translationActions = (user, article, lang) => TR_ACTIONS.filter((a) => !translationBlockReason(user, article, lang, a));

const TR_CODES = {
  unknown_action: [400, 'validation'], source_language: [409, 'source_language'], transition_not_allowed: [409, 'transition_not_allowed'],
  language_live: [409, 'language_live'], forbidden: [403, 'forbidden'], not_native_reviewer: [403, 'not_native_reviewer'], own_text: [403, 'own_text'],
};
/** Full check of one language transition. Same result shape as checkTransition. */
export function checkTranslationTransition(user, article, lang, req = {}) {
  const block = translationBlockReason(user, article, lang, req.action);
  if (block) {
    const [status, code] = TR_CODES[block];
    return status === 400 ? { status, code, errors: { action: 'val.action' } } : { status, code };
  }
  const t = article.translations.find((x) => x.language === lang);
  const errors = {};
  if (req.action === 'request_review' || req.action === 'approve') Object.assign(errors, validateTranslation(t));
  if (req.action === 'send_back') {
    const c = String(req.comment || '').trim();
    if (c.length < WF_LIMITS.commentMin) errors.comment = 'val.comment';
    else if (c.length > WF_LIMITS.commentMax) errors.comment = 'val.tooLong';
  }
  if (Object.keys(errors).length) return { status: 422, code: 'preconditions_failed', errors };
  return null;
}
