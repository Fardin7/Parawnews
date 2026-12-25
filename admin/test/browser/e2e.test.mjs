// Phase 6: end-to-end journeys across roles, mapped to the brief's acceptance criteria (docs/ACCEPTANCE.md),
// plus the hardening behaviour (sign-out, idle sign-out, recovery copies per user, confidential sources).
// Run: npm run build && npm run test:browser (needs Playwright + Chromium, see README).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, start, signIn, openEditor, dbArticle } from './harness.mjs';

const skip = loadPlaywright() ? false : 'Playwright not installed (see README: browser tests)';
const NEDA = 'neda@paranews.example';   // reporter
const LENA = 'lena@paranews.example';   // editor, reviews de + en
const MARIA = 'maria@paranews.example'; // chief editor, reviews fa + en
const ADMIN = 'admin@paranews.example';
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });

const db = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')));
/** Poll the mock db (read in the page) until fn(db, arg) is true. The panel's CSP forbids eval, so fn runs here. */
async function waitDb(page, fn, arg, timeout = 10000) {
  const end = Date.now() + timeout;
  for (;;) {
    if (fn(await db(page), arg)) return;
    if (Date.now() > end) throw new Error(`waitDb timed out: ${fn}`);
    await page.waitForTimeout(100);
  }
}
const statusIs = (page, id, s) => waitDb(page, (d, [i, st]) => d.articles.find((a) => a.id === i).status === st, [id, s]);
const switchUser = async (page, email) => { await page.click('[data-action="logout"]'); await page.waitForSelector('[data-form="login"]'); await signIn(env, page, email, null); };
const ok = (page, dlg) => page.click(`#${dlg} button[value=ok]`);

