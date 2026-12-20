// v0.8.0 browser tests: categories with nested subcategories and dynamic content types, end to end in the panel.
// Run: npm run build && npm run test:browser (needs Playwright + Chromium, see README).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, start, signIn } from './harness.mjs';

const skip = loadPlaywright() ? false : 'Playwright not installed (see README: browser tests)';
const LENA = 'lena@paranews.example', MARIA = 'maria@paranews.example';
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });

const go = async (page, route, sel = '#main h1') => { await page.goto(env.base + '#/dashboard'); await page.waitForSelector('#main h1'); await page.goto(env.base + route); await page.waitForSelector(sel); };
const db = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')));

test('categories: chief adds a subcategory (slug from the English name), errors are announced, order changes by keyboard', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, MARIA, null);
  await go(page, '#/sections', '[data-section="politics-iran"]');
  assert.ok(await page.locator('[data-section="politics-iran"].tax-row--l2').count(), 'seeded subcategory shown as level 2');
  await page.click('[data-section="economy"] [data-action="cat-sub"]');
  await page.waitForSelector('#tax-dialog[open]');
  assert.equal(await page.inputValue('#tax-parent'), 'economy');
  await page.click('#tax-dialog button[value="ok"]');
  await page.waitForSelector('#tax-errors:not([hidden])');
  assert.ok(await page.evaluate(() => document.activeElement?.id === 'tax-errors'), 'error summary gets focus');
  assert.equal(await page.getAttribute('#tax-n-fa', 'aria-invalid'), 'true');
  await page.fill('#tax-n-fa', 'انرژی');
  await page.fill('#tax-n-en', 'Energy & Oil');
  await page.fill('#tax-n-de', 'Energie');
  assert.equal(await page.inputValue('#tax-slug'), 'energy-oil');
  await page.click('#tax-dialog button[value="ok"]');
  await page.waitForSelector('[data-section="energy-oil"].tax-row--l2');
  const s = (await db(page)).sections.find((x) => x.id === 'energy-oil');
  assert.deepEqual([s.parentId, s.name.de], ['economy', 'Energie']);
  // reorder siblings with the keyboard: focus stays on the button
  await page.focus('[data-section="politics-germany"] [data-action="cat-move"][data-dir="up"]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => { const d = JSON.parse(localStorage.getItem('pn.admin.db.v1')); return d.sections.find((x) => x.id === 'politics-germany').order === 1; });
  await page.waitForFunction(() => { const r = [...document.querySelectorAll('[data-section]')].map((e) => e.dataset.section); return r.indexOf('politics-germany') < r.indexOf('politics-iran'); });
  // now first: its "up" button is disabled, so focus moved to its "down" button
  await page.waitForFunction(() => document.activeElement?.matches('[data-section="politics-germany"] [data-action="cat-move"][data-dir="down"]'));
  assert.deepEqual(page.errors, []);
});

test('content types: chief adds "Interview"; reporter-facing pickers, editor selector and list filter use it', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, MARIA, null);
  await go(page, '#/sections/types', '[data-type="news"]');
  assert.deepEqual(await page.$$eval('[data-type]', (els) => els.map((e) => e.dataset.type)), ['news', 'article', 'report']);
  await page.click('[data-action="ct-new"]');
  await page.fill('#tax-n-fa', 'گفت‌وگو');
  await page.fill('#tax-n-en', 'Interview');
  await page.fill('#tax-n-de', 'Interview');
  await page.click('#tax-dialog button[value="ok"]');
  await page.waitForSelector('[data-type="interview"]');
  // new story: type + subcategory
  await go(page, '#/articles/new', '#na-type');
  assert.ok((await page.$$eval('#na-type option', (o) => o.map((x) => x.value))).includes('interview'));
  assert.ok((await page.textContent('#na-section')).includes('›'), 'subcategories show their path');
  await page.selectOption('#na-type', 'interview');
  await page.selectOption('#na-section', 'politics-iran');
  await page.click('[data-form="new-article"] button[type="submit"]');
  await page.waitForSelector('.ed-body'); // editor ready (its baseline is taken then)
  assert.equal(await page.inputValue('#ed-type'), 'interview');
  const id = page.url().split('#/articles/')[1];
  // change the type in the editor; it saves with the story
  await page.selectOption('#ed-type', 'report');
  await page.click('[data-action="ed-save"]');
  await page.waitForFunction((aid) => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === aid).typeId === 'report', id);
  // list: type filter + column; filter by the parent category finds the subcategory story
  await go(page, '#/articles?type=report&section=politics', '.results-count');
  assert.ok(await page.locator(`a[href="#/articles/${id}"]`).count() >= 1);
  assert.equal(await page.inputValue('#f-type'), 'report');
  assert.deepEqual(page.errors, []);
});

