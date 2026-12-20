// Runs INSIDE the preview iframe (preview.html#<articleId>/<lang>). Reads the saved story through the same API
// layer as the panel, renders it with the public templates, and swaps this document's <head>/<body> for the result.
// Links inside do nothing (it is a picture of the page, not a second site); the public script still runs.
import { api } from '../api/index.js';
import { makeCtx, SECTIONS } from './tpl/helpers.js';
import { pathName } from '../domain/taxonomy.js';
import { articleView } from './tpl/pages.js';
import { toPreview } from './preview-model.js';
import { sanitizeHtml } from '../editor/sanitize.js';

const SITE = new URL('preview/site/fa/', location.href); // the public pages live in /<lang>/ and use ../assets/
const abs = (u) => new URL(u, location.href).href;

function message(text) {
  document.body.replaceChildren(Object.assign(document.createElement('p'), { textContent: text }));
  parent.postMessage({ type: 'pn-preview', state: 'empty' }, location.origin);
}

/** Sanitised body; library images get absolute URLs (the <base> points at the public site). */
function prepareBody(raw) {
  const tpl = document.createElement('template');
  tpl.innerHTML = sanitizeHtml(raw);
  for (const img of tpl.content.querySelectorAll('img[data-media-id]')) img.setAttribute('src', abs(img.getAttribute('src')));
  for (const fig of tpl.content.querySelectorAll('figure')) fig.classList.add('figure');
  return tpl.innerHTML;
}

async function draw() {
  const [id, lang] = location.hash.replace(/^#/, '').split('/');
  if (!id || !['fa', 'en', 'de'].includes(lang)) return message('—');
  const [article, people, media, sections, places] = await Promise.all([api.getArticle(id), api.listPeople(), api.listMedia({ pageSize: 100 }), api.listSections(), api.listPlaces()]);
  const archived = await api.listMedia({ status: 'archived', pageSize: 100 });
  const mediaById = Object.fromEntries([...media.items, ...archived.items].map((m) => [m.id, m]));
  const p = toPreview(article, lang, { people, mediaById, resolveUrl: abs });
  if (!p.ok) return message('—');
  // Categories are editable in the panel (subcategories, new ones): the public sample data knows only the first six,
  // so the tag shows the panel's name for the story's category ("Politics › Iran"). Public output is unchanged.
  const ctx = makeCtx(lang, `article-${id}.html`);
  const publicSecName = ctx.secName;
  ctx.secName = (sid) => (sections.some((x) => x.id === sid && x.parentId) || !SECTIONS.some((x) => x.id === sid) ? pathName(sections, sid, lang) : publicSecName(sid));
  // Locations are managed in the panel too (v0.9.0): new ones are not in the public sample data, so names come from the panel.
  ctx.place = (pid) => places.find((x) => x.id === pid);
  ctx.placeName = (pid) => places.find((x) => x.id === pid)?.name?.[lang] || pid;
  const html = articleView(ctx, p.story, { ...p.view, bodyHtml: prepareBody(p.view.bodyHtml) });
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script[src]').forEach((s) => s.remove()); // re-added below so it runs on the new DOM
  const base = document.createElement('base');
  base.href = new URL(`../${lang}/`, SITE).href;
  document.documentElement.lang = doc.documentElement.lang;
  document.documentElement.dir = doc.documentElement.dir;
  document.head.replaceChildren(base, ...[...doc.head.childNodes].map((n) => document.importNode(n, true)));
  document.body.replaceWith(document.importNode(doc.body, true));
  // The public site's own progressive-enhancement script (menu drawer etc.), so phones look as readers see them.
  const js = document.createElement('script');
  js.src = new URL('../assets/js/main.js', base.href).href;
  document.body.append(js);
  parent.postMessage({ type: 'pn-preview', state: 'ready', title: doc.title }, location.origin);
}

// A preview is not navigable: block links, buttons and forms (they would open public pages that don't exist here).
document.addEventListener('click', (e) => { if (e.target.closest('a, button')) e.preventDefault(); }, true);
document.addEventListener('submit', (e) => e.preventDefault(), true);
window.addEventListener('hashchange', () => draw().catch(fail));
function fail(e) { console.error(e); message('Preview failed.'); parent.postMessage({ type: 'pn-preview', state: 'error' }, location.origin); }
draw().catch(fail);
