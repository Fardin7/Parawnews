// Users and roles (v0.10.0, addendum v4; phase 5 had a single accounts list). One menu item, three tabs + a profile:
//   #/users           Users: list (role, status invited/active/deactivated, has direct permissions), filters, search,
//                     "Invite user" (email + names + role; invite-only, no self-registration, no delete).
//   #/users/<id>      Profile: account details, role (reason), deactivate/reactivate (reason), "From role" (locked),
//                     "Direct permissions" checklist (grant: reason + optional expiry; removal: reason), grant history,
//                     "Effective permissions" = role + direct.
//   #/users/roles     Roles: seed roles + own roles, permissions ticked from the FIXED list, user counts; editing
//                     permissions confirms "This changes permissions for N users"; activate/deactivate, never delete.
//   #/users/grants    Direct grants report for regular review.
// Rules live in domain/access.js + domain/accounts.js (the mock refuses the same input). Hiding a button here is a
// convenience only: the server is the real gatekeeper (server-side, not built yet).
import { html, icon, render, $, $$ } from '../ui/dom.js';
import { t, fmtDateTime, fmtDate, nameOf, fmtNum, getLang } from '../i18n/index.js';
import { PERMISSION_LIST, AREAS, AREA_NAMES, ADMIN_ROLE_ID, permissionOf, isDangerous, orderCodes } from '../config/permissions.js';
import { validateUserInput, checkAccountChange, checkAccountReason } from '../domain/accounts.js';
import { validateRoleInput, checkRoleDeactivate, roleChange, checkGrant, checkGrantRemoval, checkReason, expiryFromDate, isDeactivated, ACCESS_LIMITS } from '../domain/access.js';
import { slugify } from '../domain/taxonomy.js';
import { notConnected, notConnectedNote, toast, emptyState, hint } from '../ui/components.js';
import { can, state, person, roleName, loadSession } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('nav.users');
const LANGS = ['fa', 'en', 'de'];
const STATUSES = ['invited', 'active', 'deactivated'];
const GRANT_STATES = ['current', 'active', 'expired', 'removed', 'all'];

let users = [];
let roles = [];
let profile = null;   // { user, grants }
let pending = null;   // { kind, ... } for the open dialog

const errText = (e) => { const k = `err.${e?.problem?.code}`; return t(k) === k ? t('err.generic') : t(k); };
const permName = (code) => permissionOf(code)?.name?.[getLang()] || code;
const areaName = (a) => AREA_NAMES[a]?.[getLang()] || a;
const nameIn = (x) => x?.name?.[getLang()] || x?.name?.en || x?.id || '';
const refresh = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
const STATUS_BADGE = { invited: 'in_review', active: 'approved', deactivated: 'unpublished' };
const GRANT_BADGE = { active: 'approved', expired: 'draft', removed: 'unpublished' };
const statusBadge = (s) => html`<span class="badge badge--${STATUS_BADGE[s] || 'draft'}">${t(`acc.status.${s}`)}</span>`;
const grantBadge = (s) => html`<span class="badge badge--${GRANT_BADGE[s]}">${t(`acc.grant.${s}`)}</span>`;
const opt = (v, label, cur) => html`<option value="${v}" ${v === cur ? html`selected` : ''}>${label}</option>`;
const byArea = (codes) => AREAS.map((a) => ({ area: a, codes: PERMISSION_LIST.filter((p) => p.area === a && codes.includes(p.code)).map((p) => p.code) })).filter((g) => g.codes.length);

function tabs(active) {
  const items = [
    can('user.manage') && { id: 'users', href: '#/users', label: t('acc.tab.users') },
    can('role.manage') && { id: 'roles', href: '#/users/roles', label: t('acc.tab.roles') },
    can('user.manage') && { id: 'grants', href: '#/users/grants', label: t('acc.tab.grants') },
  ].filter(Boolean);
  return html`<nav class="tabs" aria-label="${t('acc.tabs')}"><ul>${items.map((i) => html`<li><a href="${i.href}" ${i.id === active ? html`aria-current="page"` : ''}>${i.label}</a></li>`)}</ul></nav>`;
}
const head = (sub) => html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.users')}</h1><p class="muted">${t(`acc.intro.${sub}`)}</p></div></div>`;
const serverNote = () => html`<p>${notConnectedNote('serverPermissions', t('acc.serverNote'))}</p>`;

function field(id, label, input, errKey, hintText) {
  return html`<div class="field" data-ufield="${errKey}"><label class="field__label" for="${id}">${label}</label>${hintText ? html`<p class="field__hint" id="${id}-hint">${hintText}</p>` : ''}${input}<p class="field__error" id="${id}-err" hidden></p></div>`;
}
const reasonField = (id, label = t('acc.reason'), required = true) => field(id, `${label}${required ? ` (${t('brk.required')})` : ''}`,
  html`<textarea class="textarea" id="${id}" name="reason" rows="3" maxlength="${ACCESS_LIMITS.reasonMax}" dir="auto" aria-describedby="${id}-hint ${id}-err"></textarea>`, 'reason', t('acc.reasonHint'));
const actions = (okLabel, okDisabled = false) => html`<div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok" ${okDisabled ? html`disabled` : ''}>${okLabel}</button>
  <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>`;

/** Field errors inside a dialog or form: message under each field + summary at the top, focus moves to the summary. */
function showErrors(scope, errors) {
  const box = scope.querySelector('.error-summary');
  scope.querySelectorAll('.field__error').forEach((e) => { e.hidden = true; });
  scope.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const keys = Object.keys(errors || {});
  if (!box) return;
  if (!keys.length) { box.hidden = true; return; }
  for (const k of keys) {
    const wrap = scope.querySelector(`[data-ufield="${k}"]`);
    const err = wrap?.querySelector('.field__error');
    if (err) { err.hidden = false; render(err, html`${icon('alert')}<span>${t(errors[k])}</span>`); wrap.querySelector('input,select,textarea')?.setAttribute('aria-invalid', 'true'); }
  }
  render(box, html`<h3>${t('err.summary')}</h3><ul>${keys.map((k) => html`<li>${t(errors[k])}</li>`)}</ul>`);
  box.hidden = false;
  box.focus();
}
/** API problem -> field errors (400) or a code shown in the summary (409). Returns true when handled. */
function showProblem(scope, e, fallbackField = 'form') {
  if (e?.problem?.errors) { showErrors(scope, e.problem.errors); return true; }
  if (e?.problem?.code && e.status === 409) { showErrors(scope, { [fallbackField]: `err.${e.problem.code}` }); return true; }
  return false;
}

