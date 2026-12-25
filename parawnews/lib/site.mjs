// What the sample build (build.mjs) and the live build (build-live.mjs) share: assets and the list of pages.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SRC = join(ROOT, 'src');
// Design tokens + fonts are shared with the admin panel and live in ../shared (single source of truth).
const SHARED = join(ROOT, '../shared');

/** CSS files are joined in numeric order into one file (one request, no build tool): shared 01-tokens.css, then 02-06. */
export function writeAssets(dist) {
  mkdirSync(join(dist, 'assets/css'), { recursive: true });
  const cssFiles = [join(SHARED, 'css'), join(SRC, 'assets/css')]
    .flatMap((dir) => readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => ({ f, dir })))
    .sort((a, b) => a.f.localeCompare(b.f));
  const css = cssFiles.map(({ f, dir }) => `/* ---- ${f} ---- */\n` + readFileSync(join(dir, f), 'utf8')).join('\n');
  writeFileSync(join(dist, 'assets/css/main.css'), css);
  for (const d of ['js', 'img']) cpSync(join(SRC, 'assets', d), join(dist, 'assets', d), { recursive: true });
  cpSync(join(SHARED, 'fonts'), join(dist, 'assets/fonts'), { recursive: true });
}

/**
 * Writes every page of one language and returns how many. H and P are the modules helpers.mjs and pages.mjs, because
 * the live build loads them once per language, each time with that language's content.
 * langsOf(story): the languages in which the story can be read (the language switch leads nowhere else).
 */
export function writeLanguage({ H, P, dist, lang, langsOf = () => H.LANGS }) {
  mkdirSync(join(dist, lang), { recursive: true });
  let count = 0;
  const page = (file, render, langs) => { writeFileSync(join(dist, lang, file), render(H.makeCtx(lang, file, langs))); count++; };
  page('index.html', (c) => P.homeA(c));
  if (!H.LIVE) {
    page('home-b.html', (c) => P.homeB(c));
    page('breaking.html', (c) => P.homeA(c, { breaking: true }));
    page('breaking-article.html', (c) => P.breakingArticle(c));
    page('styleguide.html', (c) => P.styleguide(c));
  }
  for (const s of H.STORIES) page(H.storyUrl(s), (c) => P.article(c, s), langsOf(s));
  page('categories.html', (c) => P.categories(c));
  page('map.html', (c) => P.mapPage(c));
  for (const p of H.PLACES) page(`place-${p.id}.html`, (c) => P.placePage(c, p));
  page('about.html', (c) => P.about(c));
  page('contact.html', (c) => P.contact(c));
  page('search.html', (c) => P.search(c));
  page('login.html', (c) => P.login(c));
  page('privacy.html', (c) => P.privacy(c));
  return count;
}
