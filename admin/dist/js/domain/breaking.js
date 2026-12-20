// Breaking-news lane rules (pure; used by the UI AND the mock, later mirrored in Admin.Api).
// Fast lane, but never unchecked: a reporter or editor flags a story, the chief editor (breaking.confirm)
// confirms it, and only then may the public ticker show it. The ticker shows an item only while it is
// confirmed AND the story is published in that language, so the ticker never links to an unpublished page.
import { can } from '../config/permissions.js';
import { liveLanguages } from './workflow.js';

export const TICKER_MAX = 90;      // characters per language (ticker is one line on a phone)
export const WITHDRAW_MIN = 5;     // reason length, same as unpublish

const fail = (status, code, errors) => ({ status, code, ...(errors ? { errors } : {}) });

/** Validates ticker labels: Persian required once flagged, every given language <= TICKER_MAX. */
export function checkTickerLabel(label = {}) {
  const errors = {};
  for (const [l, v] of Object.entries(label || {})) {
    if (typeof v === 'string' && v.trim().length > TICKER_MAX) errors[`tickerLabel.${l}`] = 'val.tickerTooLong';
  }
  return Object.keys(errors).length ? errors : null;
}

/** What still blocks confirmation: [{ key, ok }] in display order. */
export function confirmChecks(a) {
  const label = a?.breaking?.tickerLabel || {};
  return [
    { key: 'label', ok: Boolean(label.fa && label.fa.trim()) && !checkTickerLabel(label) },
    { key: 'source', ok: (a?.sources || []).some((s) => !s.confidential && (s.label?.fa || s.label?.en || s.label?.de || '').trim()) },
    { key: 'time', ok: Boolean(a?.breaking?.flaggedAt) },
  ];
}

/** null = allowed, else { status, code, errors? }. */
export function checkBreakingConfirm(user, a) {
  if (!can(user, 'breaking.confirm')) return fail(403, 'forbidden');
  if (!a?.isBreaking) return fail(409, 'not_breaking');
  if (a.breaking?.confirmedAt) return fail(409, 'already_confirmed');
  if (a.status === 'unpublished') return fail(409, 'transition_not_allowed');
  const missing = confirmChecks(a).filter((c) => !c.ok);
  if (missing.length) return fail(422, 'breaking_not_ready', Object.fromEntries(missing.map((c) => [c.key === 'label' ? 'tickerLabel' : c.key === 'source' ? 'sources' : 'flaggedAt', `val.breaking.${c.key}`])));
  return null;
}

export function checkBreakingWithdraw(user, a, reason) {
  if (!can(user, 'breaking.withdraw')) return fail(403, 'forbidden');
  if (!a?.isBreaking) return fail(409, 'not_breaking');
  if (!reason || reason.trim().length < WITHDRAW_MIN) return fail(400, 'validation', { reason: 'val.reason' });
  return null;
}

/** 'none' | 'awaiting' (flagged, not confirmed) | 'confirmed' (waits for publication) | 'live' (on the ticker). */
export function tickerState(a) {
  if (!a?.isBreaking) return 'none';
  if (!a.breaking?.confirmedAt) return 'awaiting';
  return a.status === 'published' && liveLanguages(a).includes('fa') ? 'live' : 'confirmed';
}

/** The public ticker item for one language, or null (ticker hidden). Newest confirmation wins. */
export function tickerItem(articles, lang) {
  const items = articles
    .filter((a) => tickerState(a) === 'live' && liveLanguages(a).includes(lang) && (a.breaking.tickerLabel?.[lang] || '').trim())
    .sort((x, y) => y.breaking.confirmedAt.localeCompare(x.breaking.confirmedAt));
  const a = items[0];
  return a ? { slug: a.slug, label: a.breaking.tickerLabel[lang].trim(), publishedAt: a.publishedAt, confirmedAt: a.breaking.confirmedAt } : null;
}