// ================================================================ router entry
export async function render_(main, { sub = '', id = '', query = '' } = {}) {
  roles = await api.listRoles();
  if (!main.isConnected) return;
  if (sub === 'roles') return rolesView(main);
  if (sub === 'grants') return grantsView(main, query);
  if (sub === 'profile') return profileView(main, id);
  if (!can('user.manage')) { location.replace('#/users/roles'); return; } // role managers without user.manage
  return usersView(main, query);
}
export { render_ as render };

// ================================================================ Users tab
async function usersView(main, query) {
  const p = new URLSearchParams(query);
  const f = { q: p.get('q') || '', roleId: p.get('roleId') || '', status: p.get('status') || '', hasDirect: p.get('hasDirect') || '' };
  const res = await api.listUsers({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), pageSize: 100 });
  if (!main.isConnected) return;
  users = res.items;
  render(main, html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.users')}</h1><p class="muted">${t('acc.intro.users')}</p></div>
    <button type="button" class="btn btn--primary" data-action="usr-new" aria-haspopup="dialog">${icon('plus')}${t('acc.invite')}</button></div>
  ${tabs('users')}
  ${hint('users-v4', t('acc.hintTitle'), t('acc.hintBody'))}
  <p>${notConnectedNote('realAuth', t('usr.realAuth'))} ${notConnectedNote('serverPermissions', t('acc.serverNote'))}</p>
  <form class="filters" data-form="usr-filters" role="search" aria-label="${t('usr.filters')}">
    <div class="filters__grid">
      <div class="field"><label class="field__label" for="uf-q">${t('usr.search')}</label><input class="input" id="uf-q" name="q" value="${f.q}" autocomplete="off" dir="auto"></div>
      <div class="field"><label class="field__label" for="uf-role">${t('usr.role')}</label><select class="select" id="uf-role" name="roleId">${opt('', t('usr.anyRole'), f.roleId)}${roles.map((r) => opt(r.id, nameIn(r), f.roleId))}</select></div>
      <div class="field"><label class="field__label" for="uf-status">${t('usr.state')}</label><select class="select" id="uf-status" name="status">${opt('', t('usr.anyState'), f.status)}${STATUSES.map((s) => opt(s, t(`acc.status.${s}`), f.status))}</select></div>
      <div class="field"><label class="field__label" for="uf-direct">${t('acc.col.direct')}</label><select class="select" id="uf-direct" name="hasDirect">${opt('', t('usr.anyState'), f.hasDirect)}${opt('true', t('acc.yes'), f.hasDirect)}${opt('false', t('acc.no'), f.hasDirect)}</select></div>
    </div>
    <div class="filters__actions"><button class="btn btn--secondary" type="submit">${t('list.apply')}</button><a class="btn btn--ghost" href="#/users">${t('list.clear')}</a></div>
  </form>
  <p class="results-count" aria-live="polite">${t('usr.count', { count: fmtNum(res.total) })}</p>
  ${users.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-labelledby="usr-cap"><table class="table table--stack">
    <caption id="usr-cap" class="vh">${t('acc.tab.users')}</caption>
    <thead><tr><th scope="col">${t('usr.col.name')}</th><th scope="col">${t('usr.role')}</th><th scope="col">${t('usr.state')}</th><th scope="col">${t('acc.col.direct')}</th><th scope="col">${t('usr.col.lastSeen')}</th><th scope="col">${t('list.col.actions')}</th></tr></thead>
    <tbody>${users.map((u) => html`<tr data-user="${u.id}" class="${u.status === 'deactivated' ? 'is-inactive' : ''}">
      <th scope="row" data-label="${t('usr.col.name')}">${nameOf(u)}${u.id === state.me.id ? html` <span class="muted">${t('usr.you')}</span>` : ''}<span class="tbl-sub" dir="ltr">${u.email}</span></th>
      <td data-label="${t('usr.role')}">${roleName(u.roleId)}</td>
      <td data-label="${t('usr.state')}">${statusBadge(u.status)}</td>
      <td data-label="${t('acc.col.direct')}">${u.directCount ? html`<span class="badge badge--scheduled">${t('acc.yesN', { n: fmtNum(u.directCount) })}</span>` : html`<span class="muted">${t('acc.no')}</span>`}</td>
      <td data-label="${t('usr.col.lastSeen')}">${u.status === 'invited' ? html`<span class="muted">${t('acc.notYet')}</span>` : u.lastSeenAt ? html`<time datetime="${u.lastSeenAt}">${fmtDateTime(u.lastSeenAt)}</time>` : html`<span class="muted">${t('usr.never')}</span>`}</td>
      <td data-label="${t('list.col.actions')}"><a class="btn btn--secondary btn--sm" href="#/users/${u.id}">${t('acc.open')}<span class="vh">: ${nameOf(u)}</span></a></td>
    </tr>`)}</tbody>
  </table></div>` : emptyState(t('usr.empty'))}
  <p class="field__hint">${icon('lock')}${t('usr.noDelete')}</p>
  <dialog class="dialog dialog--wide" id="usr-dialog" aria-labelledby="usr-d-title"><form method="dialog" data-form="usr" novalidate></form></dialog>`);
}

export function applyFilters(form) {
  const p = new URLSearchParams([...new FormData(form).entries()].filter(([, v]) => v));
  location.hash = `#/users${p.toString() ? `?${p}` : ''}`;
}

