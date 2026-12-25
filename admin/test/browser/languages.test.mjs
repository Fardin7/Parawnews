// Browser tests for phase 4: language tabs, side-by-side review, per-language approval by native reviewers,
// disabled Translate button, publishing languages later, corrections on a live language, autosave.
// Run: npm run build && npm run test:browser (needs Playwright + Chromium, see README).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, start, signIn, dbArticle } from './harness.mjs';

const skip = loadPlaywright() ? false : 'Playwright not installed (see README: browser tests)';
const LENA = 'lena@paranews.example'; // editor, reviews de + en
const MARIA = 'maria@paranews.example'; // chief, reviews fa + en
const JONAS = 'jonas@paranews.example'; // editor, reviews de + en
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });

const openLang = async (page, id, lang) => {
  await page.goto(env.base + '#/dashboard'); await page.waitForSelector('#main h1');
  await page.goto(env.base + `#/articles/${id}/lang/${lang}`);
  await page.waitForSelector('#tr-surface .ed-body');
};
const switchUser = async (page, email) => { await page.click('[data-action="logout"]'); await signIn(env, page, email, null); };
const trOf = async (page, id, lang) => (await dbArticle(page, id)).translations.find((t) => t.language === lang);
const waitTr = (page, id, lang, status) => page.waitForFunction(([i, l, s]) => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === i).translations.find((t) => t.language === l).status === s, [id, lang, status]);
const trButtons = (page) => page.$$eval('.ed__bar-end [data-action="tr-action"]', (b) => b.map((x) => x.dataset.tr));

