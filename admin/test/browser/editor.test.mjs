// Browser tests for the phase 2 editor: paste cleaning, Persian text, mixed direction, autosave + recovery,
// reporter flow. Run: npm run build && npm run test:browser (needs Playwright + Chromium, see README).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, start, signIn, openEditor, pasteHtml, caretInBody, dbArticle, fixture } from './harness.mjs';

const skip = loadPlaywright() ? false : 'Playwright not installed (see README: browser tests)';
const NEDA = 'neda@paranews.example';
const ZWNJ = '‌';
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });

const bodyHtml = (page) => page.$eval('.ed-body', (el) => el.innerHTML);
const save = async (page) => { await page.click('[data-action="ed-save"]'); await page.waitForFunction(() => document.querySelector('#ed-status')?.dataset.kind === 'ok'); };

test('Word paste: keeps paragraphs, lists, safe links, Persian text; drops styles, fonts, colours, local images, javascript: links', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd1');
  await caretInBody(page);
  await pasteHtml(page, await fixture('paste-word.html'));
  const h = await bodyHtml(page);
  assert.match(h, /<strong>شهرداری کرمانشاه<\/strong>/);
  assert.ok(h.includes(`«پیاده${ZWNJ}راه»`), 'ZWNJ and guillemets kept');
  assert.ok(h.includes('؛ آیا تمام می' + ZWNJ + 'شود؟'), 'Persian semicolon/question mark kept');
  assert.match(h, /<ol[^>]*>\s*<li[^>]*><p[^>]*>مرحلهٔ اول<\/p><\/li>\s*<li[^>]*><p[^>]*>مرحلهٔ دوم<\/p><\/li>\s*<\/ol>/, 'Word list -> ol');
  assert.match(h, /<a [^>]*href="https:\/\/example\.org\/report"[^>]*>UN-Habitat report<\/a>/);
  assert.match(h, /rel="noopener noreferrer nofollow"/);
  assert.doesNotMatch(h, /javascript:|style=|font-family|B Nazanin|color|Mso|mso-|<o:p|<img|file:\/\//i);
  assert.ok(h.includes('bad link'), 'unsafe link text kept, link removed');
  assert.match(h, /<p dir="ltr"[^>]*>Source:/, 'LTR paragraph keeps its direction');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('Google Docs / web paste: unwraps the docs <b> wrapper, maps h1 -> h2, bold/italic from CSS, lists, tables -> text; strips script and images', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd1');
  await caretInBody(page);
  let dialogs = 0; page.on('dialog', (d) => { dialogs++; d.dismiss(); });
  await page.keyboard.press('Enter'); // paste into an empty paragraph (pasting mid-paragraph merges the first block, as in any editor)
  await pasteHtml(page, await fixture('paste-gdocs.html'));
  const h = await bodyHtml(page);
  assert.match(h, /<h2[^>]*>بودجهٔ شهر<\/h2>/);
  assert.match(h, /<strong>شورای شهر<\/strong>/);
  assert.match(h, /<em> مهم<\/em>/);
  assert.match(h, /<ul[^>]*>.*بند یک.*بند دو.*<\/ul>/s);
  assert.ok(h.includes('خانهٔ جدول'), 'table cell text kept');
  assert.doesNotMatch(h, /<table|<script|alert|<img|onerror|docs-internal|style=/);
  assert.ok(h.includes(`پیش${ZWNJ}نویس را منتشر کرد، و`), 'ZWNJ + Persian comma kept');
  // Chromium logs a CSP report when an inline handler (onerror=) is merely PARSED, even in the inert documents
  // used for cleaning; nothing runs. Any other console error fails the test.
  assert.deepEqual(page.errors.filter((e) => !/inline event handler/.test(e)), []);
  assert.equal(dialogs, 0, 'no alert ran');
  await page.context().close();
});

test('Mixed Persian/English: LTR toggle sets dir on one paragraph only, saved HTML keeps it, Persian punctuation survives save', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd1');
  await caretInBody(page);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Interview with the mayor (English quote)');
  await page.click('[data-tb="ltr"]');
  assert.equal(await page.getAttribute('[data-tb="ltr"]', 'aria-pressed'), 'true');
  await page.keyboard.press('Enter');
  await page.click('[data-tb="rtl"]');
  // Put the caret back into the new (empty) last paragraph: under a busy CPU the toolbar click can leave it elsewhere.
  await page.click('.ed-body > p:last-of-type');
  await page.keyboard.insertText(`گفت${ZWNJ}وگو؛ «نمونه»، چرا؟`);
  const dirs = await page.$$eval('.ed-body > p', (ps) => ps.slice(-2).map((p) => p.getAttribute('dir')));
  assert.deepEqual(dirs, ['ltr', 'rtl']);
  // ProseMirror reads typed input asynchronously; under a busy CPU wait until the editor state has the text.
  try { await page.waitForFunction(() => document.querySelector('.ed-body > p:last-of-type')?.textContent.includes('چرا؟'), null, { timeout: 5000 }); }
  catch (e) { console.log('DBG', JSON.stringify(await page.evaluate(() => ({ act: document.activeElement?.outerHTML.slice(0, 120), ps: [...document.querySelectorAll('.ed-body > *')].slice(-3).map((p) => p.outerHTML.slice(0, 200)), hash: location.hash, status: document.querySelector('#ed-status')?.textContent }))), page.errors); throw e; }
  await page.waitForTimeout(100);
  await save(page);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === 'd1').translations[0].bodyHtml.includes('چرا؟'));
  const a = await dbArticle(page, 'd1');
  const fa = a.translations.find((x) => x.language === 'fa');
  assert.match(fa.bodyHtml, /<p dir="ltr">Interview with the mayor \(English quote\)<\/p>/);
  assert.ok(fa.bodyHtml.includes(`گفت${ZWNJ}وگو؛ «نمونه»، چرا؟`), 'punctuation and ZWNJ unchanged after save: ' + fa.bodyHtml.slice(-200));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('Key points: exactly three lines, Enter moves to the next line, formatting toolbar is off inside the box', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd1');
  await page.click('.ed-kp__item:nth-of-type(3)');
  await page.keyboard.press('End');
  await page.keyboard.type('سومین نکته');
  assert.equal(await page.$eval('[data-tb="bold"]', (b) => b.disabled), true, 'no bold inside Key points');
  await page.keyboard.press('Enter');
  assert.equal(await page.$$eval('.ed-kp__item', (x) => x.length), 3);
  assert.equal(await page.$eval('.ed-kp__item:nth-of-type(3)', (p) => p.textContent), 'سومین نکته', 'End + typing stays in the line');
  assert.equal(await page.$eval('[data-tb="bold"]', (b) => b.disabled), false, 'Enter moved the caret into the body');
  const missing = await page.$$eval('#ed-ready .is-missing', (els) => els.map((e) => e.textContent));
  assert.deepEqual(missing, [], 'all readiness checks pass after the third key point');
  await page.context().close();
});