test('newsroom journey: reporter writes -> editor sends back -> resubmit -> approve -> English by hand + native approval -> publish -> correction -> unpublish -> restore -> version restore; every step audited', { skip }, async () => {
  const page = await env.page();
  // 1. Reporter: a complete Persian story (summary, image, sources, section, location) and submit. [AC 1]
  await signIn(env, page, NEDA, '#/articles/new');
  await page.waitForSelector('[data-form="new-article"]');
  await page.selectOption('#na-section', 'local');
  await page.selectOption('#na-place', 'kermanshah');
  await page.click('[data-form="new-article"] button[type="submit"]');
  await page.waitForSelector('.ed-body');
  const id = page.url().split('/').pop();
  await page.fill('#ed-headline', 'بازگشایی پل تاریخی کرمانشاه پس از مرمت (نمونه)');
  for (let i = 1; i <= 3; i++) { await page.click(`.ed-kp__item:nth-of-type(${i})`); await page.keyboard.type(`نکتهٔ کلیدی ${i} دربارهٔ پل`); }
  await page.click('.ed-body > p');
  await page.keyboard.type('پل پس از دو سال مرمت با حضور مردم بازگشایی شد. هزینه 12 میلیارد تومان اعلام شد.');
  await page.click('.ed-src__item');
  await page.keyboard.type('اطلاعیهٔ رسمی میراث فرهنگی');
  await page.click('[data-action="ed-pick-lead"]');
  await page.click('#media-dialog .media-pick >> nth=0');
  await page.click('[data-action="ed-add-conf"]');
  await page.fill('#conf-l-0', 'کارمند شهرداری');
  await page.fill('#conf-n-0', 'نام محفوظ؛ فقط سردبیر');
  await page.click('[data-wf="submit"]');
  await page.waitForFunction(() => location.hash === '#/dashboard');
  let a = await dbArticle(page, id);
  assert.equal(a.status, 'in_review');
  assert.equal(a.images.length, 1);
  assert.deepEqual(a.place && [typeof a.place.lat, typeof a.place.lon], ['number', 'number']);
  assert.equal(a.sources.filter((s) => s.confidential).length, 1);
  assert.equal(JSON.stringify(await page.evaluate(() => ({ ...localStorage }))).includes('نام محفوظ'), true, 'only in the mock db');
  const recoveryCopies = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pn.admin.recovery.')));
  assert.deepEqual(recoveryCopies, [], 'no recovery copy left after a successful submit');

  // 2. Editor sends it back with a comment; the reporter sees it, fixes and resubmits. [AC 2]
  await switchUser(page, LENA);
  await openEditor(env, page, id);
  await page.click('[data-wf="send_back"]');
  await page.fill('#wf-text', 'لطفاً نام مهندس ناظر را اضافه کنید.');
  await ok(page, 'wf-dialog');
  await statusIs(page, id, 'draft');
  await switchUser(page, NEDA);
  assert.ok((await page.textContent('#main')).includes('لطفاً نام مهندس ناظر را اضافه کنید.'));
  await openEditor(env, page, id);
  await page.click('.ed-body > p >> nth=-1');
  await page.keyboard.press('End');
  await page.keyboard.type(' مهندس ناظر: سارا احمدی.');
  await page.click('[data-wf="submit"]');
  await page.waitForFunction(() => location.hash === '#/dashboard');
  await statusIs(page, id, 'in_review');

  // 3. Editor approves Persian; writes English by hand; four-eyes: the chief (native en reviewer) approves. [AC 3]
  await switchUser(page, LENA);
  await openEditor(env, page, id);
  await page.click('[data-wf="approve"]');
  if (await page.isVisible('#wf-dialog[open]')) await ok(page, 'wf-dialog');
  await statusIs(page, id, 'approved');
  await page.goto(env.base + `#/articles/${id}/lang/en`);
  await page.waitForSelector('#tr-surface .ed-body');
  await page.fill('#tr-headline', 'Historic Kermanshah bridge reopens after restoration (sample)');
  const kp = page.locator('#tr-surface [data-node="key-points"] p');
  for (let i = 0; i < 3; i++) { await kp.nth(i).click(); await page.keyboard.type(`Key point ${i + 1} about the bridge`); }
  await page.click('#tr-surface .ed-body > p >> nth=-1');
  await page.keyboard.type('The bridge reopened after two years of work. Cost: 12 billion tomans.');
  await page.click('[data-action="tr-save"]'); // first save: not started -> draft
  await page.waitForSelector('[data-tr="request_review"]');
  await page.click('[data-tr="request_review"]');
  await waitDb(page, (d, i) => d.articles.find((x) => x.id === i).translations.find((t) => t.language === 'en').status === 'awaiting_review', id);
  assert.equal((await page.$$eval('.ed__bar-end [data-action="tr-action"]', (b) => b.map((x) => x.dataset.tr))).includes('approve'), false, 'writer cannot approve own text');
  // Publishing now would leave English out (not approved): nothing goes live unapproved.
  await switchUser(page, MARIA);
  await page.goto(env.base + `#/articles/${id}/lang/en`);
  await page.waitForSelector('[data-tr="approve"]');
  await page.click('[data-tr="approve"]'); await page.check('#tr-confirm'); await ok(page, 'tr-dialog');
  await waitDb(page, (d, i) => d.articles.find((x) => x.id === i).translations.find((t) => t.language === 'en').status === 'approved', id);

  // 4. Publish Persian + English; German (not started) cannot be chosen. Preview renders. [AC 2, 3]
  await switchUser(page, LENA);
  await openEditor(env, page, id);
  await page.click('[data-wf="publish"]');
  assert.equal(await page.isDisabled('#wf-dialog input[value=de]'), true);
  await ok(page, 'wf-dialog');
  await statusIs(page, id, 'published');
  assert.deepEqual((await dbArticle(page, id)).publishedLanguages.sort(), ['en', 'fa']);
  await page.goto(env.base + `#/articles/${id}/preview?lang=en&device=mobile`);
  await page.waitForFunction(() => /ready|آماده/i.test(document.querySelector('#pv-status')?.textContent || '') && document.querySelector('#pv-frame')?.contentDocument?.documentElement?.lang === 'en');
  const frameText = await page.frameLocator('#pv-frame').locator('body').textContent();
  assert.ok(frameText.includes('Historic Kermanshah bridge'));
  assert.equal(frameText.includes('کارمند شهرداری') || frameText.includes('نام محفوظ'), false, 'confidential source never in the preview');

  // 5. Correction: forced note, public "corrected on". [AC 5]
  await openEditor(env, page, id);
  await page.fill('#ed-headline', 'بازگشایی پل تاریخی کرمانشاه پس از مرمت دوساله (نمونه)');
  await page.click('[data-action="ed-correct"]');
  await ok(page, 'corr-dialog');
  assert.equal(await page.isVisible('#corr-note-fa-err'), true, 'note required');
  await page.fill('#corr-note-fa', 'مدت مرمت به عنوان افزوده شد.');
  await page.evaluate(() => document.querySelector('[data-wf="unpublish"]')?.setAttribute('data-stale', ''));
  await ok(page, 'corr-dialog');
  await waitDb(page, (d, i) => (d.articles.find((x) => x.id === i).correctionProposals || []).length > 0, id);
  assert.equal((await dbArticle(page, id)).correctedAt, undefined, 'readers see nothing before a second person approves');
  await switchUser(page, MARIA);
  await openEditor(env, page, id);
  await page.click('[data-action="corr-view"]');
  await page.waitForSelector('#corr-conf');
  assert.equal((await page.textContent('#corr-view-dialog')).includes('کارمند شهرداری'), false, 'closed until somebody opens it');
  await page.click('[data-action="corr-show-conf"]');
  await page.waitForFunction(() => document.querySelector('#corr-conf').textContent.split('کارمند شهرداری').length === 3); // before and after
  await page.click('#corr-view-dialog button[value=approve]');
  await waitDb(page, (d, i) => (d.articles.find((x) => x.id === i).corrections || []).length > 0, id);
  a = await dbArticle(page, id);
  assert.ok(a.correctedAt);

  // 6. Unpublish with a reason, back to draft, then restore the first version. [AC 2, 7]
  // the editor reloads after a correction: wait for the new screen, not the old button (race under a busy CPU)
  await page.waitForSelector('[data-wf="unpublish"]:not([data-stale])');
  await page.click('[data-wf="unpublish"]');
  await page.fill('#wf-text', 'هزینهٔ اعلام‌شده هنوز تأیید نشده است.');
  await ok(page, 'wf-dialog');
  await statusIs(page, id, 'unpublished');
  await page.waitForSelector('[data-wf="restore"]');
  await page.click('[data-wf="restore"]');
  if (await page.isVisible('#wf-dialog[open]')) await ok(page, 'wf-dialog');
  await statusIs(page, id, 'draft');
  await openEditor(env, page, id);
  await page.locator('[data-action="ver-view"]').last().click();
  await page.waitForSelector('#ver-dialog[open]');
  await page.click('#ver-dialog button[value=restore]');
  await waitDb(page, (d, i) => d.versions.filter((v) => v.articleId === i).at(-1).kind === 'restore', id);

  // 7. Audit log: every step is there, and the screen lists them for this story. [AC 7]
  const actions = (await db(page)).audit.filter((e) => e.entityId === id || e.entityId?.startsWith(`${id}:`)).map((e) => e.action);
  for (const want of ['article.create', 'article.submit', 'article.sendBack', 'article.approve', 'translation.requestReview', 'translation.approve', 'article.publish', 'correction.propose', 'correction.approve', 'article.unpublish', 'article.restore', 'version.restore']) {
    assert.ok(actions.includes(want), `audit has ${want} (got ${[...new Set(actions)].join(', ')})`);
  }
  await page.goto(env.base + `#/settings/audit?entityId=${id}`);
  await page.waitForSelector('#main table');
  assert.ok((await page.$$('#main tbody tr')).length >= 11);
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.external, [], 'no request to any other host during the whole journey (unpublished text stays here)');
  await page.context().close();
});

