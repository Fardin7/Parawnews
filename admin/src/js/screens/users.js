// Users and roles (phase 5, administrator only: user.manage). List, create, change role and review languages,
// deactivate / reactivate. No delete here (rule: never a hard delete on normal screens). Invitation emails and
// real sign-in are not connected yet and say so.
import { html, icon, render, $ } from '../ui/dom.js';
import { t, fmtDateTime, nameOf, fmtNum } from '../i18n/index.js';
import { ROLES, PERMISSIONS } from '../config/permissions.js';
import { validateUserInput, checkAccountChange } from '../domain/accounts.js';
import { notConnected, notConnectedNote, toast, emptyState, hint } from '../ui/components.js';
import { state, loadSession } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('nav.users');
const LANGS = ['fa', 'en', 'de'];
let users = [];
let editing = null; // user id, or 'new'

const errText = (e) => { const k = `err.${e?.problem?.code}`; return t(k) === k ? t('err.generic') : t(k); };
const roleCount = (r) => Object.values(PERMISSIONS).filter((list) => list.includes(r)).length;

export async function render_(main, { query = '' } = {}) {
  const p = new URLSearchParams(query);
  const f = { q: p.get('q') || '', role: p.get('role') || '', active: p.get('active') || '' };
  const res = await api.listUsers({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), pageSize: 100 });
  if (!main.isConnected) return;
  users = res.items;
  const opt = (v, label, cur) => html`<option value="${v}" ${v === cur ? html`selected` : ''}>${label}</option>`;
  render(main, html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.users')}</h1><p class="muted">${t('usr.intro')}</p></div>
    <button type="button" class="btn btn--primary" data-action="usr-new" aria-haspopup="dialog">${icon('plus')}${t('usr.new')}</button></div>
  ${hint('users', t('usr.hintTitle'), t('usr.hintBody'))}
  <p>${notConnectedNote('realAuth', t('usr.realAuth'))}</p>
  <form class="filters" data-form="usr-filters" role="search" aria-label="${t('usr.filters')}">
    <div class="filters__grid">
      <div class="field"><label class="field__label" for="uf-q">${t('usr.search')}</label><input class="input" id="uf-q" name="q" value="${f.q}" autocomplete="off" dir="auto"></div>
      <div class="field"><label class="field__label" for="uf-role">${t('usr.role')}</label><select class="select" id="uf-role" name="role">${opt('', t('usr.anyRole'), f.role)}${ROLES.map((r) => opt(r, t(`role.${r}`), f.role))}</select></div>
      <div class="field"><label class="field__label" for="uf-active">${t('usr.state')}</label><select class="select" id="uf-active" name="active">${opt('', t('usr.anyState'), f.active)}${opt('true', t('usr.active'), f.active)}${opt('false', t('usr.inactive'), f.active)}</select></div>
    </div>
    <div class="filters__actions"><button class="btn btn--secondary" type="submit">${t('list.apply')}</button><a class="btn btn--ghost" href="#/users">${t('list.clear')}</a></div>
  </form>
  <p class="results-count" aria-live="polite">${t('usr.count', { count: fmtNum(res.total) })}</p>
  ${users.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-labelledby="usr-cap"><table class="table">
    <caption id="usr-cap" class="vh">${t('nav.users')}</caption>
    <thead><tr><th scope="col">${t('usr.col.name')}</th><th scope="col">${t('usr.role')}</th><th scope="col">${t('usr.col.review')}</th><th scope="col">${t('usr.state')}</th><th scope="col">${t('usr.col.lastSeen')}</th><th scope="col">${t('list.col.actions')}</th></tr></thead>
    <tbody>${users.map((u) => html`<tr data-user="${u.id}" class="${u.active ? '' : 'is-inactive'}">
      <th scope="row">${nameOf(u)}${u.id === state.me.id ? html` <span class="muted">${t('usr.you')}</span>` : ''}<br><span class="muted" dir="ltr">${u.email}</span></th>
      <td>${t(`role.${u.role}`)}</td>
      <td>${(u.reviewLanguages || []).length ? u.reviewLanguages.map((l) => t(`lang.${l}`)).join('، ') : html`<span class="muted">—</span>`}</td>
      <td>${u.active ? html`<span class="badge badge--approved">${t('usr.active')}</span>` : html`<span class="badge badge--unpublished">${t('usr.inactive')}</span>`}</td>
      <td>${u.lastSeenAt ? html`<time datetime="${u.lastSeenAt}">${fmtDateTime(u.lastSeenAt)}</time>` : html`<span class="muted">${t('usr.never')}</span>`}</td>
      <td><button type="button" class="btn btn--secondary btn--sm" data-action="usr-edit" data-id="${u.id}" aria-haspopup="dialog">${t('usr.edit')}<span class="vh">: ${nameOf(u)}</span></button></td>
    </tr>`)}</tbody>
  </table></div>` : emptyState(t('usr.empty'))}
  <section class="roles-ref" aria-labelledby="roles-h"><h2 id="roles-h">${t('usr.rolesTitle')}</h2>
    <ul class="roles-list">${ROLES.map((r) => html`<li><strong>${t(`role.${r}`)}</strong>: ${t(`usr.roleDesc.${r}`)} <span class="muted">(${t('usr.permCount', { n: fmtNum(roleCount(r)) })})</span></li>`)}</ul>
    <p class="field__hint">${t('usr.noDelete')}</p>
  </section>
  <dialog class="dialog dialog--wide" id="usr-dialog" aria-labelledby="usr-d-title"><form method="dialog" data-form="usr" novalidate></form></dialog>`);
}
export { render_ as render };

