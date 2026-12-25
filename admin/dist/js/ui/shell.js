// App frame: skip link, top bar, left menu (max 6 items, per role), main, prototype tools bar.
import { html, icon, LOGO_MARK } from './dom.js';
import { t, getLang, UI_LANGS, nameOf } from '../i18n/index.js';
import { navFor } from '../config/permissions.js';
import { notConnected, notConnectedNote } from './components.js';
import { state, roleName } from '../state.js';
import { api } from '../api/index.js';

export function brand() {
  return html`<a class="brand" href="#/dashboard">${LOGO_MARK}<span class="brand__word"><span class="brand__name" translate="no" lang="en">ParawNews</span><span class="brand__sub">${t('app.name')}</span></span></a>`;
}

export function langSwitch() {
  return html`<div class="lang-switch" role="group" aria-label="${t('uiLang.label')}">${UI_LANGS.map((l) => html`<button type="button" class="lang-switch__btn" data-action="ui-lang" data-lang="${l}" lang="${l}" aria-label="${l === 'fa' ? 'فا فارسی' : 'EN English'}" aria-pressed="${l === getLang()}"><span class="lang-switch__full">${l === 'fa' ? 'فارسی' : 'English'}</span><span class="lang-switch__short" aria-hidden="true">${l === 'fa' ? 'فا' : 'EN'}</span></button>`)}</div>`;
}

/** Role switcher entries: the first account of every role (the signed-in one for their own role), plus every demo
 *  account that has direct permissions (v0.10.0: the demo journalist with one extra permission). */
export function switcherAccounts(accounts, me) {
  const plain = accounts.filter((a) => !a.directCount);
  const roles = [...new Set(plain.map((a) => a.roleId))];
  const out = roles.map((r) => plain.find((a) => a.id === me.id && a.roleId === r) || plain.find((a) => a.roleId === r));
  out.push(...accounts.filter((a) => a.directCount));
  if (!out.some((o) => o.id === me.id)) { const self = accounts.find((a) => a.id === me.id); if (self) out.push(self); }
  return out;
}

/** Only with the mock: the real API has no role switcher and no sample data to reset. */
function protoBar(me) {
  if (!api.demoAccounts) return '';
  const accounts = api.demoAccounts();
  const lang = getLang();
  const label = (a) => `${a.roleName?.[lang] || roleName(a.roleId)}${a.directCount ? ` ${t('proto.plusDirect', { n: a.directCount })}` : ''} · ${nameOf(a)}`;
  return html`<section class="proto-bar" aria-label="${t('proto.title')}">
  <strong>${t('proto.title')}</strong>
  <label class="proto-bar__role">${t('proto.role')}
    <select class="select select--sm" data-action="role-switch">
      ${switcherAccounts(accounts, me).map((a) => html`<option value="${a.email}" ${a.id === me.id ? html`selected` : ''}>${label(a)}</option>`)}
    </select>
  </label>
  ${notConnectedNote('serverPermissions', t('proto.permissions'))}
  <button type="button" class="btn btn--ghost btn--sm" data-action="reset-demo">${icon('history')}${t('proto.reset')}</button>
</section>`;
}

export function shell(active) {
  const me = state.me;
  return html`<a class="skip-link" href="#main" data-action="skip">${t('skip')}</a>
<div class="app">
  <header class="topbar">
    <button type="button" class="icon-btn menu-toggle" data-action="toggle-menu" aria-expanded="false" aria-controls="sidenav">${icon('menu')}<span class="vh">${t('menu')}</span></button>
    ${brand()}
    <div class="topbar__end">
      ${langSwitch()}
      ${notConnected('emailNotifications', t('notifications'), { iconName: 'bell' })}
      <div class="who"><span class="who__name">${nameOf(me)}</span><span class="who__role">${roleName(me.roleId)}</span></div>
      <button type="button" class="btn btn--ghost btn--sm" data-action="logout">${icon('logout', { dir: true })}<span>${t('logout')}</span></button>
    </div>
  </header>
  <nav class="sidenav" id="sidenav" aria-label="${t('nav.label')}">
    <ul>${navFor(me).map((n) => html`<li><a href="#/${n.id}" ${n.id === active ? html`aria-current="page"` : ''}>${icon(n.icon)}<span>${t(`nav.${n.id}`)}</span></a></li>`)}</ul>
  </nav>
  <main id="main" class="main" tabindex="-1"></main>
  ${protoBar(me)}
</div>`;
}
