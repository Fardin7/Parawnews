// The panel against the real Admin API (backend/) instead of the mock: every screen for every role, and one story from
// the first draft to an approved correction. Starts the API itself, with its development sign-in and sample data.
// Needs Playwright (see README) and the .NET 10 SDK; skipped when one is missing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, start } from './harness.mjs';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const skip = !loadPlaywright() ? 'Playwright not installed (see README: browser tests)'
  : spawnSync('dotnet', ['--version']).status !== 0 ? '.NET SDK not installed (see backend/README.md)' : false;
const NEDA = 'neda@paranews.example', LENA = 'lena@paranews.example', MARIA = 'maria@paranews.example', ADMIN = 'admin@paranews.example';
let env, api, folder, apiOrigin;

const freePort = () => new Promise((done) => { const s = createServer().listen(0, 'localhost', () => { const { port } = s.address(); s.close(() => done(port)); }); });

before(async () => {
  if (skip) return;
  apiOrigin = `http://localhost:${await freePort()}`;
  folder = join(mkdtempSync(join(tmpdir(), 'parawnews-panel-')), '/');
  execFileSync('node', [here('../../build.mjs'), `--api=${apiOrigin}/api/v1`, `--out=${folder}`]);
  env = await start({ dist: folder, host: 'localhost' });
  const project = here('../../../backend/src/ParawNews.Admin.Api');
  execFileSync('dotnet', ['build', project, '-v', 'q'], { stdio: 'inherit' });
  api = spawn('dotnet', [join(project, 'bin/Debug/net10.0/ParawNews.Admin.Api.dll')], {
    cwd: project, stdio: 'ignore',
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: apiOrigin, Cors__Origins__0: env.base.slice(0, -1), RateLimits__SignInsPerMinute: '100' },
  });
  for (let i = 0; ; i++) {
    if (await fetch(`${apiOrigin}/health`).then((r) => r.ok, () => false)) break;
    if (i > 100) throw new Error('The API did not start');
    await new Promise((r) => setTimeout(r, 200));
  }
});
after(async () => {
  api?.kill();
  await env?.close();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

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

test('a story from the first draft to an approved correction', { skip }, async () => {
  const [neda, lena, maria] = [await person(NEDA), await person(LENA), await person(MARIA)];
  await open(neda, '#/articles/new');
  await neda.selectOption('#na-section', 'local');
  await neda.selectOption('#na-place', 'kermanshah');
  await neda.click('[data-form="new-article"] button[type="submit"]');
  await neda.waitForSelector('.ed-body');
  const id = neda.url().split('/').pop();
  const path = `/articles/${id}`;
  await neda.fill('#ed-headline', 'بازگشایی پل تاریخی کرمانشاه (نمونه)');
  for (let i = 1; i <= 3; i++) { await neda.click(`.ed-kp__item:nth-of-type(${i})`); await neda.keyboard.type(`نکتهٔ کلیدی ${i} دربارهٔ پل`); }
  await neda.click('.ed-body > p');
  await neda.keyboard.type('پل پس از دو سال مرمت با حضور مردم بازگشایی شد.');
  await neda.click('.ed-src__item');
  await neda.keyboard.type('اطلاعیهٔ رسمی میراث فرهنگی');
  await until(neda, path, (a) => a.translations[0].bodyHtml.includes('پل پس از دو سال')); // autosave
  await neda.click('[data-action="ed-pick-lead"]');
  await neda.click('#media-dialog .media-pick >> nth=0');
  await wf(neda, 'submit');
  await until(neda, path, (a) => a.status === 'in_review');

  await open(lena, `#/articles/${id}`);
  await wf(lena, 'approve');
  if (await lena.isVisible('#wf-dialog[open]')) await ok(lena, 'wf-dialog');
  await until(lena, path, (a) => a.status === 'approved');
  await wf(lena, 'publish');
  await ok(lena, 'wf-dialog');
  await until(lena, path, (a) => a.status === 'published');

  // Lena corrects; readers keep the old headline until Maria approves.
  await open(lena, '#/articles');
  await open(lena, `#/articles/${id}`);
  await lena.fill('#ed-headline', 'بازگشایی پل خسرو در کرمانشاه (نمونه)');
  await lena.click('[data-action="ed-correct"]');
  await lena.fill('#corr-note', 'نام پل در عنوان اصلاح شد.');
  await ok(lena, 'corr-dialog');
  const waiting = await until(lena, path, (a) => a.pendingCorrection?.status === 'open');
  assert.equal(waiting.headline.fa, 'بازگشایی پل تاریخی کرمانشاه (نمونه)');

  await open(maria, `#/articles/${id}`);
  await maria.click('[data-action="corr-view"]');
  await maria.click('#corr-view-dialog button[value=approve]');
  const corrected = await until(maria, path, (a) => a.corrections.length === 1);
  assert.equal(corrected.headline.fa, 'بازگشایی پل خسرو در کرمانشاه (نمونه)');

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