const nameFields = (prefix, dn = {}) => html`<fieldset class="fieldset"><legend>${t('usr.col.name')}</legend>
  ${LANGS.map((l) => field(`${prefix}-n-${l}`, `${t(`lang.${l}`)}${l !== 'de' ? ` (${t('brk.required')})` : ''}`, html`<input class="input" id="${prefix}-n-${l}" name="name-${l}" lang="${l}" dir="${l === 'fa' ? 'rtl' : 'ltr'}" maxlength="120" value="${dn[l] || ''}" aria-describedby="${prefix}-n-${l}-err">`, `displayName.${l}`))}
</fieldset>`;
const reviewFields = (langs = []) => html`<fieldset class="fieldset"><legend>${t('usr.col.review')}</legend><p class="field__hint">${t('usr.reviewHint')}</p>
  <div class="check-row">${LANGS.map((l) => html`<label class="check"><input type="checkbox" name="review" value="${l}" ${langs.includes(l) ? html`checked` : ''}><span>${t(`lang.${l}`)}</span></label>`)}</div>
</fieldset>`;
const activeRoles = (keep) => roles.filter((r) => r.active || r.id === keep);

/** "Invite user": email (unique, stored lowercase), names, role. No self-registration exists anywhere. */
export function openDialog() {
  pending = { kind: 'invite' };
  render($('#usr-dialog form'), html`<h2 id="usr-d-title">${t('acc.invite')}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    ${field('usr-email', `${t('usr.email')} (${t('brk.required')})`, html`<input class="input" id="usr-email" name="email" type="email" dir="ltr" autocomplete="off" maxlength="200" aria-describedby="usr-email-hint usr-email-err">`, 'email', t('acc.emailHint'))}
    ${nameFields('usr')}
    ${field('usr-role', t('usr.role'), html`<select class="select" id="usr-role" name="roleId" aria-describedby="usr-role-err">${activeRoles().map((r) => opt(r.id, nameIn(r), 'reporter'))}</select>`, 'roleId')}
    ${reviewFields([])}
    <div class="side-actions">${notConnected('emailNotifications', t('usr.invite'), { iconName: 'bell' })}</div>
    <p class="field__hint">${t('acc.inviteHint')}</p>
    ${actions(t('acc.inviteSubmit'))}`);
  $('#usr-dialog').showModal();
}

export async function submitDialog(form, submitter) {
  const dlg = $('#usr-dialog');
  if (submitter?.value !== 'ok') { dlg.close(); pending = null; return; }
  const displayName = Object.fromEntries(LANGS.map((l) => [l, form[`name-${l}`].value.trim()]));
  const input = { displayName, email: form.email.value.trim(), roleId: form.roleId.value, reviewLanguages: $$('input[name=review]', form).filter((x) => x.checked).map((x) => x.value) };
  const errors = validateUserInput(input, users, { creating: true, roles });
  if (errors) return showErrors(form, errors);
  let created;
  try { created = await api.inviteUser(input); } catch (e) { if (!showProblem(form, e)) toast(errText(e), 'info'); return; }
  dlg.close(); pending = null;
  toast(t('acc.done.invited', { name: nameOf(created), email: created.email }), 'success');
  await loadSession();
  location.hash = `#/users/${created.id}`;
}

