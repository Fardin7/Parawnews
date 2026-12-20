// Browser tests for phase 5: breaking lane (flag, chief confirmation, withdraw), media library (edit, archive,
// upload checks that stop at "Not connected yet"), sections and users (administrator), preview with public templates.
// Run: npm run build && npm run test:browser (needs Playwright + Chromium, see README).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { loadPlaywright, start, signIn, dbArticle } from './harness.mjs';

const skip = loadPlaywright() ? false : 'Playwright not installed (see README: browser tests)';
const LENA = 'lena@paranews.example', MARIA = 'maria@paranews.example', NEDA = 'neda@paranews.example', ARASH = 'arash@paranews.example', ADMIN = 'admin@paranews.example';
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });

/** Minimal valid PNG (grey), any size: real bytes so the content sniffing and the decoder both run. */
function png(w, h) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  const raw = Buffer.alloc((w + 1) * h, 0x80); for (let y = 0; y < h; y++) raw[y * (w + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const go = async (page, route, sel = '#main h1') => { await page.goto(env.base + '#/dashboard'); await page.waitForSelector('#main h1'); await page.goto(env.base + route); await page.waitForSelector(sel); };
const switchUser = async (page, email) => { await page.click('[data-action="logout"]'); await signIn(env, page, email, null); };

test('breaking lane: reporter flags, only the chief confirms (with a check), an editor removes it with a reason', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ARASH, null);
  await go(page, '#/articles/d4', '#f-breaking');
  assert.equal(await page.locator('[data-action="brk-confirm"]').count(), 0, 'reporter has no confirm button');
  assert.match(await page.textContent('#f-breaking'), /chief editor|سردبیر/);
  await switchUser(page, MARIA);
  await go(page, '#/dashboard', '#col-breaking');
  assert.ok(await page.locator('#col-breaking ~ ul a[href="#/articles/d4"]').count() >= 1);
  await go(page, '#/articles/d4', '#f-breaking');
  await page.click('[data-action="brk-confirm"]');
  await page.click('#brk-dialog button[value="ok"]');
  assert.equal(await page.getAttribute('#brk-ok', 'aria-invalid'), 'true', 'confirmation needs the check box');
  await page.check('#brk-ok');
  await page.click('#brk-dialog button[value="ok"]');
  await page.waitForSelector('.brk-state--ok');
  assert.ok((await dbArticle(page, 'd4')).breaking.confirmedBy === 'u-maria');
  assert.equal(await page.isDisabled('#brk-flag'), true, 'confirmed flag is locked');
  await switchUser(page, LENA);
  await go(page, '#/articles/d4', '#f-breaking');
  await page.click('[data-action="brk-withdraw"]');
  await page.fill('#brk-reason', 'Road reopened, no longer breaking');
  await page.click('#brk-dialog button[value="ok"]');
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('pn.admin.db.v1')).articles.find((a) => a.id === 'd4').isBreaking);
  assert.deepEqual(page.errors, []);
});

test('breaking lane: editor flags a published story with ticker text; no correction note needed', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await go(page, '#/articles/c2', '#f-breaking');
  await page.check('#brk-flag');
  await page.click('[data-action="brk-save"]');
  assert.ok(await page.isVisible('#brk-err'), 'Persian ticker text required');
  await page.fill('#brk-l-fa', 'کنسرت‌های رایگان زمستانی اعلام شد');
  await page.click('[data-action="brk-save"]');
  await page.waitForSelector('.brk-state--awaiting');
  const a = await dbArticle(page, 'c2');
  assert.equal(a.isBreaking, true); assert.equal(a.corrections.length, 0);
});

test('media library: edit alt text, archive (not delete), upload checks stop at Not connected yet', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, null);
  await go(page, '#/media', '.media-card');
  await page.click('.media-card [data-action="med-open"]');
  await page.fill('#md-alt-en', 'New English alt text for this image');
  await page.fill('#md-alt-fa', '');
  await page.click('#med-dialog button[value="save"]');
  await page.waitForSelector('#med-dialog .error-summary:not([hidden])'); // Persian alt text required
  await page.fill('#md-alt-fa', 'حیاط داخلی کاروانسرا پس از مرمت');
  await page.click('#med-dialog button[value="save"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).media.some((m) => m.alt.en === 'New English alt text for this image'));
  assert.equal(await page.locator('#med-dialog button[value="archive"]').count(), 0, 'reporters cannot archive');

  await page.click('[data-action="med-upload"]');
  await page.setInputFiles('#up-file', { name: 'small.png', mimeType: 'image/png', buffer: png(320, 200) });
  await page.waitForSelector('#up-file-err:not([hidden])');
  await page.setInputFiles('#up-file', { name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await page.waitForFunction(() => /content|محتوای/.test(document.querySelector('#up-file-err').textContent));
  await page.setInputFiles('#up-file', { name: 'street.png', mimeType: 'image/png', buffer: png(1200, 675) });
  await page.waitForSelector('#up-preview:not([hidden])');
  await page.click('#up-dialog button[value="check"]');
  await page.waitForSelector('#up-dialog .error-summary:not([hidden])'); // alt, caption and credit required
  await page.fill('#up-alt-fa', 'خیابان پس از بارش برف');
  await page.fill('#up-caption-fa', 'خیابان مرکزی کرمانشاه');
  await page.fill('#up-credit', 'ParawNews');
  await page.click('#up-dialog button[value="check"]');
  await page.waitForSelector('#up-result .notice');
  assert.ok(await page.locator('#up-dialog [data-nc="fileStorage"] [aria-disabled="true"]').count() === 1);
  const count = await page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).media.length);
  assert.equal(count, 19, 'nothing was added');
  await page.click('#up-dialog button[value="cancel"]');

  await switchUser(page, LENA);
  await go(page, '#/media', '.media-card');
  const first = await page.getAttribute('.media-card [data-action="med-open"]', 'data-id');
  await page.click('.media-card [data-action="med-open"]');
  await page.click('#med-dialog button[value="archive"]');
  await page.waitForFunction((id) => !document.querySelector(`[data-action="med-open"][data-id="${id}"]`), first);
  await go(page, '#/media?status=archived', '.media-card');
  assert.equal(await page.getAttribute('.media-card [data-action="med-open"]', 'data-id'), first);
  assert.deepEqual(page.errors, []);
});