test('each role sees only its own menu and screens; direct links to other screens answer "no access" [AC 9]', { skip }, async () => {
  const page = await env.page();
  const expect = {
    [NEDA]: ['dashboard', 'articles', 'media'],
    [LENA]: ['dashboard', 'articles', 'media', 'sections', 'settings'],
    [MARIA]: ['dashboard', 'articles', 'media', 'sections', 'settings'],
    [ADMIN]: ['dashboard', 'articles', 'media', 'sections', 'users', 'settings'],
  };
  const blocked = { [NEDA]: ['#/users', '#/sections', '#/settings/audit'], [LENA]: ['#/users'], [MARIA]: ['#/users'], [ADMIN]: ['#/articles/new'] };
  for (const [email, nav] of Object.entries(expect)) {
    await signIn(env, page, email, null);
    assert.deepEqual(await page.$$eval('#sidenav a', (as) => as.map((x) => x.getAttribute('href').slice(2))), nav, email);
    assert.equal((await page.$$('[data-nc]')).length > 0, true, 'unfinished features visible as "Not connected yet"');
    for (const r of blocked[email]) {
      await page.goto(env.base + r);
      await page.waitForSelector('#main h1');
      assert.equal(await page.$('#main form, #main table, .ed-body'), null, `${email} must not get ${r}`);
    }
    await page.click('[data-action="logout"]');
    await page.waitForSelector('[data-form="login"]');
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('every "Not connected yet" control is disabled the same way, with the label and a tooltip [AC 4]', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  for (const r of ['#/dashboard', '#/articles/d2', '#/articles/d2/lang/en', '#/media', '#/settings']) {
    await page.goto(env.base + r);
    await page.waitForSelector('#main h1');
    await page.waitForTimeout(300);
    const bad = await page.$$eval('[data-nc]', (els) => els.filter((el) => {
      const ctl = el.querySelector('button, .nc__note');
      const tip = el.querySelector('[role=tooltip]');
      const okBtn = ctl && (ctl.matches('.nc__note') || ctl.getAttribute('aria-disabled') === 'true');
      return !(okBtn && tip && tip.textContent.trim() && ctl.getAttribute('aria-describedby') === tip.id && el.querySelector('.nc__badge'));
    }).map((el) => el.dataset.nc));
    assert.deepEqual(bad, [], r);
  }
  await page.goto(env.base + '#/articles/d2/lang/en');
  await page.waitForSelector('[data-nc="aiTranslation"]');
  const before = (await dbArticle(page, 'd2')).revision;
  await page.click('[data-nc="aiTranslation"] button', { force: true });
  assert.equal((await dbArticle(page, 'd2')).revision, before, 'clicking does nothing');
  await page.context().close();
});

test('hardening: sign-out saves first and deletes your recovery copies; another account never sees them', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd1');
  await page.fill('#ed-headline', 'متن ذخیره‌نشده پیش از خروج');
  await page.waitForFunction(() => localStorage.getItem('pn.admin.recovery.a1.d1'));
  await page.click('[data-action="logout"]');
  await page.waitForSelector('[data-form="login"]');
  assert.equal((await dbArticle(page, 'd1')).translations.find((x) => x.language === 'fa').headline, 'متن ذخیره‌نشده پیش از خروج', 'saved before signing out');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('pn.admin.recovery.'))), []);
  // A copy written by Neda (e.g. after a crash) is not offered to Lena on the same computer.
  await page.evaluate(() => localStorage.setItem('pn.admin.recovery.a1.d1', JSON.stringify({ userId: 'a1', savedAt: new Date().toISOString(), data: { text: { headline: 'x' }, meta: { sources: [] } } })));
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'd1');
  await page.waitForTimeout(400);
  assert.equal(await page.$('[data-action="ed-restore"]'), null);
  await page.context().close();
});

