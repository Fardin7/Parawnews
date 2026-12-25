// Phase 6: repeatable accessibility sweep (axe-core, WCAG 2.0/2.1/2.2 A + AA + best practice) over every screen and
// dialog, Persian and English, phone (360 px) and desktop (1366 px), plus "no sideways scroll" and keyboard-only use.
// axe-core is resolved like Playwright (global install / NODE_PATH); without it the sweep is skipped.
// Results feed docs/ACCESSIBILITY.md. Run: npm run build && npm run test:browser
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadPlaywright, start, signIn } from './harness.mjs';

let AXE = null;
try { AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* skipped */ }
const skip = !loadPlaywright() ? 'Playwright not installed' : !AXE ? 'axe-core not installed (npm i -g axe-core)' : false;
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });

// [route, optional selector to click that opens a dialog]
const PLAN = {
  'neda@paranews.example': [['#/dashboard'], ['#/articles'], ['#/articles/new'], ['#/articles/d1'], ['#/articles/d1', '[data-action="ed-pick-lead"]'],
    ['#/articles/d1', '[data-tb="link"]'], ['#/media'], ['#/media', '[data-action="med-upload"]'], ['#/articles/d1/preview?lang=fa&device=mobile'], ['#/users']],
  'lena@paranews.example': [['#/dashboard'], ['#/articles?status=in_review'], ['#/articles', '[data-action="move-section"]'], ['#/articles/d2'], ['#/articles/d2', '[data-action="ed-show-conf"]'],
    ['#/articles/d2', '[data-wf="send_back"]'], ['#/articles/d7', '[data-wf="schedule"]'], ['#/articles/d7', '[data-wf="publish"]'], ['#/articles/c1'],
    ['#/articles/c1', '[data-wf="unpublish"]'], ['#/articles/c1', '[data-action="ver-view"]'], ['#/articles/d2/lang/en'], ['#/articles/d7/lang/de'],
    ['#/articles/d7/lang/de', '[data-tr="approve"]'], ['#/settings'], ['#/settings/audit'], ['#/sections/types'], ['#/sections/places']],
  'maria@paranews.example': [['#/dashboard'], ['#/articles/d4'], ['#/articles/d4', '[data-action="brk-confirm"]'], ['#/sections'], ['#/media', '[data-action="med-open"]'],
    ['#/articles/c1/preview?lang=en'], ['#/sections', '[data-action="cat-new"]'], ['#/sections', '[data-action="cat-sub"]'], ['#/sections', '[data-action="cat-edit"]'],
    ['#/sections/types'], ['#/sections/types', '[data-action="ct-new"]'], ['#/sections/types', '[data-action="ct-toggle"]'],
    ['#/sections/places'], ['#/sections/places', '[data-action="pl-new"]'], ['#/sections/places', '[data-action="pl-edit"]'], ['#/sections/places', '[data-action="pl-toggle"]']],
  'admin@paranews.example': [['#/users'], ['#/users', '[data-action="usr-new"]'], ['#/users/a1'], ['#/users/a1', '[data-action="usr-state"]'],
    ['#/users/a1', 'input[data-perm="auditlog.view"]'], ['#/users/u-kian', '[data-action="grant-remove"]'], ['#/users/roles'], ['#/users/roles', '[data-action="role-new"]'],
    ['#/users/roles', '[data-action="role-edit"]'], ['#/users/roles', '[data-action="role-toggle"]'], ['#/users/grants'], ['#/sections', '[data-action="sec-toggle"]'], ['#/settings']],
  'kian@paranews.example': [['#/media'], ['#/media', '[data-action="med-open"]']],
};
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

async function check(page, label, out) {
  await page.addScriptTag({ content: AXE });
  const v = await page.evaluate(async (tags) => (await window.axe.run(document, { runOnly: tags })).violations
    .map((x) => `${x.id} (${x.nodes.length}): ${x.nodes[0].target.join(' ')}`), TAGS);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (v.length) out.push(`${label}: ${v.join(' ; ')}`);
  if (overflow > 0) out.push(`${label}: page scrolls sideways by ${overflow}px`);
}

