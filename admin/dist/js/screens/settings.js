// Settings: planned features (feature flags, administrator) + audit log (editor, chief, administrator).
import { html, icon, render } from '../ui/dom.js';
import { t, fmtDateTime, nameOf, fmtNum } from '../i18n/index.js';
import { pager, emptyState } from '../ui/components.js';
import { can, state, person, roleName } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('nav.settings');

function tabs(active) {
  const items = [
    can('role.manage') && { id: 'flags', href: '#/settings', label: t('settings.flags') },
    can('auditlog.view') && { id: 'audit', href: '#/settings/audit', label: t('audit.title') },
  ].filter(Boolean);
  return html`<nav class="tabs" aria-label="${t('nav.settings')}"><ul>${items.map((i) => html`<li><a href="${i.href}" ${i.id === active ? html`aria-current="page"` : ''}>${i.label}</a></li>`)}</ul></nav>`;
}

async function flags(main) {
  const list = await api.listFeatureFlags();
  render(main, html`<div class="page-head"><h1 tabindex="-1">${t('settings.title')}</h1></div>${tabs('flags')}
<section>
  <h2 id="flags-h" class="vh">${t('settings.flags')}</h2>
  <p class="lede">${t('settings.flagsIntro')}</p>
  <div class="table-wrap" tabindex="0" role="region" aria-labelledby="flags-h"><table class="table">
    <thead><tr><th scope="col">${t('settings.flag')}</th><th scope="col">${t('settings.status')}</th><th scope="col">${t('settings.planned')}</th></tr></thead>
    <tbody>${list.map((f) => html`<tr>
      <th scope="row">${t(`flag.${f.key}`)}<br><code dir="ltr" class="muted">${f.key}</code></th>
      <td>${f.enabled ? html`<span class="badge badge--approved">${t('settings.on')}</span>` : html`<span class="nc__badge">${icon('plug')}${t('nc.label')}</span>`}</td>
      <td><span dir="ltr" lang="en">${f.plannedFor}</span><br><span class="muted">${t(`nc.tip.${f.key}`)}</span></td>
    </tr>`)}</tbody>
  </table></div>
</section>`);
}

const AUDIT_KEYS = ['actorId', 'action', 'entityId', 'from', 'to', 'page'];
const ACTION_OPTIONS = ['article', 'article.submit', 'article.approve', 'article.sendBack', 'article.schedule', 'article.unschedule', 'article.publish',
  'article.unpublish', 'article.restore', 'correction', 'correction.propose', 'correction.approve', 'correction.sendBack', 'correction.withdraw', 'article.reopened', 'article.update', 'article.moveSection', 'article.create',
  'article.publishLanguages', 'translation', 'translation.save', 'translation.requestReview', 'translation.approve', 'translation.sendBack', 'translation.reopened', 'translation.confirm',
  'version', 'source.view', 'session',
  'user', 'user.firstAdministrator', 'user.invite', 'user.firstSignIn', 'user.role', 'user.deactivate', 'user.activate', 'role', 'role.create', 'role.update',
  'role.activate', 'role.deactivate', 'permission', 'permission.grant', 'permission.revoke'];
export function parseAuditQuery(qs = '') {
  const p = new URLSearchParams(qs);
  return Object.fromEntries(AUDIT_KEYS.map((k) => [k, (p.get(k) || '').trim()]).filter(([, v]) => v));
}
const toAuditHash = (f) => {
  const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
  const qs = p.toString();
  return '#/settings/audit' + (qs ? `?${qs}` : '');
};
let lastAudit = {};
export function applyAuditFilters(form) {
  const d = Object.fromEntries(new FormData(form).entries());
  location.hash = toAuditHash({ ...d, page: '' });
}
export const auditPage = (page) => { location.hash = toAuditHash({ ...lastAudit, page: String(page) }); };

function entityLink(e) {
  if (e.entityType === 'article') return html`<a href="#/articles/${e.entityId}" dir="ltr">${e.entityId}</a>`;
  if (e.entityType === 'translation') { const [id, lang] = e.entityId.split(':'); return html`<a href="#/articles/${id}${lang === 'fa' ? '' : `/lang/${lang}`}" dir="ltr">${e.entityId}</a>`; }
  if (e.entityType === 'user' && can('user.manage')) return html`<a href="#/users/${e.entityId}" dir="ltr">user:${e.entityId}</a>`;
  if (e.entityType === 'role' && can('role.manage')) return html`<a href="#/users/roles" dir="ltr">role:${e.entityId}</a>`;
  return html`<span dir="ltr">${e.entityType}:${e.entityId}</span>`;
}

