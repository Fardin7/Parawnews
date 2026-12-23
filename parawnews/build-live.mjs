#!/usr/bin/env node
// Builds the site with the real stories: reads the Public API (backend/), renders the same templates as build.mjs and
// writes ./dist-live. Zero dependencies, Node >= 18.
//   node build-live.mjs [--api=http://localhost:5090/api/v1] [--out=dist-live]
// If anything goes wrong the pages of the last good build stay as they are and the exit code is 1.
import { cpSync, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { liveContent } from './lib/live-content.mjs';
import { publicApi } from './lib/public-api.mjs';
import { ROOT, writeAssets, writeLanguage } from './lib/site.mjs';

const MARK = '.parawnews-live'; // only a folder that this script made is ever replaced
const LANGS = ['en', 'de', 'fa'];
const option = (name, standard) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) || standard;

export async function buildLive({ api, out }) {
  if (existsSync(out) && !existsSync(join(out, MARK))) throw new Error(`${out} was not made by this script and is not replaced`);
  const client = publicApi(api);
  const answers = {};
  for (const lang of LANGS) answers[lang] = await client.language(lang);

  const work = mkdtempSync(join(tmpdir(), 'parawnews-live-'));
  const fresh = `${out}.new`, old = `${out}.old`;
  try {
    rmSync(fresh, { recursive: true, force: true });
    writeAssets(fresh);
    const readable = Object.fromEntries(LANGS.map((lang) => [lang, new Set(answers[lang].stories.map((s) => s.slug))]));
    let pages = 1, hub;
    for (const lang of LANGS) {
      // The templates read their content when they are loaded, so each language gets a copy with only its own stories.
      const src = join(work, lang);
      for (const part of ['templates', 'i18n', 'content']) cpSync(join(ROOT, 'src', part), join(src, part), { recursive: true });
      const { chiefEditor } = JSON.parse(readFileSync(join(src, `i18n/${lang}.json`), 'utf8'));
      for (const [file, data] of Object.entries(liveContent(answers[lang], lang, { chiefEditor }))) writeFileSync(join(src, `content/${file}.json`), JSON.stringify(data));
      const [H, P] = await Promise.all(['helpers', 'pages'].map((m) => import(pathToFileURL(join(src, `templates/${m}.mjs`)))));
      pages += writeLanguage({ H, P, dist: fresh, lang, langsOf: (s) => LANGS.filter((l) => readable[l].has(s.id)) });
      hub = P.hub();
    }
    writeFileSync(join(fresh, 'index.html'), hub);
    writeFileSync(join(fresh, MARK), '');

    rmSync(old, { recursive: true, force: true });
    if (existsSync(out)) renameSync(out, old);
    try { renameSync(fresh, out); } catch (e) { if (existsSync(old)) renameSync(old, out); throw e; }
    rmSync(old, { recursive: true, force: true });
    return { pages, stories: Object.fromEntries(LANGS.map((l) => [l, readable[l].size])) };
  } finally {
    rmSync(work, { recursive: true, force: true });
    rmSync(fresh, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = resolve(option('out', join(ROOT, 'dist-live')));
  try {
    const { pages, stories } = await buildLive({ api: option('api', process.env.PARAWNEWS_API || 'http://localhost:5090/api/v1'), out });
    console.log(`ParawNews live: built ${pages} pages (stories: ${LANGS.map((l) => `${l} ${stories[l]}`).join(', ')}) into ${out}`);
  } catch (e) {
    console.error(`ParawNews live: nothing changed. ${e.message}`);
    process.exitCode = 1;
  }
}
