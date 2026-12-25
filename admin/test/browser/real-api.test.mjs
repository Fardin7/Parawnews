// The panel against the real Admin API (backend/) instead of the mock: every screen for every role, and one story from
// the first draft to an approved correction and off the site again, as readers see it on the site built from the Public API
// (parawnews/build-live.mjs). Starts both APIs itself, on one database file, with development sign-in and sample data.
// Needs Playwright (see README) and the .NET 10 SDK; skipped when one is missing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildLive } from '../../../parawnews/build-live.mjs';
import { loadPlaywright, start } from './harness.mjs';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const skip = !loadPlaywright() ? 'Playwright not installed (see README: browser tests)'
  : spawnSync('dotnet', ['--version']).status !== 0 ? '.NET SDK not installed (see backend/README.md)' : false;
const NEDA = 'neda@paranews.example', LENA = 'lena@paranews.example', MARIA = 'maria@paranews.example', ADMIN = 'admin@paranews.example';
let env, folder, data, apiOrigin, publicOrigin;
const hosts = [];

const freePort = () => new Promise((done) => { const s = createServer().listen(0, 'localhost', () => { const { port } = s.address(); s.close(() => done(port)); }); });

before(async () => {
  if (skip) return;
  apiOrigin = `http://localhost:${await freePort()}`;
  folder = join(mkdtempSync(join(tmpdir(), 'parawnews-panel-')), '/');
  execFileSync('node', [here('../../build.mjs'), `--api=${apiOrigin}/api/v1`, `--out=${folder}`]);
  env = await start({ dist: folder, host: 'localhost' });
  data = mkdtempSync(join(tmpdir(), 'parawnews-data-'));
  publicOrigin = `http://localhost:${await freePort()}`;
  await host('Admin', apiOrigin, { Cors__Origins__0: env.base.slice(0, -1), RateLimits__SignInsPerMinute: '100' }); // first: it creates the file
  await host('Public', publicOrigin, { Cache__Seconds: '0' });
});
async function host(name, origin, settings) {
  const project = here(`../../../backend/src/ParawNews.${name}.Api`);
  execFileSync('dotnet', ['build', project, '-v', 'q'], { stdio: 'inherit' });
  hosts.push(spawn('dotnet', [join(project, `bin/Debug/net10.0/ParawNews.${name}.Api.dll`)], {
    cwd: project, stdio: 'ignore',
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: origin, Database__File: join(data, 'news.db'), ConnectionStrings__ParawNews: '', ...settings },
  }));
  for (let i = 0; ; i++) {
    if (await fetch(`${origin}/health`).then((r) => r.ok, () => false)) return;
    if (i > 100) throw new Error(`The ${name} API did not start`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
after(async () => {
  await Promise.all(hosts.map((h) => new Promise((done) => { h.once('exit', done); h.kill(); })));
  await env?.close();
  for (const f of [folder, data]) if (f) rmSync(f, { recursive: true, force: true });
});

/** The Persian page of a story on a freshly built site, or null, and whether the front page and the search know the headline. */
async function onSite(slug, headline) {
  const out = join(data, 'site');
  await buildLive({ api: `${publicOrigin}/api/v1`, out });
  const file = join(out, `fa/${slug}.html`);
  const listed = ['index', 'search'].map((p) => readFileSync(join(out, `fa/${p}.html`), 'utf8').includes(headline));
  assert.equal(listed[0], listed[1]);
  return { page: existsSync(file) ? readFileSync(file, 'utf8') : null, listed: listed[0] };
}

/** A browser of its own, signed in through the form. */
async function person(email) {
  const page = await env.page();
  page.setDefaultTimeout(10000);
  await page.goto(env.base);
  await page.fill('#login-email', email);
  await page.fill('#login-password', 'any');
  await page.click('[data-form="login"] button[type="submit"]');
  await page.waitForSelector('#sidenav', { state: 'attached' });
  await page.waitForSelector('#main h1');
  return page;
}
async function open(page, route) {
  await page.goto(env.base + route);
  await page.waitForFunction((r) => location.hash === r && document.querySelector('#main h1') && !document.querySelector('#main [aria-busy="true"]'), route);
}
/** The first question "who am I?" is answered with 401 before the sign-in; the browser reports that by itself. */
const errorsOf = (page) => page.errors.filter((e) => !/status of 401/.test(e));
const wf = (page, action) => page.click(`[data-wf="${action}"]`);
const ok = (page, dialog) => page.click(`#${dialog} button[value=ok]`);
/** What the server has, asked with the session of this page. */
const stored = (page, path) => page.evaluate(async (url) => (await fetch(url, { credentials: 'include' })).json(), `${apiOrigin}/api/v1${path}`);
async function until(page, path, isTrue) {
  for (let i = 0; i < 60; i++) { const value = await stored(page, path); if (isTrue(value)) return value; await page.waitForTimeout(150); }
  throw new Error(`${path}: ${isTrue} did not become true. Page: ${(await page.textContent('body')).slice(0, 1500)}`);
}

test('every screen works for every role', { skip }, async () => {
  const screens = {
    [NEDA]: ['#/dashboard', '#/articles', '#/articles/new', '#/media'],
    [LENA]: ['#/dashboard', '#/articles?status=in_review', '#/media', '#/sections', '#/settings/audit'],
    [MARIA]: ['#/dashboard', '#/articles', '#/sections', '#/sections/types', '#/sections/places', '#/settings', '#/settings/audit'],
    [ADMIN]: ['#/dashboard', '#/articles', '#/users', '#/users/roles', '#/users/grants', '#/settings', '#/settings/audit'],
  };
  for (const [email, routes] of Object.entries(screens)) {
    const page = await person(email);
    for (const route of routes) {
      await open(page, route);
      assert.equal(await page.locator('#main .notice--error').count(), 0, `${email} ${route}`);
    }
    const { items } = await stored(page, '/articles?pageSize=100');
    for (const story of [items.find((a) => a.status === 'published'), items.find((a) => a.status !== 'published')].filter(Boolean)) {
      for (const view of ['', '/lang/en', '/preview']) await open(page, `#/articles/${story.id}${view}`);
      await page.frameLocator('iframe').locator('h1').waitFor();
    }
    if (email === ADMIN) await open(page, `#/users/${(await stored(page, '/users')).items[0].id}`);
    assert.deepEqual(errorsOf(page), [], email);
    assert.deepEqual(page.external.filter((u) => !u.startsWith(apiOrigin)), [], 'no other host');
    await page.context().close();
  }
});

test('a story from the first draft to an approved correction and off the site again, as readers see it', { skip }, async () => {
  const [neda, lena, maria] = [await person(NEDA), await person(LENA), await person(MARIA)];
  await open(neda, '#/articles/new');
  await neda.selectOption('#na-section', 'local');
  await neda.selectOption('#na-place', 'kermanshah');
  await neda.click('[data-form="new-article"] button[type="submit"]');
  await neda.waitForSelector('.ed-body');
  const id = neda.url().split('/').pop();
  const path = `/articles/${id}`;
  const SECRET = 'کارمند شهرداری';
  await neda.fill('#ed-headline', 'بازگشایی پل تاریخی کرمانشاه (نمونه)');
  for (let i = 1; i <= 3; i++) { await neda.click(`.ed-kp__item:nth-of-type(${i})`); await neda.keyboard.type(`نکتهٔ کلیدی ${i} دربارهٔ پل`); }
  await neda.click('.ed-body > p');
  await neda.keyboard.type('پل پس از دو سال مرمت با حضور مردم بازگشایی شد.');
  await neda.click('.ed-src__item');
  await neda.keyboard.type('اطلاعیهٔ رسمی میراث فرهنگی');
  await until(neda, path, (a) => a.translations[0].bodyHtml.includes('پل پس از دو سال')); // autosave
  await neda.click('[data-action="ed-pick-lead"]');
  await neda.click('#media-dialog .media-pick >> nth=0');
  await neda.click('[data-action="ed-add-conf"]');
  await neda.fill('#conf-l-0', SECRET);
  await neda.fill('#conf-n-0', 'نام محفوظ');
  await wf(neda, 'submit');
  await until(neda, path, (a) => a.status === 'in_review' && a.sources.some((s) => s.confidential && !s.label));

  await open(lena, `#/articles/${id}`);
  await lena.click('[data-action="ed-show-conf"]');
  assert.equal(await lena.inputValue('#conf-l-0'), SECRET);
  const log = await stored(maria, '/audit-log?action=source.view');
  assert.ok(log.items.length === 1 && !JSON.stringify(log).includes(SECRET));
  await wf(lena, 'approve');
  if (await lena.isVisible('#wf-dialog[open]')) await ok(lena, 'wf-dialog');
  const { slug } = await until(lena, path, (a) => a.status === 'approved');
  const OLD = 'بازگشایی پل تاریخی کرمانشاه (نمونه)', NEW = 'بازگشایی پل خسرو در کرمانشاه (نمونه)', NOTE = 'نام پل در عنوان اصلاح شد.';
  assert.deepEqual(await onSite(slug, OLD), { page: null, listed: false }, 'approved is not published');
  await wf(lena, 'publish');
  await ok(lena, 'wf-dialog');
  await until(lena, path, (a) => a.status === 'published');
  let site = await onSite(slug, OLD);
  assert.ok(!site.page.includes(SECRET));
  assert.ok(site.listed && site.page.includes('پل پس از دو سال') && site.page.includes('اطلاعیهٔ رسمی میراث فرهنگی'));

  // Lena corrects; readers keep the old headline until Maria approves.
  await open(lena, '#/articles');
  await open(lena, `#/articles/${id}`);
  await lena.fill('#ed-headline', 'بازگشایی پل خسرو در کرمانشاه (نمونه)');
  await lena.click('[data-action="ed-correct"]');
  await lena.fill('#corr-note-fa', 'نام پل در عنوان اصلاح شد.');
  await ok(lena, 'corr-dialog');
  const waiting = await until(lena, path, (a) => a.pendingCorrection?.status === 'open');
  assert.equal(waiting.headline.fa, OLD);
  site = await onSite(slug, NEW);
  assert.ok(!site.listed && site.page.includes(OLD) && !site.page.includes(NEW) && !site.page.includes(NOTE));

  await open(maria, `#/articles/${id}`);
  await maria.click('[data-action="corr-view"]');
  await maria.click('[data-action="corr-show-conf"]');
  await maria.waitForFunction((s) => document.querySelector('#corr-conf').textContent.split(s).length === 3, SECRET); // before and after
  await maria.click('#corr-view-dialog button[value=approve]');
  const corrected = await until(maria, path, (a) => a.corrections.length === 1);
  assert.equal(corrected.headline.fa, NEW);
  site = await onSite(slug, NEW);
  assert.ok(site.listed && site.page.includes(NOTE) && !site.page.includes(OLD));

  await open(maria, '#/articles');
  await open(maria, `#/articles/${id}`);
  await wf(maria, 'unpublish');
  await maria.fill('#wf-text', 'منبع تأیید نشده است.');
  await ok(maria, 'wf-dialog');
  await until(maria, path, (a) => a.status === 'unpublished');
  assert.equal((await fetch(`${publicOrigin}/api/v1/public/articles/${slug}?lang=fa`)).status, 410);
  assert.deepEqual(await onSite(slug, NEW), { page: null, listed: false });

  for (const page of [neda, lena, maria]) { assert.deepEqual(errorsOf(page), []); await page.context().close(); }
});

test('signing out ends the session on the server, and a refusal from the provider is explained', { skip }, async () => {
  const page = await person(LENA);
  await page.click('[data-action="logout"]');
  await page.waitForSelector('[data-form="login"]');
  assert.equal((await stored(page, '/auth/me')).code, 'unauthorized');
  await page.fill('#login-email', 'stranger@paranews.example');
  await page.fill('#login-password', 'any');
  await page.click('[data-form="login"] button[type="submit"]');
  await page.waitForSelector('.error-summary:not([hidden])');
  await page.goto(`${env.base}?signin=two_factor_required`);
  await page.waitForSelector('.notice--error');
  assert.equal(new URL(page.url()).search, '');
  await page.context().close();
});

test('the server hears that somebody works without saving, and nothing while nobody does', { skip }, async () => {
  const page = await person(LENA);
  await page.clock.install();
  await page.reload(); // so that the panel starts with the test clock
  await page.waitForSelector('#sidenav', { state: 'attached' });
  let reports = 0;
  page.on('request', (r) => { if (r.url().endsWith('/auth/me')) reports++; });
  await page.clock.fastForward('10:00');
  assert.equal(reports, 0, 'nobody is there');
  await page.keyboard.press('Tab');
  await page.clock.fastForward('01:00');
  await page.waitForTimeout(300);
  assert.equal(reports, 1, 'somebody is there');
  await page.clock.fastForward('10:00');
  await page.waitForTimeout(300);
  assert.equal(reports, 1, 'one report for one sign of activity');
  await page.context().close();
});
