// Browser tests for phase 3: workflow buttons per status, send back / schedule / publish / unpublish dialogs,
// corrections on published stories, version restore, audit filters, four-eyes rule.
// Run: npm run build && npm run test:browser (needs Playwright + Chromium, see README).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, start, signIn, openEditor, dbArticle } from './harness.mjs';

const skip = loadPlaywright() ? false : 'Playwright not installed (see README: browser tests)';
const LENA = 'lena@paranews.example'; // editor
const MARIA = 'maria@paranews.example'; // chief editor
const ARASH = 'arash@paranews.example'; // reporter (author of d2)
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });

const buttons = (page) => page.$$eval('.ed__bar-end [data-action="wf-action"]', (b) => b.map((x) => x.dataset.wf));
const status = async (page, id) => (await dbArticle(page, id)).status;
const waitStatus = (page, id, s) => page.waitForFunction(([i, st]) => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === i).status === st, [id, s]);
const switchUser = async (page, email) => { await page.click('[data-action="logout"]'); await signIn(env, page, email, null); };
const ok = (page, dlg) => page.click(`#${dlg} button[value=ok]`);

test('editor sees the right workflow actions for each status', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  const expect = { d2: ['send_back', 'approve'], d7: ['send_back', 'schedule', 'publish'], d3: ['send_back', 'unschedule', 'publish'], c1: ['unpublish'], d5: ['restore'] };
  for (const [id, acts] of Object.entries(expect)) {
    await openEditor(env, page, id);
    assert.deepEqual(await buttons(page), acts, id);
    if (id === 'c1') assert.equal(await page.locator('[data-action="ed-correct"]').count(), 1, 'published story offers "Save correction"');
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('send back needs a comment; the comment reaches the reporter dashboard', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'd2');
  await page.click('[data-wf="send_back"]');
  await ok(page, 'wf-dialog');
  assert.equal(await page.isVisible('#wf-err'), true, 'empty comment is refused');
  assert.equal(await status(page, 'd2'), 'in_review');
  await page.fill('#wf-text', 'لطفاً یک منبع دوم اضافه کنید.');
  await ok(page, 'wf-dialog');
  await waitStatus(page, 'd2', 'draft');
  const a = await dbArticle(page, 'd2');
  assert.equal(a.lastReview.text, 'لطفاً یک منبع دوم اضافه کنید.');
  // reporter sees it under "sent back"
  await page.click('[data-action="logout"]').catch(() => {});
  await signIn(env, page, ARASH);
  await page.waitForSelector('#main h1');
  assert.ok((await page.textContent('#main')).includes('لطفاً یک منبع دوم اضافه کنید.'));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('schedule refuses a past time, accepts a future one; cancel schedule returns to approved', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'd7');
  await page.click('[data-wf="schedule"]');
  await page.fill('#wf-when', '2020-01-01T10:00');
  await ok(page, 'wf-dialog');
  await page.waitForSelector('#wf-err:not([hidden])');
  assert.equal(await status(page, 'd7'), 'approved', 'past time refused');
  const future = await page.evaluate(() => { const d = new Date(Date.now() + 3 * 3600e3); d.setSeconds(0, 0); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; });
  await page.fill('#wf-when', future);
  assert.notEqual((await page.textContent('#wf-when-preview')).trim(), '', 'Jalali preview shown');
  await ok(page, 'wf-dialog');
  await waitStatus(page, 'd7', 'scheduled');
  assert.ok((await dbArticle(page, 'd7')).scheduledAt);
  await page.waitForSelector('[data-wf="unschedule"]');
  assert.ok((await page.textContent('.ed')).includes('هنوز وصل نشده'), 'auto-publish labelled "Not connected yet"');
  await page.click('[data-wf="unschedule"]');
  await waitStatus(page, 'd7', 'approved');
  assert.equal((await dbArticle(page, 'd7')).scheduledAt, undefined);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('publish with approved languages, then unpublish with a reason, then back to draft', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'd7');
  await page.click('[data-wf="publish"]');
  assert.equal(await page.isDisabled('#wf-dialog input[value=de]'), true, 'unapproved German cannot be published');
  await ok(page, 'wf-dialog');
  await waitStatus(page, 'd7', 'published');
  assert.deepEqual((await dbArticle(page, 'd7')).publishedLanguages.sort(), ['en', 'fa']);
  await page.waitForSelector('[data-wf="unpublish"]');
  await page.click('[data-wf="unpublish"]');
  await page.fill('#wf-text', 'کوتاه'.slice(0, 3));
  await ok(page, 'wf-dialog');
  assert.equal(await page.isVisible('#wf-err'), true, 'too-short reason refused');
  await page.fill('#wf-text', 'رقم بودجه با منبع دوم تأیید نشد.');
  await ok(page, 'wf-dialog');
  await waitStatus(page, 'd7', 'unpublished');
  assert.equal((await dbArticle(page, 'd7')).unpublishReason, 'رقم بودجه با منبع دوم تأیید نشد.');
  await page.waitForSelector('[data-wf="restore"]');
  assert.ok((await page.textContent('.ed')).includes('رقم بودجه با منبع دوم تأیید نشد.'), 'reason shown');
  await page.click('[data-wf="restore"]');
  await waitStatus(page, 'd7', 'draft');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('a published story is corrected with a public note and a second person; no autosave in correction mode', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'c1');
  const before = await dbArticle(page, 'c1');
  await page.fill('#ed-headline', (await page.inputValue('#ed-headline')) + ' (اصلاح)');
  await page.waitForTimeout(6000); // longer than the autosave interval
  assert.equal((await dbArticle(page, 'c1')).revision, before.revision, 'nothing saved without a note');
  await page.click('[data-action="ed-correct"]');
  await ok(page, 'corr-dialog');
  assert.equal(await page.isVisible('#corr-note-fa-err'), true, 'note required');
  await page.fill('#corr-note-fa', 'عنوان با نام دقیق محله اصلاح شد.');
  await ok(page, 'corr-dialog');
  await page.waitForFunction((n) => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === 'c1').correctionProposals?.length > n, 0);
  let a = await dbArticle(page, 'c1');
  assert.equal(a.corrections.length, before.corrections.length, 'readers see nothing yet');
  assert.equal(a.translations[0].headline, before.translations[0].headline);
  // Read-only while it waits; the author can compare and withdraw, but not approve.
  await page.waitForSelector('#corr-notice');
  assert.equal(await page.locator('[data-action="ed-correct"]').count(), 0);
  await page.click('[data-action="corr-view"]');
  await page.waitForSelector('#corr-view-dialog[open]');
  assert.equal(await page.locator('#corr-view-dialog button[value=approve]').count(), 0);
  assert.equal(await page.locator('#corr-view-dialog button[value=withdraw]').count(), 1);
  await page.click('#corr-view-dialog button[value=close]');
  // The chief editor finds it on the dashboard, sends it back, then approves the second attempt.
  await switchUser(page, MARIA);
  await page.goto(env.base + '#/dashboard');
  await page.waitForSelector('.task a[href="#/articles/c1"]');
  await openEditor(env, page, 'c1');
  await page.click('[data-action="corr-view"]');
  await page.click('#corr-view-dialog button[value=send_back]');
  assert.equal(await page.isVisible('#corr-comment-err'), true, 'comment required');
  await page.fill('#corr-comment', 'لطفاً نام محله را کامل بنویسید.');
  await page.click('#corr-view-dialog button[value=send_back]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((x) => x.id === 'c1').correctionProposals[0].status === 'sent_back');
  await switchUser(page, LENA);
  await openEditor(env, page, 'c1');
  await page.click('[data-action="corr-continue"]');
  await page.waitForFunction(() => document.querySelector('#ed-headline').value.endsWith('(اصلاح)'));
  await page.click('[data-action="ed-correct"]');
  await page.fill('#corr-note-fa', 'عنوان با نام دقیق محله اصلاح شد.');
  await ok(page, 'corr-dialog');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((x) => x.id === 'c1').correctionProposals.length === 2);
  await switchUser(page, MARIA);
  await openEditor(env, page, 'c1');
  await page.click('[data-action="corr-view"]');
  await page.click('#corr-view-dialog button[value=approve]');
  await page.waitForFunction((n) => JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((x) => x.id === 'c1').corrections.length > n, before.corrections.length);
  a = await dbArticle(page, 'c1');
  assert.equal(a.corrections.at(-1).by, 'a2');
  assert.equal(a.corrections.at(-1).approvedBy, 'u-maria');
  // The live English text now needs a check: a native reviewer confirms it is still right.
  assert.ok(a.translations.find((x) => x.language === 'en').sourceChangedAt);
  await page.goto(env.base + '#/articles/c1/lang/en');
  await page.waitForSelector('#tr-needs-check');
  await page.click('[data-tr="confirm"]');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((x) => x.id === 'c1').translations.find((x) => x.language === 'en').sourceChangedAt);
  assert.equal(a.status, 'published');
  assert.equal(a.corrections.at(-1).notes.fa, 'عنوان با نام دقیق محله اصلاح شد.');
  assert.ok(a.correctedAt);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('version history: view an older version and restore it as a new version', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'd1');
  const original = await page.inputValue('#ed-headline');
  await page.fill('#ed-headline', 'تیتر تازه برای آزمون نسخه‌ها');
  await page.click('[data-action="ed-save"]');
  await page.waitForFunction(() => document.querySelector('#ed-status')?.dataset.kind === 'ok');
  await openEditor(env, page, 'd1');
  const views = page.locator('[data-action="ver-view"]');
  await views.last().click(); // oldest version
  await page.waitForSelector('#ver-dialog[open]');
  assert.ok((await page.textContent('#ver-dialog')).includes(original));
  await page.click('#ver-dialog button[value=restore]');
  await page.waitForFunction((h) => document.querySelector('#ed-headline')?.value === h, original);
  const vs = await page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).versions.filter((v) => v.articleId === 'd1'));
  assert.equal(vs.at(-1).kind, 'restore');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('audit log filters by action and by story', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, '#/settings/audit');
  await page.waitForSelector('[data-form="audit-filters"]');
  const all = await page.locator('#main tbody tr').count();
  await page.selectOption('[data-form="audit-filters"] [name=action]', 'session');
  await page.click('[data-form="audit-filters"] button[type=submit]');
  await page.waitForFunction(() => location.hash.includes('action=session'));
  await page.waitForFunction(() => { const r = [...document.querySelectorAll('#main tbody tr')]; return r.length && r.every((x) => x.textContent.includes('session:')); });
  assert.ok(await page.locator('#main tbody tr').count() <= all);
  await page.goto(env.base + '#/settings/audit?entityId=c1');
  await page.waitForSelector('#main tbody tr');
  const links = await page.$$eval('#main tbody a[href^="#/articles/"]', (a) => [...new Set(a.map((x) => x.getAttribute('href')))]);
  assert.deepEqual(links, ['#/articles/c1']);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('four-eyes rule: a reporter cannot approve, and sees their story read-only while in review', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ARASH, null);
  await openEditor(env, page, 'd4');
  assert.deepEqual(await buttons(page), []);
  assert.equal(await page.locator('[data-action="ed-save"]').count(), 0, 'no save while in review');
  const r = await page.evaluate(async () => {
    const { api } = await import('./js/api/index.js');
    try { await api.transitionArticle('d4', { action: 'approve' }); return 'ok'; } catch (e) { return e.status ?? String(e); }
  });
  assert.equal(r, 403);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
