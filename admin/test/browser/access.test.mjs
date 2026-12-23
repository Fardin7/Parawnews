// Browser tests for v0.10.0 (addendum v4): invite-only users, roles from the fixed permission list, direct grants with
// reasons and expiry, effective permissions, the direct grants report, the demo journalist in the role switcher, the
// Microsoft sign-in button "Not connected yet". Run: npm run build && npm run test:browser
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, start, signIn } from './harness.mjs';

const skip = loadPlaywright() ? false : 'Playwright not installed (see README: browser tests)';
const NEDA = 'neda@paranews.example', KIAN = 'kian@paranews.example', ADMIN = 'admin@paranews.example';
let env;
before(async () => { if (!skip) env = await start(); });
after(async () => { await env?.close(); });
const go = async (page, route, sel = '#main h1') => { await page.goto(env.base + '#/dashboard'); await page.waitForSelector('#main h1'); await page.goto(env.base + route); await page.waitForSelector(sel); };
const db = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')));

test('login: invite-only text, Microsoft sign-in disabled and "Not connected yet", 2FA note', { skip }, async () => {
  const page = await env.page();
  await page.goto(env.base + '#/login');
  await page.waitForSelector('[data-form="login"]');
  const btn = page.locator('[data-nc="externalSignIn"] button');
  assert.equal(await btn.getAttribute('aria-disabled'), 'true');
  assert.match(await btn.textContent(), /Microsoft/);
  assert.ok(await page.locator('[data-nc="externalSignIn"] .nc__badge').count());
  assert.ok(await page.locator('.login__invite').isVisible());
  assert.equal(await page.locator('[data-nc="twoFactorAuth"]').count(), 1);
  assert.equal(await page.locator('text=/register|sign up|ثبت‌نام/i').count(), 0, 'no self-registration');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('invite a user: appears as "Invited", email stored lowercase; the account signs in and becomes active', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ADMIN, null);
  await go(page, '#/users', '[data-user]');
  assert.equal(await page.locator('[data-user]').count(), 7);
  await page.click('[data-action="usr-new"]');
  await page.click('#usr-dialog button[value="ok"]');
  assert.ok(await page.isVisible('#usr-dialog .error-summary'));
  await page.fill('#usr-email', 'Sara@Paranews.Example');
  await page.fill('#usr-n-fa', 'سارا (نمونه)'); await page.fill('#usr-n-en', 'Sara (sample)');
  await page.selectOption('#usr-role', 'editor');
  assert.equal(await page.locator('#usr-dialog [data-nc="emailNotifications"]').count(), 1, 'invitation email is visibly not connected');
  await page.click('#usr-dialog button[value="ok"]');
  await page.waitForSelector('#pf-role');
  const sara = (await db(page)).users.find((u) => u.email === 'sara@paranews.example');
  assert.equal(sara.status, 'invited');
  await go(page, '#/users?status=invited', '[data-user]');
  assert.equal(await page.locator('[data-user] .badge--in_review').count(), 1);
  await page.click('[data-action="logout"]');
  await page.waitForSelector('[data-form="login"]');
  await page.fill('#login-email', 'sara@paranews.example'); await page.fill('#login-password', 'x');
  await page.click('[data-form="login"] button[type="submit"]');
  await page.waitForSelector('#sidenav', { state: 'attached' });
  assert.equal((await db(page)).users.find((u) => u.id === sara.id).status, 'active');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('direct permission: reason required, expiry, shown apart from role permissions; removal needs a reason; audit has who/why', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ADMIN, null);
  await go(page, '#/users/a1', 'input[data-perm]');
  assert.equal(await page.isDisabled('input[data-perm="article.create"]'), true, 'role permission: pre-ticked and locked');
  assert.equal(await page.isChecked('input[data-perm="article.create"]'), true);
  for (const c of ['user.manage', 'role.manage', 'article.delete.hard']) assert.equal(await page.isDisabled(`input[data-perm="${c}"]`), true, c);
  assert.ok(await page.getAttribute('input[data-perm="user.manage"]', 'aria-describedby'), 'dangerous: explained');
  await page.check('input[data-perm="auditlog.view"]');
  await page.waitForSelector('#grant-dialog[open]');
  await page.click('#grant-dialog button[value="ok"]');
  assert.ok(await page.isVisible('#grant-dialog .error-summary'), 'reason required');
  await page.fill('#gr-reason', 'Fact-check week');
  const d = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  await page.fill('#gr-exp', d);
  await page.click('#grant-dialog button[value="ok"]');
  await page.waitForSelector('[data-grant] .badge--approved');
  const g = (await db(page)).grants.find((x) => x.userId === 'a1' && x.permissionCode === 'auditlog.view');
  assert.equal(g.reason, 'Fact-check week'); assert.ok(g.expiresAt.startsWith(d) || g.expiresAt > d);
  const eff = await page.locator('#pf-eff-h ~ .perm-groups li').allTextContents();
  assert.ok(eff.some((x) => /until|تا/.test(x)), 'effective view marks the direct one with its end date');
  await page.uncheck('input[data-perm="auditlog.view"]');
  await page.waitForSelector('#revoke-dialog[open]');
  await page.fill('#rv-reason', 'Fact-check finished');
  await page.click('#revoke-dialog button[value="ok"]');
  await page.waitForSelector('[data-grant].is-inactive');
  await go(page, '#/settings/audit?action=permission', '#main table');
  const rows = await page.locator('#main tbody tr').allTextContents();
  assert.ok(rows[0].includes('Fact-check finished') && rows[1].includes('Fact-check week'));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('roles: create from the fixed list (dangerous locked), edit shows "This changes permissions for N users", deactivate blocked while in use', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ADMIN, null);
  await go(page, '#/users/roles', '[data-role]');
  assert.equal(await page.locator('[data-role]').count(), 4);
  await page.click('[data-action="role-new"]');
  assert.equal(await page.isDisabled('#role-dialog input[value="user.manage"]'), true);
  await page.fill('#rl-n-fa', 'میز عکس'); await page.fill('#rl-n-en', 'Photo desk'); await page.fill('#rl-n-de', 'Bildredaktion');
  await page.check('#role-dialog input[value="media.manage"]');
  await page.click('#role-dialog button[value="ok"]');
  await page.waitForSelector('[data-role="photo-desk"]');
  await page.click('[data-role="reporter"] [data-action="role-edit"]');
  await page.check('#role-dialog input[value="auditlog.view"]');
  await page.click('#role-dialog button[value="ok"]');
  await page.waitForSelector('#role-confirm[open]');
  assert.match(await page.textContent('#role-confirm'), /[3۳]/);
  await page.fill('#rc-reason', 'Reporters check corrections');
  await page.click('#role-confirm button[value="ok"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('pn.admin.db.v1')).roles.find((r) => r.id === 'reporter').permissionCodes.includes('auditlog.view'));
  await page.click('[data-role="reporter"] [data-action="role-toggle"]');
  assert.equal(await page.isDisabled('#role-toggle button[value="ok"]'), true, 'a role with users cannot be deactivated');
  assert.equal(await page.locator('[data-role="admin"] [data-action="role-toggle"]').count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('role switcher: the demo journalist with one direct permission sees one more action than a normal journalist', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, NEDA, '#/media');
  await page.waitForSelector('[data-action="med-open"]');
  await page.click('[data-action="med-open"]');
  await page.waitForSelector('#media-details[open], dialog[open]');
  const nedaArchive = await page.locator('dialog[open] button[value="archive"], dialog[open] [data-archive]').count();
  const options = await page.locator('[data-action="role-switch"] option').allTextContents();
  assert.ok(options.some((o) => /\+1/.test(o) && /Kian|کیان/.test(o)), 'demo journalist listed with +1 direct');
  await page.keyboard.press('Escape');
  await page.selectOption('[data-action="role-switch"]', KIAN);
  await page.waitForFunction(() => /Kian|کیان/.test(document.querySelector('.who__name')?.textContent || ''));
  await page.goto(env.base + '#/media');
  await page.waitForSelector('[data-action="med-open"]');
  await page.click('[data-action="med-open"]');
  await page.waitForSelector('dialog[open]');
  const kianArchive = await page.locator('dialog[open] button[value="archive"], dialog[open] [data-archive]').count();
  assert.equal(nedaArchive, 0);
  assert.equal(kianArchive, 1, 'Kian has the archive action');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('direct grants report lists everyone with direct permissions; only administrators reach Users and roles', { skip }, async () => {
  const page = await env.page();
  await signIn(env, page, ADMIN, '#/users/grants');
  await page.waitForSelector('[data-grant]');
  const txt = await page.locator('[data-grant]').allTextContents();
  assert.equal(txt.length, 2);
  assert.ok(txt.some((x) => /Kian|کیان/.test(x)) && txt.some((x) => /Arash|آرش/.test(x)));
  await page.click('[data-action="logout"]');
  await signIn(env, page, 'maria@paranews.example', '#/users/grants');
  await page.waitForSelector('#main h1');
  assert.equal(await page.locator('[data-grant]').count(), 0);
  assert.equal(await page.locator('#sidenav a[href="#/users"]').count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
