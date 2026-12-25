// Boot + hash router + delegated events. Vanilla ES modules, no framework.
import { $, render, html } from './ui/dom.js';
import { t, fmtNum } from './i18n/index.js';
import { loadOverrides } from './config/feature-flags.js';
import { state, can, roleName, initLang, changeLang, loadSession, clearSession } from './state.js';
import { api } from './api/index.js';
import { shell } from './ui/shell.js';
import { toast, announce, dismissHint } from './ui/components.js';
import { renderLogin, validateLogin, showLoginErrors } from './screens/login.js';
import * as dashboard from './screens/dashboard.js';
import * as settings from './screens/settings.js';
import { renderPlaceholder } from './screens/placeholder.js';
import * as articles from './screens/articles.js';
import * as articleNew from './screens/article-new.js';
import * as articleEdit from './screens/article-edit.js';
import * as workflow from './screens/article-workflow.js';
import * as corrections from './screens/article-corrections.js';
import * as languages from './screens/article-languages.js';
import * as breaking from './screens/article-breaking.js';
import * as media from './screens/media.js';
import * as sections from './screens/sections.js';
import * as users from './screens/users.js';
import * as preview from './screens/article-preview.js';
import { purgeRecovery } from './editor/recovery.js';
import { APP_CONFIG } from './config/app-config.js';

const root = $('#app');

// route table: pattern -> { nav, perm, screen }
const ROUTES = [
  { re: /^\/?$/, redirect: '/dashboard' },
  { re: /^\/dashboard$/, nav: 'dashboard', perm: null, screen: dashboard },
  { re: /^\/articles\/new$/, nav: 'articles', perm: 'article.create', screen: articleNew },
  { re: /^\/articles\/([\w-]+)\/preview$/, nav: 'articles', perm: null, screen: preview, params: (m, query) => ({ id: m[1], query }) },
  { re: /^\/articles\/([\w-]+)\/lang\/(en|de)$/, nav: 'articles', perm: null, screen: languages, params: (m) => ({ id: m[1], lang: m[2] }) },
  { re: /^\/articles\/([\w-]+)$/, nav: 'articles', perm: null, screen: articleEdit, params: (m) => ({ id: m[1] }) },
  { re: /^\/articles$/, nav: 'articles', perm: null, screen: articles, params: (m, query) => ({ query }) },
  { re: /^\/media$/, nav: 'media', perm: null, screen: media, params: (m, query) => ({ query }) },
  { re: /^\/sections(?:\/(types|places))?$/, nav: 'sections', perm: ['article.read', 'category.manage', 'contenttype.manage', 'location.manage'], screen: sections, params: (m) => ({ sub: m[1] }) },
  { re: /^\/users\/roles$/, nav: 'users', perm: 'role.manage', screen: users, params: (m, query) => ({ sub: 'roles', query }) },
  { re: /^\/users\/grants$/, nav: 'users', perm: 'user.manage', screen: users, params: (m, query) => ({ sub: 'grants', query }) },
  { re: /^\/users\/([\w-]+)$/, nav: 'users', perm: 'user.manage', screen: users, params: (m) => ({ sub: 'profile', id: m[1] }) },
  { re: /^\/users$/, nav: 'users', perm: ['user.manage', 'role.manage'], screen: users, params: (m, query) => ({ query }) },
  { re: /^\/settings(?:\/(audit))?$/, nav: 'settings', perm: ['auditlog.view', 'role.manage'], screen: settings, params: (m, query) => ({ sub: m[1], query }) },
];

let loginNotice = null;
let loginProblem = null; // why the identity provider's answer was refused
let cleanup = null; // returned by a screen's render(); runs before the next route (editor: stop autosave, flush)
let current = null; // screen module on display (sign-out asks it to flush unsaved text first)