test('Autosave writes without creating a version; recovery copy is offered after a crash and restores the text', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd1');
  const versionsBefore = (await page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).versions.length));
  await page.fill('#ed-headline', 'تیتر تازه برای آزمون ذخیرهٔ خودکار');
  await page.waitForFunction(() => document.querySelector('#ed-status')?.dataset.kind === 'ok', null, { timeout: 12000 });
  const a = await dbArticle(page, 'd1');
  assert.equal(a.translations.find((x) => x.language === 'fa').headline, 'تیتر تازه برای آزمون ذخیرهٔ خودکار');
  const versionsAfter = (await page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).versions.length));
  assert.equal(versionsAfter, versionsBefore, 'autosave creates no version');

  // "crash": type, wait for the recovery copy, then reload before autosave runs
  await page.fill('#ed-headline', 'متن نجات‌یافته پس از قطع برق');
  await page.waitForFunction(() => localStorage.getItem('pn.admin.recovery.a1.d1'));
  await page.evaluate(() => { window.onbeforeunload = null; });
  page.on('dialog', (d) => d.accept());
  await page.reload();
  await page.waitForSelector('[data-action="ed-restore"]');
  await page.click('[data-action="ed-restore"]');
  assert.equal(await page.inputValue('#ed-headline'), 'متن نجات‌یافته پس از قطع برق');
  await page.context().close();
});

test('Reporter flow: create an article, write it, submit for review; it leaves the editable state', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, '#/articles/new');
  await page.waitForSelector('[data-form="new-article"]');
  await page.selectOption('#na-section', 'local');
  await page.selectOption('#na-place', 'kermanshah');
  await page.click('[data-form="new-article"] button[type="submit"]');
  await page.waitForSelector('.ed-body');
  const id = page.url().split('/').pop();
  // submit with nothing written -> error summary, no transition
  await page.click('[data-wf="submit"]');
  await page.waitForSelector('#ed-errors:not([hidden])');
  assert.ok((await page.textContent('#ed-errors')).length > 0);
  await page.fill('#ed-headline', 'خبر آزمایشی خبرنگار');
  for (let i = 1; i <= 3; i++) { await page.click(`.ed-kp__item:nth-of-type(${i})`); await page.keyboard.type(`نکتهٔ ${i}`); }
  await page.click('.ed-body > p');
  await page.keyboard.type('متن کوتاه خبر برای آزمون.');
  await page.click('.ed-src__item');
  await page.keyboard.type('اطلاعیهٔ رسمی شهرداری');
  await page.click('[data-wf="submit"]');
  await page.waitForFunction(() => location.hash === '#/dashboard');
  const a = await dbArticle(page, id);
  assert.equal(a.status, 'in_review');
  assert.equal(a.translations.find((x) => x.language === 'fa').status, 'awaiting_review');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('Reporter cannot open another reporter\'s draft (server-side scoping -> not found)', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, 'arash@paranews.example', '#/articles/d1');
  await page.waitForSelector('#main .notice--error, #main h1');
  assert.equal(await page.$('.ed-body'), null);
  await page.context().close();
});