// ================================================================ Profile
async function profileView(main, id) {
  let user, grants;
  try { [user, grants, users] = await Promise.all([api.getUser(id), api.listUserGrants(id), api.listUsers({ pageSize: 100 }).then((r) => r.items)]); } catch (e) {
    if (e.status === 404) { render(main, html`<div class="page-head"><h1 tabindex="-1">${t('err.not_found')}</h1></div><p><a href="#/users">${t('acc.back')}</a></p>`); return; }
    throw e;
  }
  if (!main.isConnected) return;
  profile = { user, grants };
  const me = state.me;
  const self = user.id === me.id;
  const off = isDeactivated(user);
  const role = roles.find((r) => r.id === user.roleId);
  const fromRole = orderCodes(role?.active === false ? [] : role?.permissionCodes || []);
  const activeGrant = (code) => grants.find((g) => g.permissionCode === code && g.state === 'active');
  const sources = user.sources || [];
  const lastAdmin = checkAccountChange({ id: '__other' }, user, { active: false }, users) === 'last_admin';

  render(main, html`<p class="crumb"><a href="#/users">${icon('back', { dir: true })}${t('acc.back')}</a></p>
  <div class="page-head"><div><h1 tabindex="-1">${nameOf(user)}${self ? html` <span class="muted">${t('usr.you')}</span>` : ''}</h1>
    <p class="muted"><span dir="ltr">${user.email}</span> · ${roleName(user.roleId)} · ${statusBadge(user.status)}</p></div>
    ${self ? '' : html`<button type="button" class="btn ${off ? 'btn--secondary' : 'btn--ghost'}" data-action="usr-state" aria-haspopup="dialog">${off ? t('acc.reactivate') : t('acc.deactivate')}</button>`}</div>
  ${serverNote()}
  <div class="profile-grid">
    <section class="side-box" aria-labelledby="pf-acc-h"><h2 id="pf-acc-h">${icon('users')}${t('acc.account')}</h2>
      <form data-form="usr-account" novalidate><div class="error-summary" tabindex="-1" hidden></div>
        ${nameFields('pf', user.displayName)}
        ${reviewFields(user.reviewLanguages || [])}
        <dl class="kv"><dt>${t('acc.invitedAt')}</dt><dd>${user.invitedAt || user.createdAt ? html`<time datetime="${user.invitedAt || user.createdAt}">${fmtDate(user.invitedAt || user.createdAt)}</time>` : '—'}${user.invitedBy ? ` · ${nameOf(person(user.invitedBy))}` : ''}</dd>
          <dt>${t('usr.col.lastSeen')}</dt><dd>${user.status === 'invited' ? t('acc.notYet') : user.lastSeenAt ? fmtDateTime(user.lastSeenAt) : t('usr.never')}</dd></dl>
        <button class="btn btn--secondary" type="submit">${t('usr.save')}</button>
      </form>
    </section>
    <section class="side-box" aria-labelledby="pf-role-h"><h2 id="pf-role-h">${icon('shield')}${t('usr.role')}</h2>
      <form data-form="usr-role" novalidate><div class="error-summary" tabindex="-1" hidden></div>
        ${field('pf-role', t('acc.roleSelect'), html`<select class="select" id="pf-role" name="roleId" ${self || off ? html`disabled` : ''} aria-describedby="pf-role-hint pf-role-err">${activeRoles(user.roleId).map((r) => opt(r.id, `${nameIn(r)}${r.active ? '' : ` (${t('acc.roleInactive')})`}`, user.roleId))}</select>`, 'roleId',
          self ? t('usr.selfHint') : off ? t('acc.offHint') : lastAdmin && user.roleId === ADMIN_ROLE_ID ? t('err.last_admin') : t('acc.roleHint'))}
        ${self || off ? '' : html`${reasonField('pf-role-reason')}<button class="btn btn--secondary" type="submit">${t('acc.changeRole')}</button>`}
      </form>
    </section>
  </div>

  <section class="perm-section" aria-labelledby="pf-from-h"><h2 id="pf-from-h">${t('acc.fromRole', { role: roleName(user.roleId) })}</h2>
    <p class="field__hint">${icon('lock')}${t('acc.fromRoleHint')}</p>
    ${fromRole.length ? html`<div class="perm-groups">${byArea(fromRole).map((g) => html`<div class="perm-group"><h3>${areaName(g.area)}</h3><ul class="perm-list">${g.codes.map((c) => html`<li>${icon('lock')}<span>${permName(c)}</span> <code dir="ltr">${c}</code></li>`)}</ul></div>`)}</div>`
      : html`<p class="muted">${t('acc.noneFromRole')}</p>`}
  </section>

  <section class="perm-section" aria-labelledby="pf-direct-h"><h2 id="pf-direct-h">${t('acc.direct')}</h2>
    <p class="field__hint">${t('acc.directHint')}</p>
    <p class="field__hint" id="perm-danger-why">${icon('lock')}${t('acc.dangerWhy')}</p>
    ${off ? html`<p class="notice notice--info">${icon('info')}<span>${t('acc.offHint')}</span></p>` : ''}
    <div class="perm-groups">${AREAS.map((a) => html`<fieldset class="fieldset perm-group"><legend>${areaName(a)}</legend>
      ${PERMISSION_LIST.filter((p) => p.area === a).map((p) => {
        const inRole = fromRole.includes(p.code);
        const g = activeGrant(p.code);
        const disabled = inRole || p.dangerous || off;
        const note = inRole ? t('acc.tag.role') : p.dangerous ? t('acc.tag.dangerous') : g ? (g.expiresAt ? t('acc.tag.until', { date: fmtDate(g.expiresAt) }) : t('acc.tag.direct')) : '';
        return html`<label class="check perm-check${disabled ? ' is-locked' : ''}" ${p.dangerous ? html`title="${t('acc.dangerWhy')}"` : ''}>
          <input type="checkbox" data-perm="${p.code}" ${inRole || g ? html`checked` : ''} ${disabled ? html`disabled` : ''} ${p.dangerous ? html`aria-describedby="perm-danger-why"` : ''}>
          <span>${permName(p.code)}${note ? html` <span class="perm-tag${p.dangerous ? ' perm-tag--danger' : ''}">${disabled ? icon('lock') : ''}${note}</span>` : ''}</span></label>`;
      })}</fieldset>`)}</div>
  </section>

  <section class="perm-section" aria-labelledby="pf-grants-h"><h2 id="pf-grants-h">${t('acc.grantsTitle')}</h2>
    ${grants.length ? grantsTable(grants, { showUser: false }) : html`<p class="muted">${t('acc.noGrants')}</p>`}
  </section>

  <section class="perm-section" aria-labelledby="pf-eff-h"><h2 id="pf-eff-h">${t('acc.effective')}</h2>
    <p class="field__hint">${t('acc.effectiveHint', { n: fmtNum(sources.length) })}</p>
    ${sources.length ? html`<div class="perm-groups">${byArea(sources.map((s) => s.code)).map((g) => html`<div class="perm-group"><h3>${areaName(g.area)}</h3><ul class="perm-list">${g.codes.map((c) => {
      const s = sources.find((x) => x.code === c);
      return html`<li>${icon('check')}<span>${permName(c)}</span> <span class="perm-tag">${s.from === 'role' ? t('acc.tag.role') : s.expiresAt ? t('acc.tag.until', { date: fmtDate(s.expiresAt) }) : t('acc.tag.direct')}</span></li>`;
    })}</ul></div>`)}</div>` : html`<p class="muted">${off ? t('acc.noneOff') : t('acc.noneEffective')}</p>`}
  </section>
  <dialog class="dialog" id="grant-dialog" aria-labelledby="grant-d-title"><form method="dialog" data-form="grant" novalidate></form></dialog>
  <dialog class="dialog" id="revoke-dialog" aria-labelledby="revoke-d-title"><form method="dialog" data-form="revoke" novalidate></form></dialog>
  <dialog class="dialog" id="state-dialog" aria-labelledby="state-d-title"><form method="dialog" data-form="usr-state" novalidate></form></dialog>`);
}

