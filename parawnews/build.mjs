#!/usr/bin/env node
// ParawNews static build. Zero dependencies, Node >= 18.
//   node build.mjs        -> writes ./dist  (serve it with any static server)
// Each template is written ONCE and rendered for en / de / fa.
import { rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, STORIES, PLACES, makeCtx } from './src/templates/helpers.mjs';
import * as P from './src/templates/pages.mjs';

const DIST = new URL('./dist/', import.meta.url).pathname;
const SRC = new URL('./src/', import.meta.url).pathname;
rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, 'assets/css'), { recursive: true });

// assets: concatenate CSS in numeric order into one file (one request, no build tool needed)
const cssDir = join(SRC, 'assets/css');
const css = readdirSync(cssDir).filter((f) => f.endsWith('.css')).sort()
  .map((f) => `/* ---- ${f} ---- */\n` + readFileSync(join(cssDir, f), 'utf8')).join('\n');
writeFileSync(join(DIST, 'assets/css/main.css'), css);
for (const d of ['js', 'img', 'fonts']) cpSync(join(SRC, 'assets', d), join(DIST, 'assets', d), { recursive: true });

let count = 0;
const write = (lang, file, htmlStr) => { mkdirSync(join(DIST, lang), { recursive: true }); writeFileSync(join(DIST, lang, file), htmlStr); count++; };

for (const lang of LANGS) {
  const page = (file, fn) => write(lang, file, fn(makeCtx(lang, file)));
  page('index.html', (c) => P.homeA(c));
  page('home-b.html', (c) => P.homeB(c));
  page('breaking.html', (c) => P.homeA(c, { breaking: true }));
  page('breaking-article.html', (c) => P.breakingArticle(c));
  for (const s of STORIES) page(`article-${s.id}.html`, (c) => P.article(c, s));
  page('categories.html', (c) => P.categories(c));
  page('map.html', (c) => P.mapPage(c));
  for (const p of PLACES) page(`place-${p.id}.html`, (c) => P.placePage(c, p));
  page('about.html', (c) => P.about(c));
  page('contact.html', (c) => P.contact(c));
  page('search.html', (c) => P.search(c));
  page('login.html', (c) => P.login(c));
  page('privacy.html', (c) => P.privacy(c));
  page('styleguide.html', (c) => P.styleguide(c));
}
writeFileSync(join(DIST, 'index.html'), P.hub()); count++;
console.log(`ParawNews: built ${count} pages into dist/`);
