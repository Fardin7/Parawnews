// The live build against a small stand-in for the Public API. The real one: admin/test/browser/real-api.test.mjs.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildLive } from '../build-live.mjs';
import { liveContent, mapPosition, prepareBody } from '../lib/live-content.mjs';
import { publicApi } from '../lib/public-api.mjs';
import { mapPosition as panelMapPosition } from '../../admin/src/js/domain/places.js';

let server, api, folder, out, site;

const story = (slug, languages, more = {}) => ({
  slug, headline: `Headline ${slug}`, standfirst: 'Standfirst', section: { id: 'local', name: 'Local' }, place: { id: 'berlin', name: 'Berlin' }, leadImage: null,
  publishedAt: '2026-12-01T10:00:00Z', availableLanguages: languages, keyPoints: ['One', 'Two', 'Three'], bodyHtml: '<p>Body text</p>', byline: null, corrections: [], sources: [], ...more,
});
const readable = (lang) => site.stories.filter((s) => s.availableLanguages.includes(lang));

function answer(url) {
  const { pathname, searchParams } = new URL(url, 'http://x');
  const lang = searchParams.get('lang'), path = pathname.replace('/public', '');
  const override = site.answer?.(path, lang);
  if (override) return override;
  if (path === '/sections') return [200, site.sections];
  if (path === '/places') return [200, site.places];
  if (path === '/breaking') return site.breaking ? [200, site.breaking] : [204];
  if (path === '/articles') {
    const page = Number(searchParams.get('page')), size = Number(searchParams.get('pageSize'));
    return [200, { items: readable(lang).slice((page - 1) * size, page * size), total: readable(lang).length, page, pageSize: size }];
  }
  const found = readable(lang).find((s) => `/articles/${s.slug}` === path);
  return found ? [200, found] : [404, {}];
}

before(async () => {
  server = createServer((req, res) => { const [status, body] = answer(req.url); res.writeHead(status, { 'content-type': 'application/json' }).end(body && JSON.stringify(body)); });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  api = `http://127.0.0.1:${server.address().port}`;
  folder = mkdtempSync(join(tmpdir(), 'parawnews-test-'));
});
after(() => { server.close(); rmSync(folder, { recursive: true, force: true }); });
beforeEach(() => {
  out = join(mkdtempSync(join(folder, 'site-')), 'dist-live');
  site = {
    sections: [{ id: 'local', slug: 'local', name: 'Local', description: 'Near you', children: [] }, { id: 'tech', slug: 'tech', name: 'Tech', description: '', children: [] }],
    places: [{ id: 'berlin', slug: 'berlin', name: 'Berlin', region: '', lat: 52.52, lon: 13.4, storyCount: 1, latest: [] }, { id: 'toronto', slug: 'toronto', name: 'Toronto', region: 'Ontario', lat: 43.7, lon: -79.4, storyCount: 0, latest: [] }],
    breaking: null, stories: [],
  };
});
const read = (file) => readFileSync(join(out, file), 'utf8');
const build = () => buildLive({ api, out });

test('an address does not say "article" twice', async () => {
  site.stories = [story('article-5458f855e4', ['en'])];
  await build();
  assert.match(read('en/index.html'), /href="article-5458f855e4\.html"/);
  assert.ok(existsSync(join(out, 'en/article-5458f855e4.html')));
});