test('sections: counts link to the filtered list; only the administrator switches a section off', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await go(page, '#/sections', '[data-section]');
  assert.equal(await page.locator('[data-action="sec-toggle"]').count(), 0);
  await page.click('[data-section="local"] td a[href*="status=published"]');
  await page.waitForSelector('.results-count');
  assert.match(page.url(), /section=local&status=published/);
  await switchUser(page, ADMIN);
  await go(page, '#/sections', '[data-section]');
  await page.click('[data-section="sports"] [data-action="sec-toggle"]');
  await page.click('#sec-dialog button[value="ok"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).sections.find((s) => s.id === 'sports').active === false);
  await page.waitForSelector('[data-section="sports"] .badge--unpublished');
});

test('users: administrator creates an account, cannot lock themselves out, deactivates a reporter', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ADMIN, null);
  await go(page, '#/users', '[data-user]');
  assert.equal(await page.locator('[data-user]').count(), 6);
  await page.click('[data-action="usr-new"]');
  await page.click('#usr-dialog button[value="ok"]');
  assert.ok(await page.isVisible('#usr-errors'));
  await page.fill('#usr-n-fa', 'سارا (نمونه)'); await page.fill('#usr-n-en', 'Sara (sample)');
  await page.fill('#usr-email', 'sara@paranews.example');
  await page.selectOption('#usr-role', 'editor');
  await page.check('#usr-dialog input[name="review"][value="en"]');
  assert.equal(await page.locator('#usr-dialog [data-nc="emailNotifications"]').count(), 1, 'invitation is visibly not connected');
  await page.click('#usr-dialog button[value="ok"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-user]').length === 7);
  await page.click('[data-user="u-admin"] [data-action="usr-edit"]');
  assert.equal(await page.isDisabled('#usr-role'), true);
  assert.equal(await page.isDisabled('#usr-dialog input[name="active"]'), true);
  await page.click('#usr-dialog button[value="cancel"]');
  await page.click('[data-user="a1"] [data-action="usr-edit"]');
  await page.uncheck('#usr-dialog input[name="active"]');
  await page.click('#usr-dialog button[value="ok"]');
  await page.waitForSelector('[data-user="a1"].is-inactive');
  assert.equal(await page.locator('[data-action="role-switch"] option[value="neda@paranews.example"]').count(), 0);
  assert.equal(await page.locator('text=/hard delete|حذف دائم/i').count(), 0, 'no hard delete on the screen');
  assert.deepEqual(page.errors, []);
});

test('preview: the public templates render the saved story; language + phone width switch; links do nothing', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, LENA, null);
  await go(page, '#/articles/d7', '.ed-body');
  await page.click('[data-action="ed-preview"]');
  await page.waitForSelector('#pv-frame');
  const frame = () => page.frame({ url: /preview\.html/ });
  await page.waitForFunction(() => document.querySelector('#pv-frame')?.contentDocument?.querySelector('h1.article__title'));
  const fa = await frame().evaluate(() => ({ dir: document.documentElement.dir, h1: document.querySelector('h1.article__title').textContent, kp: document.querySelectorAll('.key-points li').length, css: [...document.styleSheets].some((s) => /preview\/site\/assets\/css\/main\.css/.test(s.href || '')) }));
  assert.equal(fa.dir, 'rtl'); assert.match(fa.h1, /مونیخ/); assert.equal(fa.kp, 3); assert.ok(fa.css, 'public stylesheet');
  await page.click('.seg a[href*="lang=de"]');
  await page.waitForFunction(() => document.querySelector('#pv-frame')?.src.endsWith('/de') && document.querySelector('#pv-frame').contentDocument?.documentElement?.lang === 'de');
  assert.equal(await frame().evaluate(() => document.documentElement.dir), 'ltr');
  await page.click('.seg a[href*="device=mobile"]');
  await page.waitForSelector('.pv__frame--mobile');
  assert.ok((await page.locator('#pv-frame').boundingBox()).width <= 392);
  const before = frame().url();
  await frame().click('a.tag');
  assert.equal(frame().url(), before, 'links inside the preview do not navigate');
  assert.deepEqual(page.errors, []);
});