export function applyFilters(form) {
  const p = new URLSearchParams([...new FormData(form).entries()].filter(([, v]) => v));
  location.hash = `#/users${p.toString() ? `?${p}` : ''}`;
}

function field(id, label, input, errKey) {
  return html`<div class="field" data-ufield="${errKey}"><label class="field__label" for="${id}">${label}</label>${input}<p class="field__error" id="${id}-err" hidden></p></div>`;
}

export function openDialog(id) {
  editing = id;
  const u = id === 'new' ? null : users.find((x) => x.id === id);
  const me = state.me;
  const self = u && u.id === me.id;
  const dn = u?.displayName || {};
  const lockRole = self ? html`<p class="field__hint">${t('usr.selfHint')}</p>` : '';
  render($('#usr-dialog form'), html`<h2 id="usr-d-title">${u ? t('usr.editTitle', { name: nameOf(u) }) : t('usr.new')}</h2>
    <div class="error-summary" id="usr-errors" tabindex="-1" hidden></div>
    <fieldset class="fieldset"><legend>${t('usr.col.name')}</legend>
      ${LANGS.map((l) => field(`usr-n-${l}`, `${t(`lang.${l}`)}${l !== 'de' ? ` (${t('brk.required')})` : ''}`, html`<input class="input" id="usr-n-${l}" name="name-${l}" lang="${l}" dir="${l === 'fa' ? 'rtl' : 'ltr'}" maxlength="120" value="${dn[l] || ''}" aria-describedby="usr-n-${l}-err">`, `displayName.${l}`))}
    </fieldset>
    ${u ? html`<p><strong>${t('usr.email')}:</strong> <span dir="ltr">${u.email}</span></p>`
      : field('usr-email', t('usr.email'), html`<input class="input" id="usr-email" name="email" type="email" dir="ltr" autocomplete="off" maxlength="200" aria-describedby="usr-email-err">`, 'email')}
    ${field('usr-role', t('usr.role'), html`<select class="select" id="usr-role" name="role" ${self ? html`disabled` : ''} aria-describedby="usr-role-err">${ROLES.map((r) => html`<option value="${r}" ${r === (u?.role || 'reporter') ? html`selected` : ''}>${t(`role.${r}`)}</option>`)}</select>`, 'role')}
    ${lockRole}
    <fieldset class="fieldset"><legend>${t('usr.col.review')}</legend><p class="field__hint">${t('usr.reviewHint')}</p>
      <div class="check-row">${LANGS.map((l) => html`<label class="check"><input type="checkbox" name="review" value="${l}" ${(u?.reviewLanguages || []).includes(l) ? html`checked` : ''}><span>${t(`lang.${l}`)}</span></label>`)}</div>
    </fieldset>
    ${u ? html`<fieldset class="fieldset"><legend>${t('usr.state')}</legend>
      <label class="check"><input type="checkbox" name="active" ${u.active ? html`checked` : ''} ${self ? html`disabled` : ''}><span>${t('usr.activeCheck')}</span></label>
      <p class="field__hint">${t('usr.deactivateHint')}</p></fieldset>`
      : html`<div class="side-actions">${notConnected('emailNotifications', t('usr.invite'), { iconName: 'bell' })}</div><p class="field__hint">${t('usr.newHint')}</p>`}
    <div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${u ? t('usr.save') : t('usr.create')}</button>
    <button class="btn btn--ghost" type="submit" value="cancel" formnovalidate>${t('move.cancel')}</button></div>`);
  $('#usr-dialog').showModal();
}