test('a story has a page only in the languages in which it can be read, and the language switch knows it', async () => {
  site.stories = [story('only-fa', ['fa']), story('all', ['en', 'de', 'fa'])];
  await build();
  assert.deepEqual(['en', 'de', 'fa'].map((l) => existsSync(join(out, l, 'article-only-fa.html'))), [false, false, true]);
  assert.ok(!read('en/index.html').includes('only-fa') && !read('en/search.html').includes('only-fa'));
  const page = read('fa/article-only-fa.html');
  assert.match(page, /href="\.\.\/en\/index\.html"/);
  assert.doesNotMatch(page, /\.\.\/en\/article-only-fa/);
  assert.doesNotMatch(page, /hreflang="(en|de|x-default)" href="https/);
  assert.match(read('fa/article-all.html'), /href="\.\.\/en\/article-all\.html"/);
});

test('nothing of the sample content or the prototype is on the live site', async () => {
  site.stories = [story('one', ['en', 'de', 'fa'])];
  await build();
  for (const l of ['en', 'de', 'fa']) {
    const { sampleBanner, prototypeBar } = JSON.parse(readFileSync(new URL(`../src/i18n/${l}.json`, import.meta.url), 'utf8'));
    const files = readdirSync(join(out, l));
    assert.deepEqual(files.filter((f) => /^article-/.test(f)), ['article-one.html']);
    assert.deepEqual(files.filter((f) => /breaking|styleguide|home-b/.test(f)), []);
    for (const f of files) for (const text of [sampleBanner, prototypeBar, 'caravanserai']) assert.ok(!read(`${l}/${f}`).includes(text), `${l}/${f}: ${text}`);
  }
  assert.doesNotMatch(read('index.html'), /prototype ·|home-b/);
});

test('a site without any story, and a story without place, picture and author, are complete pages', async () => {
  await build();
  assert.match(read('en/index.html'), /id="main"/);
  site.stories = [story('bare', ['en'], { place: null, keyPoints: [] })];
  await build();
  for (const f of ['index', 'search', 'categories', 'article-bare', 'place-toronto']) assert.doesNotMatch(read(`en/${f}.html`), /undefined|\[object|null</, f);
  assert.doesNotMatch(read('en/article-bare.html'), /<img/);
});

test('switched-off categories leave the menu but their stories keep the name; places outside the map are listed only', async () => {
  site.stories = [story('old', ['en'], { section: { id: 'gone', name: 'Old section' }, place: { id: 'closed', name: 'Old place' } })];
  await build();
  assert.match(read('en/article-old.html'), /Old section · Old place/);
  assert.doesNotMatch(read('en/article-old.html'), /href="categories\.html#gone">Old section<\/a><\/li>/);
  assert.ok(!existsSync(join(out, 'en/place-closed.html')));
  const map = read('en/map.html');
  assert.match(map, /place-toronto\.html/);
  assert.doesNotMatch(map, /map__marker"[^>]*data-place="toronto"/);
  assert.match(map, /map__marker"[^>]*data-place="berlin"/);
  assert.match(read('en/place-berlin.html'), /Local reporting from Berlin\./);
});

test('the ticker links to the story, and is left out when the story cannot be read', async () => {
  site.stories = [story('flash', ['en'])];
  site.breaking = { slug: 'flash', label: 'Bridge closed', publishedAt: '2026-12-01T10:00:00Z', confirmedAt: '2026-12-01T10:05:00Z' };
  await build();
  assert.match(read('en/index.html'), /href="article-flash\.html">Bridge closed<\/a>[^\n]*Confirmed by the chief editor/);
  assert.doesNotMatch(read('de/index.html'), /Bridge closed/);
});

test('the newest correction is shown with its note', async () => {
  site.stories = [story('fixed', ['en'], { corrections: [{ at: '2026-12-03T10:00:00Z', note: 'Second note' }, { at: '2026-12-02T10:00:00Z', note: 'First note' }] })];
  await build();
  assert.match(read('en/article-fixed.html'), /class="correction"[^\n]*3 December 2026[^\n]*Second note/);
});

test('text from the newsroom is escaped, and a picture on another host is never requested', async () => {
  site.stories = [story('x', ['en'], {
    headline: '<img src=x onerror=alert(1)>', leadImage: { url: 'https://tracker.example/a.png', alt: '', caption: '', credit: '' },
    bodyHtml: '<figure data-media-id="m"><img src="https://tracker.example/b.png" alt="b"></figure><figure data-width="50"><img data-media-id="n" src="assets/samples/c1.svg" alt="c"></figure>',
  })];
  await build();
  const page = read('en/article-x.html');
  assert.doesNotMatch(page, /<img src=x|tracker\.example/);
  assert.match(page, /<figure class="figure" data-width="50"><img data-media-id="n" src="\.\.\/assets\/img\/samples\/c1\.svg"/);
  assert.equal(prepareBody('<p>No picture</p>'), '<p>No picture</p>');
});

test('an address that is not a plain name can never become a file name', () => {
  for (const slug of ['../../x', 'a/b', 'A b', '']) {
    assert.throws(() => liveContent({ sections: [], places: [], breaking: null, stories: [story(slug, ['en'])] }, 'en', { chiefEditor: '' }), /Not a usable story/);
    assert.throws(() => liveContent({ sections: [], places: [{ id: slug }], breaking: null, stories: [] }, 'en', { chiefEditor: '' }), /Not a usable location/);
  }
});

test('when the API fails, the last good pages stay', async () => {
  site.stories = [story('first', ['en'])];
  await build();
  const before = read('en/index.html');
  site.stories = [story('second', ['en'])];
  site.answer = (path, lang) => (path === '/places' && lang === 'fa' ? [400, {}] : null); // the last language, after most of the work
  await assert.rejects(build(), /not usable.*places.*400/);
  assert.equal(read('en/index.html'), before);
  await assert.rejects(buildLive({ api: 'http://127.0.0.1:9/', out: join(folder, 'never') }), /not usable/);
  assert.ok(!existsSync(join(folder, 'never')));
  site.answer = null;
  await build();
  assert.match(read('en/index.html'), /second/);
  assert.ok(!existsSync(join(out, 'en/article-first.html')));
  assert.deepEqual(readdirSync(join(out, '..')), ['dist-live']);
});

test('a folder that this script did not make is never replaced', async () => {
  mkdirSync(out);
  writeFileSync(join(out, 'mine.txt'), 'keep');
  await assert.rejects(build(), /was not made by this script/);
  assert.equal(read('mine.txt'), 'keep');
});

test('reading: all pages, a story taken down meanwhile, waiting when asked to, and no endless trying', async () => {
  site.stories = Array.from({ length: 120 }, (_, i) => story(`s-${i}`, ['en']));
  const waits = [];
  const client = publicApi(api, { sleep: async (ms) => { waits.push(ms); } });
  site.answer = (path) => (path === '/articles/s-7' ? [410, {}] : null);
  assert.equal((await client.language('en')).stories.length, 119);

  let calls = 0;
  const limited = publicApi('http://x', { sleep: async (ms) => { waits.push(ms); }, fetch: async () => (++calls === 1 ? new Response('', { status: 429, headers: { 'retry-after': '7' } }) : Response.json({ items: [], total: 0 })) });
  await limited.language('en');
  assert.ok(waits.includes(7000));

  const broken = publicApi('http://x', { sleep: async () => {}, fetch: async (url) => (url.includes('/articles') ? Response.json({ items: [], total: 3 }) : Response.json([])) });
  await assert.rejects(broken.language('en'), /only 0 could be read/);
});

test('locations sit where the panel says they do', () => {
  for (const [lat, lon] of [[52.52, 13.4], [34.31, 47.07], [29.6, 52.5], [43.7, -79.4], [60, 5]]) assert.deepEqual(mapPosition(lat, lon), panelMapPosition(lat, lon));
});
