// Settings: planned features (feature flags, administrator) + audit log (editor, chief, administrator).
import { html, icon, render } from '../ui/dom.js';
import { t, fmtDateTime, nameOf } from '../i18n/index.js';
import { can } from '../config/permissions.js';
import { pager, emptyState } from '../ui/components.js';
import { state, person } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('nav.settings');

function tabs(active) {
  const items = [
    can(state.me, 'settings.manage') && { id: 'flags', href: '#/settings', label: t('settings.flags') },
    can(state.me, 'audit.view') && { id: 'audit', href: '#/settings/audit', label: t('audit.title') },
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

async function audit(main, page = 1) {
  const res = await api.listAuditLog({ page, pageSize: 20 });
  render(main, html`<div class="page-head"><h1 tabindex="-1">${t('settings.title')}</h1></div>${tabs('audit')}
<section>
  <h2 id="audit-h">${t('audit.title')}</h2>
  <p class="lede">${t('audit.intro')}</p>
  ${res.items.length ? html`<div class="table-wrap" tabindex="0" role="region" aria-labelledby="audit-h"><table class="table">
    <thead><tr><th scope="col">${t('audit.when')}</th><th scope="col">${t('audit.who')}</th><th scope="col">${t('audit.what')}</th><th scope="col">${t('audit.item')}</th><th scope="col">${t('audit.reason')}</th></tr></thead>
    <tbody>${res.items.map((e) => html`<tr>
      <td><time datetime="${e.at}">${fmtDateTime(e.at)}</time></td>
      <td>${nameOf(person(e.actorId))}<br><span class="muted">${e.actorRole ? t(`role.${e.actorRole}`) : ''}</span></td>
      <td><code dir="ltr">${e.action}</code><br><span class="muted" dir="ltr" lang="en">${e.summary || ''}</span></td>
      <td><span dir="ltr">${e.entityType}:${e.entityId}</span></td>
      <td dir="auto">${e.reason || ''}</td>
    </tr>`)}</tbody>
  </table></div>${pager(res, 'audit-page')}` : emptyState(t('audit.empty'))}
</section>`);
}

export async function render_(main, params = {}) {
  const me = state.me;
  const wantAudit = params.sub === 'audit' || !can(me, 'settings.manage');
  if (wantAudit && can(me, 'audit.view')) return audit(main, Number(params.page) || 1);
  return flags(main);
}
export { render_ as render };