function grantsTable(list, { showUser }) {
  return html`<div class="table-wrap" tabindex="0" role="region" aria-label="${t('acc.grantsTitle')}"><table class="table table--stack">
    <thead><tr>${showUser ? html`<th scope="col">${t('usr.col.name')}</th>` : ''}<th scope="col">${t('acc.col.permission')}</th><th scope="col">${t('acc.reason')}</th><th scope="col">${t('acc.col.grantedBy')}</th><th scope="col">${t('acc.col.expires')}</th><th scope="col">${t('usr.state')}</th>${showUser ? '' : html`<th scope="col">${t('list.col.actions')}</th>`}</tr></thead>
    <tbody>${list.map((g) => {
      const who = person(g.userId);
      return html`<tr data-grant="${g.id}" class="${g.state === 'removed' ? 'is-inactive' : ''}">
      ${showUser ? html`<th scope="row" data-label="${t('usr.col.name')}"><a href="#/users/${g.userId}">${nameOf(who) || g.userId}</a><span class="tbl-sub">${roleName(who?.roleId)}</span></th>` : ''}
      ${showUser ? html`<td data-label="${t('acc.col.permission')}">${permName(g.permissionCode)}<span class="tbl-sub" dir="ltr">${g.permissionCode}</span></td>`
        : html`<th scope="row" data-label="${t('acc.col.permission')}">${permName(g.permissionCode)}<span class="tbl-sub" dir="ltr">${g.permissionCode}</span></th>`}
      <td data-label="${t('acc.reason')}">${g.reason}${g.state === 'removed' ? html`<span class="tbl-sub">${t('acc.removedBy', { name: nameOf(person(g.removedBy)), date: fmtDate(g.removedAt) })}: ${g.removalReason}</span>` : ''}</td>
      <td data-label="${t('acc.col.grantedBy')}">${nameOf(person(g.grantedBy)) || g.grantedBy}<span class="tbl-sub"><time datetime="${g.grantedAt}">${fmtDateTime(g.grantedAt)}</time></span></td>
      <td data-label="${t('acc.col.expires')}">${g.expiresAt ? html`<time datetime="${g.expiresAt}">${fmtDate(g.expiresAt)}</time>` : html`<span class="muted">${t('acc.noExpiry')}</span>`}</td>
      <td data-label="${t('usr.state')}">${grantBadge(g.state)}</td>
      ${showUser ? '' : html`<td data-label="${t('list.col.actions')}">${g.state === 'removed' ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-action="grant-remove" data-id="${g.id}" aria-haspopup="dialog">${t('acc.remove')}<span class="vh">: ${permName(g.permissionCode)}</span></button>`}</td>`}
    </tr>`;
    })}</tbody></table></div>`;
}

export async function submitAccount(form) {
  const u = profile?.user;
  if (!u) return;
  const displayName = Object.fromEntries(LANGS.map((l) => [l, form[`name-${l}`].value.trim()]));
  const input = { displayName, reviewLanguages: $$('input[name=review]', form).filter((x) => x.checked).map((x) => x.value) };
  const errors = validateUserInput(input, [], { creating: false, roles });
  if (errors) return showErrors(form, errors);
  try { await api.updateUser(u.id, input, { revision: u.revision }); } catch (e) { if (!showProblem(form, e)) toast(errText(e), 'info'); return; }
  toast(t('usr.done.saved', { name: nameOf({ displayName }) }), 'success');
  await loadSession(); refresh();
}

export async function submitRole(form) {
  const u = profile?.user;
  if (!u || form.roleId.disabled) return;
  const patch = { roleId: form.roleId.value, reason: form.reason.value.trim() };
  if (patch.roleId === u.roleId) return showErrors(form, { roleId: 'acc.val.sameRole' });
  const errors = { ...(validateUserInput(patch, [], { creating: false, roles, currentRoleId: u.roleId }) || {}), ...(checkAccountReason(u, patch) || {}) };
  if (Object.keys(errors).length) return showErrors(form, errors);
  const lock = checkAccountChange(state.me, u, patch, users.length ? users : [u]);
  if (lock) return showErrors(form, { roleId: `err.${lock}` });
  try { await api.updateUser(u.id, patch, { revision: u.revision }); } catch (e) { if (!showProblem(form, e, 'roleId')) toast(errText(e), 'info'); return; }
  toast(t('acc.done.role', { name: nameOf(u), role: roleName(patch.roleId) }), 'success');
  await loadSession(); refresh();
}

/** Deactivate (access stops at once) or reactivate; reason required either way. */
export function openState() {
  const u = profile?.user;
  if (!u) return;
  const off = isDeactivated(u);
  pending = { kind: 'state', active: off };
  const lock = off ? null : checkAccountChange(state.me, u, { active: false }, users.length ? users : [u]);
  render($('#state-dialog form'), html`<h2 id="state-d-title">${off ? t('acc.reactivateTitle', { name: nameOf(u) }) : t('acc.deactivateTitle', { name: nameOf(u) })}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    <p>${off ? t('acc.reactivateBody') : t('acc.deactivateBody')}</p>
    ${lock ? html`<p class="notice notice--error">${icon('alert')}<span>${t(`err.${lock}`)}</span></p>` : reasonField('st-reason')}
    ${actions(off ? t('acc.reactivate') : t('acc.deactivate'), Boolean(lock))}`);
  $('#state-dialog').showModal();
}
export async function submitState(form, submitter) {
  const dlg = $('#state-dialog');
  const u = profile?.user;
  if (submitter?.value !== 'ok' || !u) { dlg.close(); pending = null; return; }
  const patch = { active: pending.active, reason: form.reason?.value.trim() || '' };
  const r = checkReason(patch.reason);
  if (r) return showErrors(form, { reason: r });
  try { await api.updateUser(u.id, patch, { revision: u.revision }); } catch (e) { if (!showProblem(form, e, 'reason')) toast(errText(e), 'info'); return; }
  dlg.close(); pending = null;
  toast(patch.active ? t('acc.done.reactivated', { name: nameOf(u) }) : t('acc.done.deactivated', { name: nameOf(u) }), 'success');
  await loadSession(); refresh();
}

/** A checkbox in "Direct permissions" changed: ticking asks for a reason (+ expiry), unticking asks for a removal reason. */
export function togglePermission(input) {
  const u = profile?.user;
  if (!u) return;
  const code = input.dataset.perm;
  const g = profile.grants.find((x) => x.permissionCode === code && x.state === 'active');
  if (input.checked) {
    const problem = checkGrant(u, { permissionCode: code, reason: 'xxxxx' }, { roles, grants: profile.grants, now: Date.now() });
    if (problem && !problem.errors) { input.checked = false; toast(t(`err.${problem.code}`), 'info'); return; }
    openGrant(code, input);
  } else if (g) openRevoke(g.id, input);
}

function openGrant(code, input) {
  pending = { kind: 'grant', code, input };
  const min = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const max = new Date(Date.now() + ACCESS_LIMITS.expiryMaxDays * 864e5).toISOString().slice(0, 10);
  render($('#grant-dialog form'), html`<h2 id="grant-d-title">${t('acc.grantTitle')}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    <p><strong>${permName(code)}</strong> <code dir="ltr">${code}</code><br>${t('acc.grantFor', { name: nameOf(profile.user) })}</p>
    ${reasonField('gr-reason')}
    ${field('gr-exp', t('acc.expiry'), html`<input class="input" type="date" id="gr-exp" name="expires" dir="ltr" min="${min}" max="${max}" aria-describedby="gr-exp-hint gr-exp-err">`, 'expiresAt', t('acc.expiryHint'))}
    ${actions(t('acc.grant'))}`);
  $('#grant-dialog').oncancel = () => { if (input) input.checked = false; pending = null; }; // Escape = cancel: the box goes back
  $('#grant-dialog').showModal();
}
export async function submitGrant(form, submitter) {
  const dlg = $('#grant-dialog');
  const p = pending;
  const close = () => { dlg.close(); if (p?.input) p.input.checked = false; pending = null; };
  if (submitter?.value !== 'ok' || !p) return close();
  const expiresAt = expiryFromDate(form.expires.value);
  if (expiresAt === undefined) return showErrors(form, { expiresAt: 'acc.val.expiry' });
  const input = { permissionCode: p.code, reason: form.reason.value.trim(), expiresAt };
  const problem = checkGrant(profile.user, input, { roles, grants: profile.grants, now: Date.now() });
  if (problem?.errors) return showErrors(form, problem.errors);
  if (problem) return showErrors(form, { reason: `err.${problem.code}` });
  try { await api.addPermissionGrant(profile.user.id, input); } catch (e) { if (!showProblem(form, e, 'reason')) toast(errText(e), 'info'); return; }
  dlg.close(); pending = null;
  toast(t('acc.done.granted', { perm: permName(p.code), name: nameOf(profile.user) }), 'success');
  await loadSession(); refresh();
}

export function openRevoke(grantId, input = null) {
  const g = profile?.grants.find((x) => x.id === grantId);
  if (!g) return;
  pending = { kind: 'revoke', grantId, input };
  render($('#revoke-dialog form'), html`<h2 id="revoke-d-title">${t('acc.revokeTitle')}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    <p><strong>${permName(g.permissionCode)}</strong> <code dir="ltr">${g.permissionCode}</code><br>${t('acc.revokeBody', { name: nameOf(profile.user) })}</p>
    ${reasonField('rv-reason')}
    ${actions(t('acc.remove'))}`);
  $('#revoke-dialog').oncancel = () => { if (input) input.checked = true; pending = null; };
  $('#revoke-dialog').showModal();
}
export async function submitRevoke(form, submitter) {
  const dlg = $('#revoke-dialog');
  const p = pending;
  if (submitter?.value !== 'ok' || !p) { dlg.close(); if (p?.input) p.input.checked = true; pending = null; return; }
  const g = profile.grants.find((x) => x.id === p.grantId);
  const reason = form.reason.value.trim();
  const problem = checkGrantRemoval(g, reason);
  if (problem?.errors) return showErrors(form, problem.errors);
  try { await api.removePermissionGrant(profile.user.id, p.grantId, { reason }); } catch (e) { if (!showProblem(form, e, 'reason')) toast(errText(e), 'info'); return; }
  dlg.close(); pending = null;
  toast(t('acc.done.revoked', { perm: permName(g.permissionCode), name: nameOf(profile.user) }), 'success');
  await loadSession(); refresh();
}

// ================================================================ Roles tab
async function rolesView(main) {
  const manage = can('role.manage');
  if (can('user.manage')) users = (await api.listUsers({ pageSize: 100 })).items;
  if (!main.isConnected) return;
  render(main, html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.users')}</h1><p class="muted">${t('acc.intro.roles')}</p></div>
    ${manage ? html`<button type="button" class="btn btn--primary" data-action="role-new" aria-haspopup="dialog">${icon('plus')}${t('acc.roleNew')}</button>` : ''}</div>
  ${tabs('roles')}
  ${hint('roles-v4', t('acc.rolesHintTitle'), t('acc.rolesHintBody'))}
  ${serverNote()}
  <div class="table-wrap" tabindex="0" role="region" aria-labelledby="roles-cap"><table class="table table--stack">
    <caption id="roles-cap" class="vh">${t('acc.tab.roles')}</caption>
    <thead><tr><th scope="col">${t('acc.col.role')}</th><th scope="col">${t('acc.col.permissions')}</th><th scope="col">${t('acc.col.users')}</th><th scope="col">${t('usr.state')}</th>${manage ? html`<th scope="col">${t('list.col.actions')}</th>` : ''}</tr></thead>
    <tbody>${roles.map((r) => html`<tr data-role="${r.id}" class="${r.active ? '' : 'is-inactive'}">
      <th scope="row" data-label="${t('acc.col.role')}">${nameIn(r)} <code dir="ltr" class="muted">${r.id}</code>${r.description?.[getLang()] ? html`<span class="tbl-sub">${r.description[getLang()]}</span>` : ''}</th>
      <td data-label="${t('acc.col.permissions')}">${fmtNum(r.permissionCodes.length)}${r.id === ADMIN_ROLE_ID ? html`<span class="tbl-sub">${icon('lock')}${t('acc.adminDanger')}</span>` : ''}</td>
      <td data-label="${t('acc.col.users')}">${can('user.manage') ? html`<a href="#/users?roleId=${encodeURIComponent(r.id)}" aria-label="${t('acc.usersOf', { n: fmtNum(r.userCount), role: nameIn(r) })}">${fmtNum(r.userCount)}</a>` : fmtNum(r.userCount)}</td>
      <td data-label="${t('usr.state')}">${r.active ? html`<span class="badge badge--approved">${t('sec.active')}</span>` : html`<span class="badge badge--unpublished">${t('sec.inactive')}</span>`}</td>
      ${manage ? html`<td data-label="${t('list.col.actions')}"><div class="tbl-actions">
        <button type="button" class="btn btn--secondary btn--sm" data-action="role-edit" data-id="${r.id}" aria-haspopup="dialog">${icon('edit')}${t('sec.edit')}<span class="vh">: ${nameIn(r)}</span></button>
        ${r.id === ADMIN_ROLE_ID ? '' : html`<button type="button" class="btn btn--ghost btn--sm" data-action="role-toggle" data-id="${r.id}" aria-haspopup="dialog">${r.active ? t('sec.deactivate') : t('sec.activate')}<span class="vh">: ${nameIn(r)}</span></button>`}
      </div></td>` : ''}
    </tr>`)}</tbody>
  </table></div>
  <p class="field__hint">${icon('lock')}${t('acc.rolesNoDelete')}</p>
  <dialog class="dialog dialog--wide" id="role-dialog" aria-labelledby="role-d-title"><form method="dialog" data-form="role" novalidate></form></dialog>
  <dialog class="dialog" id="role-confirm" aria-labelledby="role-c-title"><form method="dialog" data-form="role-confirm" novalidate></form></dialog>
  <dialog class="dialog" id="role-toggle" aria-labelledby="role-t-title"><form method="dialog" data-form="role-toggle" novalidate></form></dialog>`);
}