test('editors see categories and types but cannot change them', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await go(page, '#/sections', '[data-section]');
  assert.equal(await page.locator('[data-action="cat-new"], [data-action="cat-edit"], [data-action="sec-toggle"]').count(), 0);
  await go(page, '#/sections/types', '[data-type]');
  assert.equal(await page.locator('[data-action="ct-new"], [data-action="ct-edit"], [data-action="ct-toggle"]').count(), 0);
  await go(page, '#/sections/places', '[data-place]');
  assert.equal(await page.locator('[data-action="pl-new"], [data-action="pl-edit"], [data-action="pl-toggle"]').count(), 0);
});

test('locations (v0.9.0): chief adds one with Persian digits, map hint, pickers + list filter use it, switched off it leaves the pickers', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, MARIA, null);
  await go(page, '#/sections/places', '[data-place="kermanshah"]');
  await page.click('[data-action="pl-new"]');
  await page.waitForSelector('#tax-dialog[open]');
  await page.fill('#tax-lat', '91');
  await page.click('#tax-dialog button[value="ok"]');
  await page.waitForSelector('#tax-errors:not([hidden])');
  assert.equal(await page.getAttribute('#tax-lat', 'aria-invalid'), 'true');
  await page.fill('#tax-n-fa', 'سنندج');
  await page.fill('#tax-n-en', 'Sanandaj');
  await page.fill('#tax-n-de', 'Sanandadsch');
  await page.fill('#tax-r-en', 'Iran');
  assert.equal(await page.inputValue('#tax-slug'), 'sanandaj');
  await page.fill('#tax-lat', '۳۵٫۳۱۴۴');
  await page.fill('#tax-lon', '46.9923');
  assert.match(await page.textContent('#tax-maphint'), /inside|درون/);
  await page.fill('#tax-lon', '-74');
  assert.match(await page.textContent('#tax-maphint'), /outside|بیرون/);
  await page.fill('#tax-lon', '46.9923');
  await page.click('#tax-dialog button[value="ok"]');
  await page.waitForSelector('[data-place="sanandaj"]');
  const p = (await db(page)).places.find((x) => x.id === 'sanandaj');
  assert.deepEqual([p.lat, p.lon, p.region.en, p.active], [35.3144, 46.9923, 'Iran', true]);
  // new story picks it; the list filters by it
  await go(page, '#/articles/new', '#na-place');
  await page.selectOption('#na-section', 'local');
  await page.selectOption('#na-place', 'sanandaj');
  await page.click('[data-form="new-article"] button[type="submit"]');
  await page.waitForSelector('.ed-body');
  assert.equal(await page.inputValue('#ed-place'), 'sanandaj');
  const id = page.url().split('#/articles/')[1];
  await go(page, '#/articles?place=sanandaj', '.results-count');
  assert.equal(await page.inputValue('#f-place'), 'sanandaj');
  assert.equal(await page.locator(`a[href="#/articles/${id}"]`).count() >= 1, true);
  // switch it off: gone from the new-story picker, still on the story that has it
  await go(page, '#/sections/places', '[data-place="sanandaj"]');
  await page.click('[data-action="pl-toggle"][data-id="sanandaj"]');
  await page.click('#sec-dialog button[value="ok"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).places.find((x) => x.id === 'sanandaj').active === false);
  await page.waitForSelector('[data-place="sanandaj"] .badge--unpublished'); // screen (and the pickers' lookups) refreshed
  await go(page, '#/articles/new', '#na-place');
  assert.equal(await page.locator('#na-place option[value="sanandaj"]').count(), 0);
  await go(page, `#/articles/${id}`, '.ed-body');
  assert.equal(await page.inputValue('#ed-place'), 'sanandaj');
  assert.deepEqual(page.errors, []);
});