async function route() {
  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;
  current = null;
  const [rawPath, query = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
  const path = rawPath || '/';
  if (path === '/login' || !state.me) {
    if (!state.me) await loadSession().catch((e) => { loginProblem = t(errorKey(e?.problem?.code)); console.error(e); }); // for example: the server cannot be reached
    if (!state.me) {
      if (path !== '/login') { history.replaceState(null, '', '#/login'); }
      document.title = t('app.title', { page: t('login.title') });
      renderLogin(root, { notice: loginNotice, problem: loginProblem });
      loginNotice = loginProblem = null;
      return;
    }
    if (path === '/login') { location.hash = '#/dashboard'; return; }
  }
  const r = ROUTES.map((x) => ({ x, m: path.match(x.re) })).find((o) => o.m);
  if (r?.x.redirect) { location.hash = '#' + r.x.redirect; return; }

  render(root, shell(r?.x.nav));
  const main = $('#main');
  if (!r) return notFound(main);
  if (!can(r.x.perm)) return notFound(main, 'err.forbidden'); // each person sees only the screens their permissions allow (UX; the server decides)
  const pageTitle = r.x.placeholder ? t(r.x.placeholder.key) : r.x.screen.title();
  document.title = t('app.title', { page: pageTitle });
  try {
    if (r.x.placeholder) renderPlaceholder(main, { titleText: pageTitle, phase: r.x.placeholder.phase });
    else {
      const done = await r.x.screen.render(main, r.x.params ? r.x.params(r.m, query) : {});
      // A newer route may have started while this one awaited data: stop this screen's timers at once.
      if (main.isConnected) { cleanup = done; current = r.x.screen; } else if (typeof done === 'function') done();
    }
  } catch (e) {
    handleError(e, main);
  }
  focusHeading(main);
}

function notFound(main, key = 'err.not_found') {
  render(main, html`<div class="page-head"><h1 tabindex="-1">${t(key)}</h1></div><p><a href="#/dashboard">${t('placeholder.back')}</a></p>`);
  focusHeading(main);
}

/** The message of a problem code; the general one where a code has none. */
function errorKey(code) {
  const key = `err.${code}`;
  return t(key) === key ? 'err.generic' : key;
}

function handleError(e, main) {
  if (e?.status === 401) { endSession('login.expired'); return; }
  render(main, html`<p class="notice notice--error" role="alert">${t(errorKey(e?.problem?.code))}</p>`);
  console.error(e);
}

function focusHeading(main) {
  const h = main && main.querySelector('h1');
  if (h) h.focus({ preventScroll: false });
}

/** Session ended by the server (401): no save is possible any more; recovery copies stay for the next sign-in. */
function endSession(noticeKey) {
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null; current = null;
  clearSession(); loginNotice = t(noticeKey); toLogin();
}
/** One login render, so the notice is not consumed by a second route() from the hashchange. */
function toLogin() { if (location.hash === '#/login') route(); else location.hash = '#/login'; }

/** Sign out (button, role switch, idle timer). Open editors save first. If that fails, a manual sign-out stops and
 *  says why; the idle sign-out goes ahead but keeps the recovery copy, because losing text is worse. Otherwise the
 *  user's recovery copies are deleted: newsroom computers are shared. Returns false when it stopped. */
async function signOut({ noticeKey = 'login.signedOut', idle = false, then = null } = {}) {
  const uid = state.me?.id;
  const saved = typeof current?.flush === 'function' ? await current.flush().catch(() => false) : true;
  if (!saved && !idle) { toast(t('logout.unsaved'), 'info'); return false; }
  try { await api.logout(); } catch { /* the session may already be gone */ }
  if (saved) purgeRecovery(localStorage, uid);
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null; current = null;
  clearSession();
  if (then) { await then(); return true; }
  loginNotice = t(noticeKey, { n: fmtNum(APP_CONFIG.idleMinutes) }); toLogin();
  return true;
}

// Idle sign-out for shared newsroom computers. The server ends a session after 40 minutes without a request, so somebody
// who works without saving (a long correction, reading) is reported there at least every five minutes.
let lastActive = Date.now(), lastReported = Date.now();
for (const ev of ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart']) document.addEventListener(ev, () => { lastActive = Date.now(); }, { capture: true, passive: true });
setInterval(() => {
  if (state.me && Date.now() - lastActive > APP_CONFIG.idleMinutes * 60000) { lastActive = Date.now(); signOut({ noticeKey: 'login.idle', idle: true }); }
  else if (state.me && api.kind === 'http' && lastActive > lastReported && Date.now() - lastReported > 4 * 60000) {
    lastReported = Date.now();
    api.getMe().catch((e) => { if (e.status === 401) endSession('login.expired'); }); // offline: the next save says so
  }
}, 30000);

// Last line of defence: an error nobody caught must not fail silently (or leave a half-signed-in screen).
window.addEventListener('unhandledrejection', (ev) => {
  const e = ev.reason;
  if (e?.status === 401) { ev.preventDefault(); endSession('login.expired'); return; }
  toast(t(errorKey(e?.problem?.code)), 'info');
  console.error(e);
});

async function signIn(email, password) {
  await api.login({ username: email, password });
  await loadSession();
}

// ---------- delegated events ----------
document.addEventListener('click', async (ev) => {
  const nc = ev.target.closest('[aria-disabled="true"]');
  if (nc) { ev.preventDefault(); const tip = nc.parentElement?.querySelector('.nc__tip'); if (tip) announce(tip.textContent); return; }
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  if (a === 'ui-lang') { changeLang(el.dataset.lang); route(); }
  else if (a === 'logout') await signOut();
  else if (a === 'demo-login') { await signIn(el.dataset.email, 'demo'); location.hash = '#/dashboard'; route(); }
  else if (a === 'dismiss-hint') { dismissHint(el.dataset.hintId); el.closest('.hint')?.remove(); focusHeading($('#main')); }
  else if (a === 'toggle-menu') {
    const open = el.getAttribute('aria-expanded') !== 'true';
    el.setAttribute('aria-expanded', String(open));
    $('#sidenav')?.classList.toggle('is-open', open);
  }
  else if (a === 'reset-demo') { await api.resetDemoData(); await loadSession(); toast(t('proto.resetDone'), 'success'); route(); }
  else if (a === 'audit-page') { ev.preventDefault(); settings.auditPage(el.dataset.page); }
  else if (a === 'skip') { ev.preventDefault(); $('#main')?.focus(); }
  else if (a === 'focus-field') { ev.preventDefault(); const target = $(el.getAttribute('href')); (target?.querySelector?.('[contenteditable]') || target)?.focus(); }
  // articles list
  else if (a === 'articles-page') { ev.preventDefault(); articles.goPage(el.dataset.page); }
  else if (a === 'move-section') articles.openMove(el.dataset.id);
  // editor
  else if (a === 'ed-save') articleEdit.save();
  else if (a === 'ed-preview') articleEdit.openPreview();
  else if (a === 'tr-preview') languages.openPreview();
  else if (a === 'ed-pick-lead') articleEdit.pickLead();
  else if (a === 'ed-remove-lead') articleEdit.removeLead();
  else if (a === 'ed-show-conf') await articleEdit.showConfidential();
  else if (a === 'corr-show-conf') await corrections.showConfidential();
  else if (a === 'ed-add-conf') articleEdit.addConfidential();
  else if (a === 'ed-remove-conf') articleEdit.removeConfidential(el.dataset.index);
  else if (a === 'ed-restore') articleEdit.restoreRecovery();
  else if (a === 'ed-discard') articleEdit.discardRecovery();
  // workflow (phase 3)
  else if (a === 'wf-action') workflow.runAction(el.dataset.wf);
  else if (a === 'ed-correct') articleEdit.saveCorrection();
  else if (a === 'corr-view') corrections.openReview(el.dataset);
  else if (a === 'corr-continue') await (languages.isActive() ? languages : articleEdit).continueCorrection(el.dataset.correction);
  else if (a === 'ver-view') workflow.viewVersion(el.dataset.id);
  // media, sections, users (phase 5)
  else if (a === 'med-open') media.openDetails(el.dataset.id);
  else if (a === 'med-upload') media.openUpload();
  else if (a === 'med-page') { ev.preventDefault(); media.goPage(el.dataset.page); }
  else if (a === 'med-focus') { ev.preventDefault(); media.focusField(`#${el.closest('dialog').id}`, el.dataset.key); }
  else if (a === 'sec-toggle') sections.openToggle(el.dataset.id, 'cat');
  // categories + content types (v0.8.0)
  else if (a === 'ct-toggle') sections.openToggle(el.dataset.id, 'ct');
  else if (a === 'cat-new') sections.openDialog('cat');
  else if (a === 'cat-sub') sections.openDialog('cat', null, { parentId: el.dataset.id });
  else if (a === 'cat-edit') sections.openDialog('cat', el.dataset.id);
  else if (a === 'ct-new') sections.openDialog('ct');
  else if (a === 'ct-edit') sections.openDialog('ct', el.dataset.id);
  // locations (v0.9.0)
  else if (a === 'pl-toggle') sections.openToggle(el.dataset.id, 'pl');
  else if (a === 'pl-new') sections.openDialog('pl');
  else if (a === 'pl-edit') sections.openDialog('pl', el.dataset.id);
  else if (a === 'cat-move' || a === 'ct-move' || a === 'pl-move') sections.move(a.slice(0, a.indexOf('-')), el.dataset.id, el.dataset.dir);
  // users and roles (v0.10.0)
  else if (a === 'usr-new') users.openDialog();
  else if (a === 'usr-state') users.openState();
  else if (a === 'grant-remove') users.openRevoke(el.dataset.id);
  else if (a === 'role-new') users.openRole();
  else if (a === 'role-edit') users.openRole(el.dataset.id);
  else if (a === 'role-toggle') users.openRoleToggle(el.dataset.id);
  // breaking lane (phase 5)
  else if (a === 'brk-save') breaking.saveBreaking();
  else if (a === 'brk-confirm') breaking.openDialog('confirm');
  else if (a === 'brk-withdraw') breaking.openDialog('withdraw');
  // language versions (phase 4)
  else if (a === 'tr-save') languages.save();
  else if (a === 'tr-action') languages.runAction(el.dataset.tr);
  else if (a === 'tr-correct') languages.openCorrection();
  else if (a === 'tr-restore') languages.restoreRecovery();
  else if (a === 'tr-discard') languages.discardRecovery();
});
// toolbar buttons (mousedown would steal the selection; click keeps it because TipTap refocuses)
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-tb]');
  if (b && !b.disabled) articleEdit.runTool(b.dataset.tb);
  const tb = ev.target.closest('[data-tr-tb]');
  if (tb && !tb.disabled) languages.runTool(tb.dataset.trTb);
});