export function openRole(id = null) {
  const r = id ? roles.find((x) => x.id === id) : null;
  const isAdmin = r?.id === ADMIN_ROLE_ID;
  pending = { kind: 'role', id };
  const codes = r?.permissionCodes || [];
  render($('#role-dialog form'), html`<h2 id="role-d-title">${r ? t('acc.roleEdit', { name: nameIn(r) }) : t('acc.roleNew')}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    <fieldset class="fieldset"><legend>${t('sec.col.name')}</legend>
      ${LANGS.map((l) => field(`rl-n-${l}`, `${t(`lang.${l}`)} (${t('brk.required')})`, html`<input class="input" id="rl-n-${l}" name="name-${l}" lang="${l}" dir="${l === 'fa' ? 'rtl' : 'ltr'}" maxlength="60" value="${r?.name?.[l] || ''}" aria-describedby="rl-n-${l}-err">`, `name.${l}`))}
    </fieldset>
    ${r ? html`<p><strong>${t('acc.roleId')}:</strong> <code dir="ltr">${r.id}</code> <span class="muted">${t('acc.roleIdFixed')}</span></p>`
      : field('rl-id', t('acc.roleId'), html`<input class="input" id="rl-id" name="id" dir="ltr" maxlength="60" autocomplete="off" aria-describedby="rl-id-hint rl-id-err">`, 'id', t('acc.roleIdHint'))}
    <fieldset class="fieldset"><legend>${t('acc.description')}</legend>
      ${LANGS.map((l) => field(`rl-d-${l}`, t(`lang.${l}`), html`<input class="input" id="rl-d-${l}" name="desc-${l}" lang="${l}" dir="${l === 'fa' ? 'rtl' : 'ltr'}" maxlength="${ACCESS_LIMITS.descriptionMax}" value="${r?.description?.[l] || ''}" aria-describedby="rl-d-${l}-err">`, `description.${l}`))}
    </fieldset>
    <div class="field" data-ufield="requiresTwoFactor"><label class="check"><input type="checkbox" name="twoFactor" ${r?.requiresTwoFactor === false ? '' : html`checked`} ${isAdmin ? html`disabled` : ''} aria-describedby="rl-2fa-hint"><span>${t('acc.twoFactor')}</span></label>
      <p class="field__hint" id="rl-2fa-hint">${t('acc.twoFactorHint')}</p></div>
    <div data-ufield="permissionCodes"><h3 class="perm-h">${t('acc.col.permissions')}</h3>
      <p class="field__hint" id="role-danger-why">${icon('lock')}${isAdmin ? t('acc.adminKeeps') : t('acc.dangerWhy')}</p>
      <p class="field__error" id="rl-perm-err" hidden></p>
      <div class="perm-groups">${AREAS.map((a) => html`<fieldset class="fieldset perm-group"><legend>${areaName(a)}</legend>
        ${PERMISSION_LIST.filter((p) => p.area === a).map((p) => {
          const locked = p.dangerous; // never for other roles; always on for the Administrator role
          return html`<label class="check perm-check${locked ? ' is-locked' : ''}" ${locked ? html`title="${isAdmin ? t('acc.adminKeeps') : t('acc.dangerWhy')}"` : ''}>
            <input type="checkbox" name="perm" value="${p.code}" ${(isAdmin && locked) || (!locked && codes.includes(p.code)) ? html`checked` : ''} ${locked ? html`disabled aria-describedby="role-danger-why"` : ''}>
            <span>${permName(p.code)}${locked ? html` <span class="perm-tag perm-tag--danger">${icon('lock')}${t('acc.tag.dangerous')}</span>` : ''}</span></label>`;
        })}</fieldset>`)}</div>
    </div>
    ${actions(r ? t('acc.roleSave') : t('acc.roleCreate'))}`);
  $('#role-dialog').showModal();
}