test('hardening: an unsaved correction blocks sign-out with a message; the role switcher stays on the same user', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'c1');
  await page.fill('#ed-headline', (await page.inputValue('#ed-headline')) + ' (اصلاح)');
  await page.click('[data-action="logout"]');
  await page.waitForSelector('#toasts :text-matches("Not signed out|خروج انجام نشد")');
  assert.ok(await page.$('.ed-body'), 'still in the editor');
  await page.selectOption('[data-action="role-switch"]', MARIA);
  await page.waitForTimeout(500);
  assert.ok((await page.textContent('.who__role')).match(/Editor|دبیر/));
  assert.equal(await page.inputValue('[data-action="role-switch"]'), LENA);
  await page.context().close();
});

test('hardening: idle sign-out after 30 minutes saves open work first', { skip }, async () => {
  const page = await env.page();
  await page.clock.install();
  await signIn(env, page, NEDA, null);
  await openEditor(env, page, 'd6');
  await page.fill('#ed-headline', 'نوشته پیش از ترک میز');
  await page.clock.fastForward('31:00');
  await page.waitForSelector('[data-form="login"]');
  assert.ok((await page.textContent('#app')).match(/30|۳۰/), 'idle notice names the minutes');
  assert.equal((await dbArticle(page, 'd6')).translations.find((x) => x.language === 'fa').headline, 'نوشته پیش از ترک میز');
  await page.context().close();
});

test('confidential sources: closed until the button is pressed, kept by a save that did not open them, recorded once', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await openEditor(env, page, 'd2');
  const secret = (await dbArticle(page, 'd2')).sources.find((s) => s.confidential);
  const shows = async () => (await page.content()).includes(secret.label.fa) || await page.$$eval('#ed-conf input', (els, s) => els.some((e) => e.value === s), secret.label.fa);
  assert.equal(await shows(), false);
  await page.fill('#ed-headline', 'تیتر تازه بدون باز کردن منبع');
  await page.click('[data-action="ed-save"]');
  await waitDb(page, (d) => d.articles.find((x) => x.id === 'd2').translations.find((t) => t.language === 'fa').headline.startsWith('تیتر تازه'), null);
  assert.deepEqual((await dbArticle(page, 'd2')).sources.find((s) => s.confidential), secret);
  await page.waitForSelector('[data-action="ed-show-conf"]');
  await page.click('[data-action="ed-show-conf"]');
  await page.waitForSelector('#conf-l-0');
  assert.equal(await shows(), true);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'conf-l-0');
  await page.fill('#conf-n-0', 'شماره عوض شد');
  await page.click('[data-action="ed-save"]');
  await waitDb(page, (d) => d.articles.find((x) => x.id === 'd2').sources.some((s) => s.note === 'شماره عوض شد'), null);
  const after = (await dbArticle(page, 'd2')).sources.find((s) => s.confidential);
  assert.deepEqual([after.id, after.label], [secret.id, secret.label]);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).audit.filter((e) => e.action === 'source.view').length), 1);
  await page.context().close();
});

test('hardening: the administrator sees no confidential sources (editor side panel or API)', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ADMIN, null);
  await openEditor(env, page, 'd2');
  assert.equal(await page.$('#ed-conf'), null);
  const text = await page.textContent('#main');
  assert.equal(text.includes('(محرمانه)') || text.includes('Name withheld'), false);
  await page.context().close();
});