function auditFilters(f) {
  const opt = (v, label, cur) => html`<option value="${v}" ${v === (cur || '') ? html`selected` : ''}>${label}</option>`;
  const actLabel = (a) => (a.includes('.') ? a : t(`audit.grp.${a}`));
  return html`<form class="filters" data-form="audit-filters" role="search" aria-label="${t('audit.filters')}">
    <div class="filters__grid">
      <div class="field"><label class="field__label" for="af-actor">${t('audit.actor')}</label>
        <select class="select" id="af-actor" name="actorId">${opt('', t('audit.anyone'), f.actorId)}${state.people.map((p) => opt(p.id, `${nameOf(p)} · ${roleName(p.roleId)}`, f.actorId))}</select></div>
      <div class="field"><label class="field__label" for="af-action">${t('audit.action')}</label>
        <select class="select" id="af-action" name="action" dir="auto">${opt('', t('audit.anyAction'), f.action)}${ACTION_OPTIONS.map((a) => opt(a, actLabel(a), f.action))}</select></div>
      <div class="field"><label class="field__label" for="af-entity">${t('audit.entity')}</label>
        <input class="input" id="af-entity" name="entityId" value="${f.entityId || ''}" dir="ltr" autocomplete="off"></div>
      <div class="field"><label class="field__label" for="af-from">${t('audit.from')}</label><input class="input" type="date" id="af-from" name="from" dir="ltr" value="${f.from || ''}"></div>
      <div class="field"><label class="field__label" for="af-to">${t('audit.to')}</label><input class="input" type="date" id="af-to" name="to" dir="ltr" value="${f.to || ''}"></div>
    </div>
    <div class="filters__actions"><button class="btn btn--secondary" type="submit">${t('audit.apply')}</button><a class="btn btn--ghost" href="#/settings/audit">${t('audit.clear')}</a></div>
  </form>`;
}

async function audit(main, query = '') {
  const f = parseAuditQuery(query);
  lastAudit = f;
  // date inputs are local days -> whole-day UTC range
  const q = { ...f, page: Number(f.page) || 1, pageSize: 20,
    from: f.from ? new Date(`${f.from}T00:00:00`).toISOString() : undefined,
    to: f.to ? new Date(`${f.to}T23:59:59.999`).toISOString() : undefined };
  const res = await api.listAuditLog(q);
  render(main, html`<div class="page-head"><h1 tabindex="-1">${t('settings.title')}</h1></div>${tabs('audit')}
<section>
  <h2 id="audit-h">${t('audit.title')}</h2>
  <p class="lede">${t('audit.intro')}</p>
  ${auditFilters(f)}
  <p class="results-count" aria-live="polite">${t('list.count', { count: fmtNum(res.total) })}</p>
  ${res.items.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-labelledby="audit-h"><table class="table">
    <thead><tr><th scope="col">${t('audit.when')}</th><th scope="col">${t('audit.who')}</th><th scope="col">${t('audit.what')}</th><th scope="col">${t('audit.item')}</th><th scope="col">${t('audit.reason')}</th></tr></thead>
    <tbody>${res.items.map((e) => html`<tr>
      <td><time datetime="${e.at}">${fmtDateTime(e.at)}</time></td>
      <td>${nameOf(person(e.actorId))}<br><span class="muted">${e.actorRole ? roleName(e.actorRole) : ''}</span></td>
      <td><code dir="ltr">${e.action}</code><br><span class="muted" dir="ltr" lang="en">${e.summary || ''}</span></td>
      <td>${entityLink(e)}</td>
      <td dir="auto">${e.reason || ''}</td>
    </tr>`)}</tbody>
  </table></div>${pager(res, 'audit-page')}` : emptyState(t('audit.empty'))}
</section>`);
}

export async function render_(main, params = {}) {
  const me = state.me;
  const wantAudit = params.sub === 'audit' || !can('role.manage');
  if (wantAudit && can('auditlog.view')) return audit(main, params.query || '');
  return flags(main);
}
export { render_ as render };