document.addEventListener('change', (ev) => {
  const perm = ev.target.closest('input[data-perm]'); // profile: "Direct permissions" checklist
  if (perm) users.togglePermission(perm);
});

document.addEventListener('change', async (ev) => {
  const el = ev.target.closest('[data-action="role-switch"]');
  if (!el) return;
  const target = el.value;
  const ok = await signOut({ then: () => signIn(target, 'demo') });
  if (!ok) { el.value = [...el.options].find((o) => o.defaultSelected)?.value ?? el.value; return; } // unsaved text: stay
  const name = el.selectedOptions[0].textContent.trim();
  toast(t('proto.switched', { role: roleName(state.me.roleId), name: name.split('·')[1]?.trim() || '' }), 'info');
  route();
});

document.addEventListener('submit', async (ev) => {
  const f = ev.target.closest('form');
  const kind = f?.dataset.form;
  if (f?.closest('#media-dialog')) { ev.preventDefault(); articleEdit.pickMedia(ev.submitter?.value || ''); return; }
  if (kind === 'article-filters') { ev.preventDefault(); articles.applyFilters(f); return; }
  if (kind === 'move-section') { ev.preventDefault(); articles.submitMove(f, ev.submitter); return; }
  if (kind === 'new-article') { ev.preventDefault(); articleNew.submitNew(f); return; }
  if (kind === 'ed-link') { ev.preventDefault(); articleEdit.submitLink(f, ev.submitter); return; }
  if (kind === 'audit-filters') { ev.preventDefault(); settings.applyAuditFilters(f); return; }
  if (kind === 'wf') { ev.preventDefault(); workflow.submitDialog(f, ev.submitter); return; }
  if (kind === 'correction') { ev.preventDefault(); workflow.submitCorrection(f, ev.submitter); return; }
  if (kind === 'corr-view') { ev.preventDefault(); corrections.submitReview(f, ev.submitter); return; }
  if (kind === 'version') { ev.preventDefault(); workflow.submitVersion(f, ev.submitter); return; }
  if (kind === 'med-filters') { ev.preventDefault(); media.applyFilters(f); return; }
  if (kind === 'med') { ev.preventDefault(); media.submitDetails(f, ev.submitter); return; }
  if (kind === 'med-up') { ev.preventDefault(); media.submitUpload(f, ev.submitter); return; }
  if (kind === 'sec-toggle') { ev.preventDefault(); sections.submitToggle(f, ev.submitter); return; }
  if (kind === 'tax') { ev.preventDefault(); sections.submitDialog(f, ev.submitter); return; }
  if (kind === 'usr-filters') { ev.preventDefault(); users.applyFilters(f); return; }
  if (kind === 'usr') { ev.preventDefault(); users.submitDialog(f, ev.submitter); return; }
  if (kind === 'usr-account') { ev.preventDefault(); users.submitAccount(f); return; }
  if (kind === 'usr-role') { ev.preventDefault(); users.submitRole(f); return; }
  if (kind === 'usr-state') { ev.preventDefault(); users.submitState(f, ev.submitter); return; }
  if (kind === 'grant') { ev.preventDefault(); users.submitGrant(f, ev.submitter); return; }
  if (kind === 'revoke') { ev.preventDefault(); users.submitRevoke(f, ev.submitter); return; }
  if (kind === 'grant-filters') { ev.preventDefault(); users.applyGrantFilters(f); return; }
  if (kind === 'role') { ev.preventDefault(); users.submitRoleDialog(f, ev.submitter); return; }
  if (kind === 'role-confirm') { ev.preventDefault(); users.submitRoleConfirm(f, ev.submitter); return; }
  if (kind === 'role-toggle') { ev.preventDefault(); users.submitRoleToggle(f, ev.submitter); return; }
  if (kind === 'brk') { ev.preventDefault(); breaking.submitDialog(f, ev.submitter); return; }
  if (kind === 'tr') { ev.preventDefault(); languages.submitDialog(f, ev.submitter); return; }
  if (kind === 'tr-correction') { ev.preventDefault(); languages.submitCorrection(f, ev.submitter); return; }
  const form = ev.target.closest('[data-form="login"]');
  if (!form) return;
  ev.preventDefault();
  const { values, errors } = validateLogin(form);
  showLoginErrors(form, errors);
  if (Object.keys(errors).length) return;
  const btn = form.querySelector('button[type="submit"]');
  if (btn?.getAttribute('aria-busy') === 'true') return; // no double submit
  btn?.setAttribute('aria-busy', 'true');
  try {
    await signIn(values.username, values.password);
    location.hash = '#/dashboard';
    route();
  } catch (e) {
    showLoginErrors(form, { form: errorKey(e?.problem?.code) });
  } finally { btn?.removeAttribute('aria-busy'); }
});

// Tooltips: Escape hides an open "Not connected yet" tooltip (WCAG 1.4.13 dismissible).
document.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  const nc = document.activeElement?.closest('.nc');
  if (nc) nc.classList.add('nc--dismissed');
  const nav = $('#sidenav.is-open');
  if (nav) { nav.classList.remove('is-open'); $('[data-action="toggle-menu"]')?.setAttribute('aria-expanded', 'false'); $('[data-action="toggle-menu"]')?.focus(); }
});
document.addEventListener('focusout', (ev) => ev.target.closest?.('.nc')?.classList.remove('nc--dismissed'));
document.addEventListener('mouseout', (ev) => { const nc = ev.target.closest?.('.nc'); if (nc && !nc.contains(ev.relatedTarget)) nc.classList.remove('nc--dismissed'); });

window.addEventListener('hashchange', route);

initLang();
if (APP_CONFIG.apiMode === 'mock') loadOverrides(localStorage); // dev overrides never apply against a real API
const refused = new URLSearchParams(location.search).get('signin'); // back from the identity provider without a session
if (refused) {
  loginProblem = t(errorKey(refused === 'invalid_credentials' ? 'not_invited' : refused));
  history.replaceState(null, '', location.pathname + location.hash);
}
route();