function readRoleForm(form, r) {
  const isAdmin = r?.id === ADMIN_ROLE_ID;
  const picked = $$('input[name=perm]', form).filter((x) => x.checked && !x.disabled).map((x) => x.value);
  const name = Object.fromEntries(LANGS.map((l) => [l, form[`name-${l}`].value.trim()]));
  const description = Object.fromEntries(LANGS.map((l) => [l, form[`desc-${l}`].value.trim()]));
  const permissionCodes = orderCodes(isAdmin ? [...picked, ...PERMISSION_LIST.filter((p) => p.dangerous).map((p) => p.code)] : picked);
  const requiresTwoFactor = form.twoFactor.checked;
  return r ? { name, description, permissionCodes, requiresTwoFactor } : { id: form.id.value.trim() || slugify(name.en), name, description, permissionCodes, requiresTwoFactor };
}

export async function submitRoleDialog(form, submitter) {
  const dlg = $('#role-dialog');
  const p = pending;
  if (submitter?.value !== 'ok' || !p) { dlg.close(); pending = null; return; }
  const r = p.id ? roles.find((x) => x.id === p.id) : null;
  const input = readRoleForm(form, r);
  const errors = validateRoleInput(input, roles, { creating: !r, roleId: r?.id });
  if (errors) return showErrors(form, errors);
  if (r) {
    const change = roleChange(r, input.permissionCodes, users);
    change.twoFactor = input.requiresTwoFactor !== r.requiresTwoFactor;
    if (change.added.length || change.removed.length || change.twoFactor) { pending = { kind: 'role-confirm', id: r.id, input, change }; dlg.close(); return openRoleConfirm(); }
    try { await api.updateRole(r.id, { name: input.name, description: input.description }, { revision: r.revision }); } catch (e) { if (!showProblem(form, e)) toast(errText(e), 'info'); return; }
    dlg.close(); pending = null;
    toast(t('acc.done.roleSaved', { name: input.name[getLang()] }), 'success');
  } else {
    try { await api.createRole(input); } catch (e) { if (!showProblem(form, e, 'id')) toast(errText(e), 'info'); return; }
    dlg.close(); pending = null;
    toast(t('acc.done.roleCreated', { name: input.name[getLang()] }), 'success');
  }
  await loadSession(); refresh();
}

