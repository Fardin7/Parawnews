// Pure mapping between the API fields and the editor document. No DOM, no TipTap import (unit-tested in node).
//
// The editor document is:  keyPoints (exactly 3 lines)  +  body blocks  +  sources (1..n lines)
//   <aside data-node="key-points"><p>…</p><p>…</p><p>…</p></aside>
//   …body…
//   <section data-node="sources"><p><a href="https://…">label</a></p>…</section>
// Key points and public sources are custom TipTap nodes (see nodes.js) so they live inside the text the
// journalist writes, but are saved as STRUCTURED fields (translation.keyPoints, article.sources).
// Confidential sources are never in the document: they are kept in the side panel only and never published.

const escText = (s = '') => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const escAttr = (s = '') => escText(s).replace(/"/g, '&quot;');
export const SAFE_URL = /^(https?:\/\/|mailto:)/i;

/** HTML that the editor loads (body is sanitised by the caller before it gets here). */
export function buildEditorHtml({ keyPoints = [], bodyHtml = '', sources = [] } = {}, { withSources = true } = {}) {
  const kp = [0, 1, 2].map((i) => `<p>${escText(keyPoints[i] || '')}</p>`).join('');
  const src = (sources.length ? sources : [{ label: '' }]).map((s) => {
    const label = escText(s.label || '');
    return `<p>${s.url && SAFE_URL.test(s.url) ? `<a href="${escAttr(s.url)}">${label || escText(s.url)}</a>` : label}</p>`;
  }).join('');
  return `<aside data-node="key-points">${kp}</aside>${bodyHtml || '<p></p>'}${withSources ? `<section data-node="sources">${src}</section>` : ''}`;
}

const textOf = (node) => (node.text || '') + (node.content || []).map(textOf).join('');
const firstLink = (node) => {
  for (const c of node.content || []) {
    const m = (c.marks || []).find((x) => x.type === 'link');
    if (m && m.attrs?.href) return m.attrs.href;
  }
  return '';
};

/** From editor.getJSON(): structured key points, public sources and the body nodes. */
export function extractFromJSON(doc) {
  const blocks = doc?.content || [];
  const kpNode = blocks.find((n) => n.type === 'keyPoints');
  const srcNode = blocks.find((n) => n.type === 'sources');
  const keyPoints = [0, 1, 2].map((i) => textOf(kpNode?.content?.[i] || {}).trim());
  const sources = (srcNode?.content || [])
    .map((n) => ({ label: textOf(n).trim(), url: firstLink(n) }))
    .filter((s) => s.label || s.url)
    .map((s) => ({ label: s.label || s.url, ...(s.url && SAFE_URL.test(s.url) ? { url: s.url } : {}) }));
  const body = blocks.filter((n) => n.type !== 'keyPoints' && n.type !== 'sources');
  return { keyPoints, sources, body, bodyText: body.map(textOf).join('\n').trim() };
}

/** Plain text length of an HTML string (for counters and diff summaries; not a sanitiser). */
export const htmlTextLength = (html = '') => String(html).replace(/<[^>]*>/g, '').replace(/&[a-z#0-9]+;/gi, ' ').trim().length;
