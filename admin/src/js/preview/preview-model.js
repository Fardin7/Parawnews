// Maps an admin Article (contract shape) to the story object the PUBLIC templates expect (pure; unit-tested).
// Only what readers would see goes in: no confidential sources, no hidden byline, no internal notes.

/** Reading time like the public site: about 200 words a minute, at least 1. */
export function readMinutes(text = '') {
  const words = String(text).replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/**
 * @returns {{ ok: false, reason: 'no_text' } | { ok: true, story, view, lang }}
 * opts: { people: [{id, displayName}], mediaById: {id: MediaAsset}, now: ISO, resolveUrl: (relative) => absolute }
 */
export function toPreview(article, lang, { people = [], mediaById = {}, now = new Date().toISOString(), resolveUrl = (u) => u } = {}) {
  const tr = article.translations.find((x) => x.language === lang);
  if (!tr || tr.status === 'not_started' || !tr.headline?.trim()) return { ok: false, reason: 'no_text' };
  const pick = (obj) => (obj?.[lang] || '').trim() || (obj?.fa || '').trim() || (obj?.en || '').trim();
  const lead = article.images?.find((i) => i.role === 'lead');
  const m = lead ? mediaById[lead.mediaId] : null;
  const image = m ? { url: resolveUrl(m.url), alt: pick(m.alt), caption: pick(m.caption), credit: m.credit } : null;
  const lastCorrection = (article.corrections || []).filter((c) => c.notes?.[lang]).at(-1); // only corrections of this language
  const author = article.bylineHidden ? null : (() => { const p = people.find((x) => x.id === article.authorId); return p ? (p.displayName?.[lang] || p.displayName?.en || '') : null; })();
  const story = {
    id: article.id,
    section: article.sectionIds[0],
    place: article.place?.placeId || article.placeId || null,
    author: article.authorId,
    published: article.publishedAt || now,
    corrected: lastCorrection?.at,
    readMin: readMinutes(`${tr.headline} ${tr.standfirst || ''} ${(tr.keyPoints || []).join(' ')} ${tr.bodyHtml || ''}`),
    [lang]: {
      headline: tr.headline.trim(),
      standfirst: (tr.standfirst || '').trim(),
      keyPoints: (tr.keyPoints || []).map((k) => k.trim()).filter(Boolean),
      caption: image?.caption || '',
      correction: lastCorrection?.notes[lang] || '',
    },
  };
  const view = {
    bodyHtml: tr.bodyHtml || '',
    sources: (article.sources || []).filter((s) => !s.confidential).map((s) => pick(s.label)).filter(Boolean),
    author,
    image,
  };
  return { ok: true, story, view, lang };
}