test('language tabs link the three versions; the side-by-side view shows the Persian original and a disabled Translate button', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, '#/articles/d7');
  await page.waitForSelector('.ed-body');
  const tabs = await page.$$eval('.lang-tabs a', (a) => a.map((x) => [x.getAttribute('href'), x.getAttribute('aria-current')]));
  assert.deepEqual(tabs, [['#/articles/d7', 'page'], ['#/articles/d7/lang/en', null], ['#/articles/d7/lang/de', null]]);
  await page.click('.lang-tabs a[href$="/lang/de"]');
  await page.waitForSelector('#tr-surface .ed-body');
  
  assert.equal(await page.getAttribute('#tr-surface .ed-body', 'dir'), 'ltr');
  assert.equal(await page.getAttribute('#tr-surface .ed-body', 'lang'), 'de');
  assert.equal(await page.getAttribute('.tr-source__headline', 'dir'), 'rtl');
  assert.ok((await page.textContent('.tr-source')).includes('شورای شهر مونیخ'));
  const nc = page.locator('.tr-tools [aria-disabled="true"]');
  assert.equal(await nc.count(), 1, 'Translate button present but disabled');
  assert.ok((await page.textContent('.tr-tools')).includes('هنوز وصل نشده'));
  assert.equal(await page.locator('#tr-surface [data-node="sources"]').count(), 0, 'no sources box in the translation text');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('English written by hand: request review needs all fields; the editor who wrote it cannot approve; a native reviewer approves with confirmation', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openLang(page, 'd2', 'en');
  await page.check('#tr-origin');
  await page.click('[data-tr="request_review"]');
  await page.waitForSelector('#ed-errors:not([hidden])');
  assert.equal((await trOf(page, 'd2', 'en')).status, 'draft', 'missing key points: refused');
  const kp = page.locator('#tr-surface [data-node="key-points"] p');
  await kp.nth(1).click(); await page.keyboard.type('The bakers’ union blamed higher flour costs.');
  await kp.nth(2).click(); await page.keyboard.type('Shoppers say bread takes a bigger share of the budget.');
  await page.click('[data-tr="request_review"]');
  await waitTr(page, 'd2', 'en', 'awaiting_review');
  const tr = await trOf(page, 'd2', 'en');
  assert.equal(tr.origin, 'pasted_from_tool'); assert.equal(tr.updatedBy, 'a2');
  await page.waitForSelector('.notice');
  assert.deepEqual(await trButtons(page), ['send_back'], 'Lena edited it last: no approve');
  await switchUser(page, MARIA);
  await openLang(page, 'd2', 'en');
  assert.deepEqual(await trButtons(page), ['send_back', 'approve']);
  await page.click('[data-tr="approve"]');
  await page.click('#tr-dialog button[value=ok]');
  await page.waitForSelector('#tr-err:not([hidden])');
  assert.equal((await trOf(page, 'd2', 'en')).status, 'awaiting_review', 'confirmation required');
  await page.check('#tr-confirm');
  await page.click('#tr-dialog button[value=ok]');
  await waitTr(page, 'd2', 'en', 'approved');
  assert.equal((await trOf(page, 'd2', 'en')).reviewerId, 'u-maria');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('only native reviewers act on German; a send back needs a comment that the writer then sees', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, MARIA, null);
  await openLang(page, 'd7', 'de');
  assert.deepEqual(await trButtons(page), [], 'Maria does not review German');
  assert.ok((await page.textContent('.ed__main, .ed')).match(/لنا|یوناس|Lena|Jonas/), 'names the German reviewers');
  await switchUser(page, LENA);
  await openLang(page, 'd7', 'de');
  await page.click('[data-tr="send_back"]');
  await page.click('#tr-dialog button[value=ok]');
  await page.waitForSelector('#tr-err:not([hidden])');
  await page.fill('#tr-text', 'Bitte die Zahl der Wohnungen prüfen.');
  await page.click('#tr-dialog button[value=ok]');
  await waitTr(page, 'd7', 'de', 'draft');
  await page.waitForSelector('[data-tr="request_review"]');
  assert.ok((await page.textContent('.ed')).includes('Bitte die Zahl der Wohnungen prüfen.'));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('publish Persian + English, approve German later, then "Publish languages" adds it; a live language changes only by correction', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, '#/articles/d7');
  await page.waitForSelector('[data-wf="publish"]');
  await page.click('[data-wf="publish"]');
  assert.equal(await page.isDisabled('#wf-dialog input[value=de]'), true);
  await page.click('#wf-dialog button[value=ok]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === 'd7').status === 'published');
  // Jonas wrote the German text (seed), so the four-eyes rule leaves its approval to Lena.
  await switchUser(page, JONAS);
  await openLang(page, 'd7', 'de');
  assert.ok(!(await trButtons(page)).includes('approve'), 'own text');
  await switchUser(page, LENA);
  await openLang(page, 'd7', 'de');
  await page.click('[data-tr="approve"]'); await page.check('#tr-confirm'); await page.click('#tr-dialog button[value=ok]');
  await waitTr(page, 'd7', 'de', 'approved');
  await page.goto(env.base + '#/articles/d7');
  await page.waitForSelector('[data-wf="publish_languages"]');
  await page.click('[data-wf="publish_languages"]');
  assert.equal(await page.isChecked('#wf-dialog input[value=de]'), true);
  await page.click('#wf-dialog button[value=ok]');
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === 'd7').publishedLanguages || []).includes('de'));
  await page.waitForSelector('.lang-tabs a[href$="/lang/de"] .live-mark');
  // German is live now: correction mode
  await openLang(page, 'd7', 'de');
  assert.equal(await page.locator('[data-action="tr-save"]').count(), 0);
  const before = (await dbArticle(page, 'd7')).revision;
  await page.fill('#tr-headline', 'Münchner Stadtrat beschließt Wohnungsplan (Beispiel)');
  await page.waitForTimeout(6000);
  assert.equal((await dbArticle(page, 'd7')).revision, before, 'no autosave on a live language');
  await page.click('[data-action="tr-correct"]');
  await page.fill('#trc-note-de', 'Überschrift präzisiert.');
  await page.click('#trc-dialog button[value=ok]');
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === 'd7').correctionProposals || []).length > 0);
  await switchUser(page, JONAS);
  await openLang(page, 'd7', 'de');
  await page.click('[data-action="corr-view"]');
  await page.click('#corr-view-dialog button[value=approve]');
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === 'd7').corrections || []).length > 0);
  assert.equal((await trOf(page, 'd7', 'de')).headline, 'Münchner Stadtrat beschließt Wohnungsplan (Beispiel)');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('translation autosave makes no version; the recovery copy is offered after a crash', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openLang(page, 'd2', 'en');
  const versions = () => page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).versions.filter((v) => v.articleId === 'd2').length);
  const v0 = await versions();
  await page.fill('#tr-headline', 'Bread prices in Tehran up 15 percent (sample)');
  await page.waitForFunction(() => document.querySelector('#ed-status')?.dataset.kind === 'ok', null, { timeout: 12000 });
  assert.equal((await trOf(page, 'd2', 'en')).headline, 'Bread prices in Tehran up 15 percent (sample)');
  assert.equal(await versions(), v0);
  await page.fill('#tr-headline', 'Recovered English headline');
  await page.waitForFunction(() => localStorage.getItem('pn.admin.recovery.a2.d2.en'));
  page.on('dialog', (d) => d.accept());
  await page.reload();
  await page.waitForSelector('[data-action="tr-restore"]');
  await page.click('[data-action="tr-restore"]');
  assert.equal(await page.inputValue('#tr-headline'), 'Recovered English headline');
  await page.context().close();
});
