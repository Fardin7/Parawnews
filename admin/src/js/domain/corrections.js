// Corrections of published stories (v0.11.0). Pure: used by the screens AND by the mock server; the C# twin is
// backend/src/ParawNews.Core/Rules/CorrectionRules.cs.
//
//   propose --> open --approve--> approved (readers get the new text now)
//                 |---send_back--> sent_back (comment for the author)
//                 '---withdraw---> withdrawn (by the author, or because the story was unpublished)
//
// - Readers see nothing before a SECOND person approves. No exception: workflow.override does not count here.
// - The approver needs correction.approve AND the review language of every text that changes.
// - One open correction per story.
import { can, canEditArticle, isActiveUser } from '../config/permissions.js';
import { validateTranslation, mergeSources, normImages, diffSummary } from './article-rules.js';
import { checkCorrectionNote, isLive, WF_LIMITS } from './workflow.js';

const LANGS = ['fa', 'en', 'de'];
const TEXT = ['headline', 'standfirst', 'keyPoints', 'bodyHtml'];
export const CORRECTION_ACTIONS = Object.freeze(['approve', 'send_back', 'withdraw']);

/** The correction that waits for a decision, or the last one if it was sent back. Older ones are history. */
export const currentCorrection = (article) => {
  const last = (article.correctionProposals || []).at(-1);
  return last && ['open', 'sent_back'].includes(last.status) ? last : null;
};
/** Works on stored stories (correctionProposals) and on what the API returns (pendingCorrection). */
export const openCorrection = (article) => {
  const c = article.pendingCorrection || currentCorrection(article);
  return c?.status === 'open' ? c : null;
};

/** Why this person cannot write a correction now (null = they can). */
export function proposeBlockReason(user, article) {
  if (!canEditArticle(user, article)) return 'forbidden';
  if (article.status !== 'published') return 'transition_not_allowed';
  return openCorrection(article) ? 'correction_open' : null;
}

export function correctionBlockReason(user, correction, action) {
  if (!CORRECTION_ACTIONS.includes(action)) return 'unknown_action';
  if (correction.status !== 'open') return 'transition_not_allowed';
  const own = correction.proposedBy === user.id;
  if (action === 'withdraw') return isActiveUser(user) && own ? null : 'forbidden';
  if (!can(user, 'correction.approve')) return 'forbidden';
  if (own) return 'own_correction';
  return correction.languages.every((l) => (user.reviewLanguages || []).includes(l)) ? null : 'not_native_reviewer';
}
export const correctionActions = (user, correction) => CORRECTION_ACTIONS.filter((a) => !correctionBlockReason(user, correction, a));

const STATUS = { unknown_action: 400, transition_not_allowed: 409, correction_open: 409, forbidden: 403, own_correction: 403, not_native_reviewer: 403 };
export const correctionProblem = (code) => (code === 'unknown_action'
  ? { status: 400, code: 'validation', errors: { action: 'val.action' } } : { status: STATUS[code], code });

/** Full check of a decision. Null = allowed, otherwise { status, code, errors? }. */
export function checkCorrectionTransition(user, correction, { action, comment } = {}) {
  const block = correctionBlockReason(user, correction, action);
  if (block) return correctionProblem(block);
  if (action !== 'send_back') return null;
  const c = String(comment || '').trim();
  const key = c.length < WF_LIMITS.commentMin ? 'val.comment' : c.length > WF_LIMITS.commentMax ? 'val.tooLong' : null;
  return key ? { status: 422, code: 'preconditions_failed', errors: { comment: key } } : null;
}

const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

/** Puts a correction on a story object (change a copy to look at it first). Returns what changed. */
export function applyCorrection(article, content, { nextId = () => 'new' } = {}) {
  const changed = [];
  for (const lang of LANGS) {
    const text = content.texts?.[lang];
    if (!text) continue;
    const t = article.translations.find((x) => x.language === lang);
    if (TEXT.every((k) => same(text[k], t[k]))) continue;
    changed.push(diffSummary(lang, t, text));
    for (const k of TEXT) t[k] = structuredClone(text[k]);
  }
  if (content.tags && !same(content.tags, article.tags)) { article.tags = [...content.tags]; changed.push('tags'); }
  if (content.bylineHidden !== undefined && content.bylineHidden !== article.bylineHidden) { article.bylineHidden = content.bylineHidden; changed.push('byline'); }
  if (content.sources) {
    const next = mergeSources(article, content.sources, { maySeeConfidential: content.mayChangeConfidential, nextId });
    const strip = (list) => list.map(({ id: _id, ...r }) => r);
    if (!same(strip(next), strip(article.sources))) { article.sources = next; changed.push('sources'); }
  }
  if (content.images) {
    const next = normImages(content.images);
    if (!same(next, article.images)) { article.images = next; changed.push('images'); }
  }
  for (const [lang, labels] of Object.entries(content.sourceLabels || {})) {
    let hit = false;
    for (const s of article.sources) {
      if (s.confidential || labels[s.id] === undefined || labels[s.id].trim() === (s.label?.[lang] || '')) continue;
      s.label = { ...s.label, [lang]: labels[s.id].trim() };
      hit = true;
    }
    if (hit) changed.push(`${lang}: source names`);
  }
  return changed;
}

/**
 * Languages whose readers are told about the correction, so a note is needed in each: the changed texts, or every live
 * language when only shared details (sources, images, author name) change.
 */
export const noteLanguages = (article, textLanguages) => LANGS.filter((l) => (textLanguages.length ? textLanguages.includes(l) : isLive(article, l)));
/** { 'notes.<lang>': i18n key } for every missing or too short note; empty = fine. */
export const checkNotes = (notes, languages) => Object.fromEntries(languages.map((l) => [`notes.${l}`, checkCorrectionNote(notes?.[l])]).filter(([, key]) => key));
/** Only the notes that are needed: any other would tell readers about a correction they cannot find. */
export const keepNotes = (notes, languages) => Object.fromEntries(languages.map((l) => [l, notes[l].trim()]));

/**
 * Checks a new correction. Returns { problem } or { changed, languages, notes }.
 * `content` is complete text per language (already merged with what the story has).
 */
export function checkProposal(user, article, content, notes) {
  const block = proposeBlockReason(user, article);
  if (block) return { problem: correctionProblem(block) };
  const langs = LANGS.filter((l) => content.texts?.[l] || content.sourceLabels?.[l]);
  if (langs.some((l) => !isLive(article, l))) return { problem: { status: 409, code: 'language_not_live' } };
  const copy = structuredClone(article);
  const changed = applyCorrection(copy, content);
  if (!changed.length) return { problem: { status: 409, code: 'nothing_changed' } };
  const needed = noteLanguages(article, langs);
  const errors = checkNotes(notes, needed);
  if (Object.keys(errors).length) return { problem: { status: 400, code: 'validation', errors } };
  for (const l of langs) {
    const errors = validateTranslation(copy.translations.find((t) => t.language === l));
    if (Object.keys(errors).length) return { problem: { status: 422, code: 'preconditions_failed', errors } };
  }
  return { changed, languages: langs.length ? langs : ['fa'], notes: keepNotes(notes, needed) };
}