test('Image size: select an inserted image, toolbar presets (keyboard) and drag handle change data-width; saved HTML + preview keep it', { skip }, async () => {
  const page = await env.page();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd1');
  await caretInBody(page);
  const small = page.locator('[data-tb="imgSmaller"]');
  assert.equal(await small.isDisabled(), true, 'size buttons are off until an image is selected');
  await page.click('[data-tb="image"]');
  await page.click('#media-dialog .media-pick >> nth=0');
  const fig = page.locator('.ed-body figure.ed-figure').last();
  await fig.waitFor();
  assert.equal(await fig.getAttribute('data-width'), null, 'inserted at full column width');
  await fig.locator('img').click();
  await page.waitForSelector('.ed-figure.ProseMirror-selectednode');
  assert.equal(await small.isDisabled(), false);
  // Keyboard: focus the toolbar button and press Enter twice -> 75 -> 50
  await small.focus(); await page.keyboard.press('Enter');
  await page.waitForSelector('.ed-figure.ProseMirror-selectednode[data-width="75"]');
  await small.focus(); await page.keyboard.press('Enter');
  await page.waitForSelector('.ed-figure.ProseMirror-selectednode[data-width="50"]');
  await page.waitForFunction(() => /۵۰|50/.test(document.querySelector('#live').textContent), null, { timeout: 3000 });
  const col = await page.$eval('.ed-body', (el) => { const cs = getComputedStyle(el); return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); });
  const w50 = (await fig.boundingBox()).width;
  assert.ok(Math.abs(w50 - col / 2) < 3, `figure is half the column (${w50} vs ${col / 2})`);
  // Drag the handle outwards: 2 x distance from the centre / column width -> about 80 %
  const box = await fig.boundingBox();
  const h = await page.locator('.ed-figure.ProseMirror-selectednode .ed-figure__handle').boundingBox();
  const center = box.x + box.width / 2;
  const sideX = h.x + h.width / 2 < center ? -1 : 1; // handle sits at inline-end: left side in RTL
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(center + sideX * col * 0.4, h.y, { steps: 6 });
  assert.match(await page.textContent('.ed-figure.is-resizing .ed-figure__size'), /۸۰|80/, 'live size badge');
  await page.mouse.up();
  await page.waitForSelector('.ed-figure.ProseMirror-selectednode[data-width="80"]');
  await page.click('[data-tb="imgFull"]');
  await page.waitForFunction(() => !document.querySelector('.ed-figure.ProseMirror-selectednode')?.hasAttribute('data-width'));
  await page.click('[data-tb="imgSmaller"]');
  await page.waitForSelector('.ed-figure.ProseMirror-selectednode[data-width="75"]');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => !document.querySelector('.ed-body figure.ed-figure:last-of-type')?.hasAttribute('data-width'));
  await page.keyboard.press('Control+Shift+z');
  await page.waitForSelector('.ed-body figure.ed-figure[data-width="75"]');
  await save(page);
  const a = await dbArticle(page, 'd1');
  assert.match(a.translations.find((x) => x.language === 'fa').bodyHtml, /<figure [^>]*data-media-id="[^"]+" data-width="75"/);
  assert.doesNotMatch(a.translations.find((x) => x.language === 'fa').bodyHtml, /style=|ed-figure__handle|ed-figure__size/, 'no inline style or editor-only markup saved');
  // Reload: the width comes back from the saved HTML
  await openEditor(env, page, 'd1');
  await page.waitForSelector('.ed-body figure.ed-figure[data-width="75"]');
  // Preview with the public style sheet: 75 % of the article text column on desktop, full width on a phone
  await page.click('[data-action="ed-preview"]');
  await page.waitForFunction(() => document.querySelector('#pv-frame')?.contentDocument?.querySelector('.prose figure.figure[data-width="75"]'));
  const frame = () => page.frame({ url: /preview\.html/ });
  const r = await frame().evaluate(() => { const f = document.querySelector('.prose figure.figure[data-width="75"]'); return f.getBoundingClientRect().width / f.parentElement.getBoundingClientRect().width; });
  assert.ok(Math.abs(r - 0.75) < 0.02, `public render at 75 % (${r})`);
  await page.click('.seg a[href*="device=mobile"]');
  await page.waitForSelector('.pv__frame--mobile');
  await page.waitForFunction(() => { const f = document.querySelector('#pv-frame')?.contentDocument?.querySelector('.prose figure.figure[data-width="75"]'); return f && Math.abs(f.getBoundingClientRect().width - f.parentElement.getBoundingClientRect().width) < 2; });
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.external || [], []);
  await page.context().close();
});