for (const lang of ['fa', 'en']) for (const width of [360, 1366]) {
  test(`axe: every screen and dialog, ${lang}, ${width}px`, { skip, timeout: 600000 }, async () => {
    const out = [];
    let views = 0;
    // The login screen first (signed out).
    const ctx0 = await env.browser.newContext({ viewport: { width, height: 900 }, bypassCSP: true }); // CSP bypass only to inject axe
    const p0 = await ctx0.newPage();
    await p0.goto(env.base + '#/login'); await p0.evaluate((l) => localStorage.setItem('pn.admin.uiLang', l), lang); await p0.reload();
    await p0.waitForSelector('[data-form="login"]');
    await check(p0, `${lang} ${width} login`, out); views++;
    await ctx0.close();
    // A live story with an open correction: the author's view, then the approver's before/after dialog.
    {
      const ctx = await env.browser.newContext({ viewport: { width, height: 900 }, bypassCSP: true });
      const page = await ctx.newPage();
      await page.goto(env.base + '#/login'); await page.evaluate((l) => localStorage.setItem('pn.admin.uiLang', l), lang); await page.reload();
      await signIn(env, page, 'lena@paranews.example', null);
      await page.goto(env.base + '#/articles/c1'); await page.waitForSelector('.ed-body');
      await page.fill('#ed-headline', 'عنوان اصلاح‌شده برای آزمون');
      await page.click('[data-action="ed-correct"]'); await page.waitForSelector('#corr-dialog[open]');
      await check(page, `${lang} ${width} correction note`, out); views++;
      await page.fill('#corr-note-fa', 'عنوان اصلاح شد.'); await page.click('#corr-dialog button[value=ok]');
      await page.waitForSelector('#corr-notice');
      await check(page, `${lang} ${width} correction waiting`, out); views++;
      await page.click('[data-action="logout"]'); await page.waitForSelector('[data-form="login"]');
      await signIn(env, page, 'maria@paranews.example', null);
      await page.waitForSelector('.board'); await check(page, `${lang} ${width} dashboard with correction`, out); views++;
      await page.goto(env.base + '#/articles/c1'); await page.waitForSelector('.ed-body');
      await page.click('[data-action="corr-view"]'); await page.waitForSelector('#corr-view-dialog[open]');
      await check(page, `${lang} ${width} correction decision`, out); views++;
      await page.click('#corr-view-dialog button[value=approve]');
      await page.waitForSelector('#corr-notice', { state: 'detached' });
      await page.goto(env.base + '#/articles/c1/lang/en'); await page.waitForSelector('#tr-needs-check');
      await check(page, `${lang} ${width} language needs check`, out); views++;
      await ctx.close();
    }
    for (const [who, steps] of Object.entries(PLAN)) {
      const ctx = await env.browser.newContext({ viewport: { width, height: 900 }, bypassCSP: true });
      const page = await ctx.newPage();
      const errs = [];
      page.on('pageerror', (e) => errs.push(e.message));
      await page.goto(env.base + '#/login'); await page.evaluate((l) => localStorage.setItem('pn.admin.uiLang', l), lang); await page.reload();
      await signIn(env, page, who, null);
      for (const [route, open] of steps) {
        await page.goto(env.base + '#/dashboard'); await page.waitForSelector('#main h1');
        await page.goto(env.base + route); await page.waitForSelector('#main h1');
        if (route.includes('/articles/') && !route.includes('preview')) await page.waitForSelector('.ed-body, #main .notice--error', { timeout: 10000 }).catch(() => {});
        if (route.includes('preview')) await page.waitForFunction(() => document.querySelector('#pv-frame')?.contentDocument?.documentElement?.lang, null, { timeout: 10000 }).catch(() => {});
        if (open) {
          if (open === '[data-tb="link"]') { await page.click('.ed-body > p'); await page.keyboard.press('Home'); await page.keyboard.down('Shift'); await page.keyboard.press('End'); await page.keyboard.up('Shift'); }
          await page.locator(open).first().click();
          await page.waitForSelector(open.includes('show-conf') ? '#conf-l-0' : 'dialog[open]');
        }
        await page.waitForTimeout(150);
        await check(page, `${lang} ${width} ${who.split('@')[0]} ${route} ${open || ''}`, out); views++;
        if (open) await page.keyboard.press('Escape');
      }
      if (errs.length) out.push(`${who}: page errors ${errs.join(' | ')}`);
      await ctx.close();
    }
    assert.ok(views >= 37, `checked ${views} views`);
    assert.deepEqual(out, []);
  });
}

test('keyboard only: sign in, move through the menu, open and close a dialog; focus is visible and returns', { skip }, async () => {
  const page = await env.page();
  await page.goto(env.base + '#/login');
  await page.waitForSelector('[data-form="login"]');
  // Skip link is the first stop.
  await page.keyboard.press('Tab');
  const first = await page.evaluate(() => document.activeElement?.className + ' ' + document.activeElement?.textContent);
  assert.match(first, /skip|پرش|Skip/i);
  // Sign in with a demo account using Tab + Enter only.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await page.evaluate(() => document.activeElement?.dataset?.email === 'lena@paranews.example')) break;
  }
  await page.keyboard.press('Enter');
  await page.waitForSelector('#sidenav');
  await page.waitForFunction(() => document.activeElement?.matches('#main h1'), null, { timeout: 5000 });
  // Every focus stop shows a visible outline.
  const noRing = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => { const el = document.activeElement; const s = getComputedStyle(el); return { ok: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 || s.boxShadow !== 'none', what: el.tagName + '.' + el.className }; });
    if (r.what.startsWith('BODY')) break; // end of the page: focus left for the browser UI
    if (!r.ok) noRing.push(r.what);
  }
  assert.deepEqual(noRing, [], 'every focus stop has a visible focus indicator');
  // Open the change-section dialog from the keyboard, close with Escape, focus returns to its button.
  await page.goto(env.base + '#/articles');
  await page.waitForSelector('[data-action="move-section"]');
  await page.focus('[data-action="move-section"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#move-dialog[open]');
  assert.ok(await page.evaluate(() => document.querySelector('#move-dialog').contains(document.activeElement)), 'focus moves into the dialog');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#move-dialog[open]'));
  assert.ok(await page.evaluate(() => document.activeElement?.matches('[data-action="move-section"]')), 'focus returns to the opener');
  await page.context().close();
});
