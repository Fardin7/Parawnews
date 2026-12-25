// Editorial rules shared by the editor UI and the mock "server". Pure (unit-tested).
// The real back end must enforce the same rules (server-side, not built yet).
import { htmlTextLength } from '../editor/doc-model.js';

export const LIMITS = Object.freeze({ headline: 200, standfirst: 400, keyPoint: 240, sourceLabel: 300, sources: 30 });

/**
 * What must be true before an article can be submitted for review.
 * Returns { field: messageKey }; empty object = ready. Fields match the editor's anchors.
 */
export function validateForReview(article, { mediaById = {} } = {}) {
  const errors = {};
  const fa = (article.translations || []).find((t) => t.language === 'fa') || {};
  if (!fa.headline?.trim()) errors.headline = 'val.headline';
  else if (fa.headline.length > LIMITS.headline) errors.headline = 'val.headlineLong';
  const kp = fa.keyPoints || [];
  if ([0, 1, 2].some((i) => !kp[i]?.trim())) errors.keyPoints = 'val.keyPoints';
  else if (kp.some((k) => k.length > LIMITS.keyPoint)) errors.keyPoints = 'val.keyPointLong';
  if (htmlTextLength(fa.bodyHtml) < 1) errors.body = 'val.body';
  const secs = article.sectionIds || [];
  if (secs.length < 1 || secs.length > 2) errors.sections = 'val.sections';
  const p = article.place;
  if (!p || typeof p.lat !== 'number' || typeof p.lon !== 'number') errors.place = 'val.place';
  if (!(article.sources || []).some((s) => s.confidential || labelOf(s))) errors.sources = 'val.sources';
  for (const img of article.images || []) {
    const m = mediaById[img.mediaId];
    if (m && !(m.alt?.fa || m.alt?.en)) { errors.images = 'val.imageAlt'; break; }
  }
  return errors;
}

/** A translation (English, German) is ready for review / approval when headline, 3 key points and body exist. */
export function validateTranslation(t = {}) {
  const errors = {};
  if (!t.headline?.trim()) errors.headline = 'val.headline';
  else if (t.headline.length > LIMITS.headline) errors.headline = 'val.headlineLong';
  const kp = t.keyPoints || [];
  if ([0, 1, 2].some((i) => !kp[i]?.trim())) errors.keyPoints = 'val.keyPoints';
  else if (kp.some((k) => k.length > LIMITS.keyPoint)) errors.keyPoints = 'val.keyPointLong';
  if (htmlTextLength(t.bodyHtml) < 1) errors.body = 'val.body';
  return errors;
}

const labelOf = (s = {}) => (typeof s.label === 'string' ? s.label : s.label?.fa || s.label?.en || s.label?.de || '').trim();

/**
 * The new source list of a story. Labels are merged per language: the Persian editor sends only `fa` and must not wipe
 * the en/de labels of the same source (an empty string clears one). A plain string means the Persian label. Someone who
 * may not see confidential sources can neither add, change nor (by leaving them out) delete them.
 * A confidential source sent with its id and no label was not opened: it keeps what is stored. One that becomes public
 * gets only what was sent now, so nothing stored is uncovered that way. An empty confidential source is not kept.
 */
export function mergeSources(article, list, { maySeeConfidential, nextId }) {
  const next = list.filter((x) => maySeeConfidential || !x.confidential).map((x) => {
    const old = article.sources.find((o) => x.id && o.id === x.id);
    if (x.confidential && x.label == null) return old && { ...old, confidential: true };
    return {
      id: x.id || nextId(),
      label: { ...(old && (x.confidential || !old.confidential) ? old.label : {}), ...(typeof x.label === 'string' ? { fa: x.label } : (x.label || {})) },
      ...(x.url ? { url: x.url } : {}), confidential: Boolean(x.confidential), ...(x.note ? { note: String(x.note).slice(0, 1000) } : {}),
    };
  }).filter((x) => x && (!x.confidential || labelOf(x) || x.url || x.note));
  return maySeeConfidential ? next : [...next, ...article.sources.filter((x) => x.confidential)];
}
/** The first image is the lead image unless it says it is inline. */
export const normImages = (list) => list.map((im, i) => ({ mediaId: im.mediaId, role: i === 0 && im.role !== 'inline' ? 'lead' : (im.role || 'inline') }));

const FIELD_NAMES = { headline: 'headline', standfirst: 'standfirst', keyPoints: 'key points', bodyHtml: 'body' };
/** Human-readable diff summary for version history, e.g. "fa: headline, body (+120 / -14 chars)". */
export function diffSummary(lang, before = {}, after = {}) {
  const changed = [];
  for (const f of ['headline', 'standfirst', 'keyPoints', 'bodyHtml']) {
    if (JSON.stringify(before[f] ?? '') !== JSON.stringify(after[f] ?? '')) changed.push(FIELD_NAMES[f]);
  }
  if (!changed.length) return `${lang}: no text changes`;
  const len = (t) => htmlTextLength(t.bodyHtml) + (t.headline || '').length + (t.keyPoints || []).join('').length;
  const delta = len(after) - len(before);
  return `${lang}: ${changed.join(', ')} (${delta >= 0 ? '+' : ''}${delta} chars)`;
}