/** "This changes permissions for N users": what is added and removed, and why (reason required). */
function openRoleConfirm() {
  const { input, change, id } = pending;
  const r = roles.find((x) => x.id === id);
  const list = (codes) => html`<ul class="perm-list">${codes.map((c) => html`<li><span>${permName(c)}</span> <code dir="ltr">${c}</code></li>`)}</ul>`;
  render($('#role-confirm form'), html`<h2 id="role-c-title">${t('acc.confirmTitle', { name: input.name[getLang()] || nameIn(r) })}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    <p class="notice notice--info">${icon('users')}<span>${t('acc.confirmUsers', { n: fmtNum(change.users) })}</span></p>
    ${change.added.length ? html`<h3 class="perm-h">${t('acc.added')}</h3>${list(change.added)}` : ''}
    ${change.removed.length ? html`<h3 class="perm-h">${t('acc.removed')}</h3>${list(change.removed)}` : ''}
    ${change.twoFactor ? html`<p>${t(input.requiresTwoFactor ? 'acc.twoFactorOn' : 'acc.twoFactorOff')}</p>` : ''}
    ${reasonField('rc-reason')}
    ${actions(t('acc.confirmSave'))}`);
  $('#role-confirm').showModal();
}
export async function submitRoleConfirm(form, submitter) {
  const dlg = $('#role-confirm');
  const p = pending;
  if (submitter?.value !== 'ok' || p?.kind !== 'role-confirm') { dlg.close(); pending = null; return; }
  const reason = form.reason.value.trim();
  const rerr = checkReason(reason);
  if (rerr) return showErrors(form, { reason: rerr });
  const r = roles.find((x) => x.id === p.id);
  try { await api.updateRole(p.id, { ...p.input, reason }, { revision: r.revision }); } catch (e) { if (!showProblem(form, e, 'reason')) toast(errText(e), 'info'); return; }
  dlg.close(); pending = null;
  toast(t('acc.done.roleChanged', { name: p.input.name[getLang()], n: fmtNum(p.change.users) }), 'success');
  await loadSession(); refresh();
}

export function openRoleToggle(id) {
  const r = roles.find((x) => x.id === id);
  if (!r) return;
  pending = { kind: 'role-toggle', id };
  const blocked = r.active ? checkRoleDeactivate(r, users.length ? users : Array.from({ length: r.userCount }, () => ({ roleId: r.id, status: 'active' }))) : null;
  render($('#role-toggle form'), html`<h2 id="role-t-title">${r.active ? t('acc.roleDeactivateTitle', { name: nameIn(r) }) : t('acc.roleActivateTitle', { name: nameIn(r) })}</h2>
    <div class="error-summary" tabindex="-1" hidden></div>
    <p>${r.active ? t('acc.roleDeactivateBody') : t('acc.roleActivateBody')}</p>
    ${blocked ? html`<p class="notice notice--error">${icon('alert')}<span>${t(`err.${blocked}`, { n: fmtNum(r.userCount) })}</span></p>` : reasonField('rt-reason')}
    ${actions(r.active ? t('sec.deactivate') : t('sec.activate'), Boolean(blocked))}`);
  $('#role-toggle').showModal();
}
export async function submitRoleToggle(form, submitter) {
  const dlg = $('#role-toggle');
  const p = pending;
  if (submitter?.value !== 'ok' || p?.kind !== 'role-toggle') { dlg.close(); pending = null; return; }
  const r = roles.find((x) => x.id === p.id);
  const reason = form.reason?.value.trim() || '';
  const rerr = checkReason(reason);
  if (rerr) return showErrors(form, { reason: rerr });
  try { await api.updateRole(r.id, { active: !r.active, reason }, { revision: r.revision }); } catch (e) { if (!showProblem(form, e, 'reason')) toast(errText(e), 'info'); return; }
  dlg.close(); pending = null;
  toast(r.active ? t('acc.done.roleOff', { name: nameIn(r) }) : t('acc.done.roleOn', { name: nameIn(r) }), 'success');
  await loadSession(); refresh();
}

// ================================================================ Direct grants report
async function grantsView(main, query) {
  const p = new URLSearchParams(query);
  const f = { state: GRANT_STATES.includes(p.get('state')) ? p.get('state') : 'current', permissionCode: p.get('permissionCode') || '' };
  const res = await api.listPermissionGrants({ state: f.state, ...(f.permissionCode ? { permissionCode: f.permissionCode } : {}) });
  if (!main.isConnected) return;
  const people = new Set(res.items.map((g) => g.userId)).size;
  render(main, html`${head('grants')}${tabs('grants')}
  ${serverNote()}
  <form class="filters" data-form="grant-filters" role="search" aria-label="${t('acc.grantFilters')}">
    <div class="filters__grid">
      <div class="field"><label class="field__label" for="gf-state">${t('usr.state')}</label><select class="select" id="gf-state" name="state">${GRANT_STATES.map((s) => opt(s, t(`acc.grantFilter.${s}`), f.state))}</select></div>
      <div class="field"><label class="field__label" for="gf-perm">${t('acc.col.permission')}</label><select class="select" id="gf-perm" name="permissionCode">${opt('', t('acc.anyPermission'), f.permissionCode)}${PERMISSION_LIST.filter((x) => !x.dangerous).map((x) => opt(x.code, permName(x.code), f.permissionCode))}</select></div>
    </div>
    <div class="filters__actions"><button class="btn btn--secondary" type="submit">${t('list.apply')}</button><a class="btn btn--ghost" href="#/users/grants">${t('list.clear')}</a></div>
  </form>
  <p class="results-count" aria-live="polite">${t('acc.grantCount', { count: fmtNum(res.total), people: fmtNum(people) })}</p>
  ${res.items.length ? grantsTable(res.items, { showUser: true }) : emptyState(t('acc.noGrantsReport'))}`);
}
export function applyGrantFilters(form) {
  const p = new URLSearchParams([...new FormData(form).entries()].filter(([k, v]) => v && !(k === 'state' && v === 'current')));
  location.hash = `#/users/grants${p.toString() ? `?${p}` : ''}`;
}