function showErrors(errors) {
  const box = $('#usr-errors');
  document.querySelectorAll('#usr-dialog .field__error').forEach((e) => { e.hidden = true; });
  document.querySelectorAll('#usr-dialog [aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
  const keys = Object.keys(errors);
  if (!keys.length) { box.hidden = true; return; }
  for (const k of keys) {
    const wrap = document.querySelector(`#usr-dialog [data-ufield="${k}"]`);
    const err = wrap?.querySelector('.field__error');
    if (err) { err.hidden = false; render(err, html`${icon('alert')}<span>${t(errors[k])}</span>`); wrap.querySelector('input,select')?.setAttribute('aria-invalid', 'true'); }
  }
  render(box, html`<h3>${t('err.summary')}</h3><ul>${keys.map((k) => html`<li>${t(errors[k])}</li>`)}</ul>`);
  box.hidden = false;
  box.focus();
}

export async function submitDialog(form, submitter) {
  const dlg = $('#usr-dialog');
  if (submitter?.value !== 'ok') { dlg.close(); editing = null; return; }
  const u = editing === 'new' ? null : users.find((x) => x.id === editing);
  const displayName = Object.fromEntries(LANGS.map((l) => [l, form[`name-${l}`].value.trim()]));
  const reviewLanguages = [...form.querySelectorAll('input[name=review]')].filter((x) => x.checked).map((x) => x.value);
  const input = u
    ? { displayName, reviewLanguages, ...(form.role.disabled ? {} : { role: form.role.value }), ...(form.active.disabled ? {} : { active: form.active.checked }) }
    : { displayName, email: form.email.value.trim(), role: form.role.value, reviewLanguages };
  const errors = validateUserInput(input, users.filter((x) => x.id !== u?.id), { creating: !u });
  if (errors) return showErrors(errors);
  if (u) {
    const lock = checkAccountChange(state.me, u, input, users);
    if (lock) return showErrors({ role: `err.${lock}` });
  }
  try {
    if (u) await api.updateUser(u.id, input, { revision: u.revision });
    else await api.createUser(input);
  } catch (e) {
    if (e.problem?.errors) return showErrors(e.problem.errors);
    if (['self_lockout', 'last_admin'].includes(e.problem?.code)) return showErrors({ role: `err.${e.problem.code}` });
    toast(errText(e), 'info');
    return;
  }
  dlg.close();
  toast(u ? t('usr.done.saved', { name: nameOf({ displayName }) }) : t('usr.done.created', { name: nameOf({ displayName }) }), 'success');
  editing = null;
  await loadSession(); // names, roles and the demo role switcher follow at once
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
