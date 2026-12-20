// Paste cleanup for Word, Google Docs and web pages. Keeps paragraphs, headings, links, lists, quotes and
// basic emphasis (bold/italic); drops fonts, colours, sizes, classes, Word/Office markup, images and scripts.
// Text nodes are never rewritten, so Persian punctuation (« » ، ؛ ؟) and ZWNJ (U+200C) survive unchanged.
import { sanitizeHtml } from './sanitize.js';

const DROP = 'style,script,meta,link,title,xml,head,img,picture,svg,video,audio,iframe,object,embed,form,input,button,select,textarea,noscript,canvas,template';
const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'DIV', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'FIGURE', 'PRE']);

function rename(el, tag) {
  const n = el.ownerDocument.createElement(tag);
  for (const a of ['dir', 'href', 'style', 'class']) if (el.hasAttribute(a)) n.setAttribute(a, el.getAttribute(a));
  while (el.firstChild) n.append(el.firstChild);
  el.replaceWith(n);
  return n;
}
const unwrap = (el) => el.replaceWith(...el.childNodes);
const styleOf = (el) => (el.getAttribute('style') || '').toLowerCase().replace(/\s+/g, '');

/** Word list paragraphs ("MsoListParagraph…" / mso-list) -> real <ul>/<ol>. Nested levels are flattened. */
function convertWordLists(root) {
  const isListPara = (el) => el?.nodeName === 'P' && (/MsoListParagraph/i.test(el.className) || /mso-list:l\d/.test(styleOf(el)));
  const paras = [...root.querySelectorAll('p')].filter(isListPara);
  let list = null; let last = null;
  for (const p of paras) {
    const marker = [...p.querySelectorAll('span')].find((s) => /mso-list:ignore/.test(styleOf(s)));
    const markerText = (marker?.textContent || '').replace(/ /g, ' ').trim();
    const ordered = /^[(\[]?([0-9]+|[a-z]|[ivx]+|[۰-۹]+)[.)\]]/i.test(markerText);
    if (marker) marker.remove();
    const contiguous = last && p.previousElementSibling === last;
    if (!list || !contiguous || (list.nodeName === 'OL') !== ordered) {
      list = root.ownerDocument.createElement(ordered ? 'ol' : 'ul');
      p.before(list);
    }
    const li = root.ownerDocument.createElement('li');
    if (p.getAttribute('dir')) li.setAttribute('dir', p.getAttribute('dir'));
    while (p.firstChild) li.append(p.firstChild);
    list.append(li);
    last = p;
    p.remove();
    last = list; // next list paragraph must directly follow the list
  }
}

export function cleanPastedHtml(html) {
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  const body = doc.body;
  body.querySelectorAll(DROP).forEach((e) => e.remove());
  // Office namespaced tags (<o:p>, <v:shape>, <w:...>) and comments / conditional comments
  [...body.getElementsByTagName('*')].filter((e) => e.nodeName.includes(':')).forEach((e) => (e.nodeName.toLowerCase() === 'o:p' ? e.remove() : unwrap(e)));
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const comments = []; while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((c) => c.remove());

  convertWordLists(body);

  // Google Docs wraps everything in <b style="font-weight:normal" id="docs-internal-guid-…">
  body.querySelectorAll('b, strong').forEach((b) => { if (/font-weight:(normal|400)/.test(styleOf(b))) unwrap(b); });
  // Emphasis expressed as CSS (Docs, websites) -> semantic tags
  body.querySelectorAll('span').forEach((s) => {
    const st = styleOf(s);
    let el = s;
    if (/font-weight:(bold|[6-9]00)/.test(st)) { const n = doc.createElement('strong'); s.before(n); n.append(s); el = n; }
    if (/font-style:italic/.test(st)) { const n = doc.createElement('em'); el.before(n); n.append(el); }
  });
  // Headings: h1 -> h2 (the page already has the headline), h4-h6 -> h3
  body.querySelectorAll('h1').forEach((h) => rename(h, 'h2'));
  body.querySelectorAll('h4, h5, h6').forEach((h) => rename(h, 'h3'));
  // Tables -> one paragraph per cell (layout tables are common in Word and on websites)
  body.querySelectorAll('table').forEach((tbl) => {
    const cells = [...tbl.querySelectorAll('th, td')].map((c) => { const p = doc.createElement('p'); while (c.firstChild) p.append(c.firstChild); return p; });
    tbl.replaceWith(...cells);
  });
  // Containers: a div with only inline content becomes a paragraph; otherwise unwrap it
  body.querySelectorAll('div, section, article, header, footer, main, aside, nav, figure, center, pre').forEach((d) => {
    const hasBlock = [...d.children].some((c) => BLOCKS.has(c.nodeName));
    if (hasBlock) unwrap(d); else rename(d, 'p');
  });
  // Links: keep only http(s) / mailto; anything else keeps its text
  body.querySelectorAll('a').forEach((a) => { if (!/^(https?:\/\/|mailto:)/i.test(a.getAttribute('href') || '')) unwrap(a); });
  // Attributes: keep only dir (normalised) and href; everything else (style, class, lang, id, align…) goes
  body.querySelectorAll('*').forEach((el) => {
    const dir = (el.getAttribute('dir') || '').toLowerCase();
    const href = el.getAttribute('href');
    [...el.attributes].forEach((at) => el.removeAttribute(at.name));
    if (['rtl', 'ltr'].includes(dir) && BLOCKS.has(el.nodeName)) el.setAttribute('dir', dir);
    if (el.nodeName === 'A' && href) el.setAttribute('href', href);
  });
  body.querySelectorAll('span, font, u, s, strike, sup, sub, small, big, mark, abbr, cite, code, kbd, label').forEach(unwrap);
  // Empty paragraphs Word adds between paragraphs (only &nbsp;)
  body.querySelectorAll('p').forEach((p) => { if (!p.textContent.replace(/[ \s]/g, '') && !p.querySelector('br')) p.remove(); });
  // Sanitise, then drop paragraphs that became empty (e.g. they only held a pasted image or script)
  return sanitizeHtml(body.innerHTML).replace(/<p(?: dir="(?:rtl|ltr)")?>(?:\s|&nbsp;|<br>)*<\/p>/g, '');
}
