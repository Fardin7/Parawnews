// Sections (phase 5): the six sections with published / unpublished / in-progress counts. Editors and the chief
// editor open the stories of a section from here (published or not) and publish or unpublish them in the editor.
// Only the administrator activates or deactivates a section (section.manage). Nothing is ever deleted.
import { html, icon, render, $ } from '../ui/dom.js';
import { t, fmtNum, getLang } from '../i18n/index.js';
import { can } from '../config/permissions.js';
import { toast, hint } from '../ui/components.js';
import { state } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('nav.sections');

const listLink = (id, status) => `#/articles?section=${encodeURIComponent(id)}${status ? `&status=${status}` : ''}`;
let current = [];

export async function render_(main) {
  current = await api.listSections();
  if (!main.isConnected) return;
  const manage = can(state.me, 'section.manage');
  const l = getLang();
  render(main, html`<div class="page-head"><div><h1 tabindex="-1">${t('nav.sections')}</h1><p class="muted">${t('sec.intro')}</p></div></div>
  ${hint('sections', t('sec.hintTitle'), manage ? t('sec.hintAdmin') : t('sec.hintEditor'))}
  <div class="table-wrap" tabindex="0" role="region" aria-labelledby="sec-table-cap"><table class="table">
    <caption id="sec-table-cap" class="vh">${t('nav.sections')}</caption>
    <thead><tr><th scope="col">${t('sec.col.name')}</th><th scope="col">${t('sec.col.published')}</th><th scope="col">${t('sec.col.unpublished')}</th><th scope="col">${t('sec.col.inProgress')}</th><th scope="col">${t('sec.col.state')}</th>${manage ? html`<th scope="col">${t('list.col.actions')}</th>` : ''}</tr></thead>
    <tbody>${current.map((s) => html`<tr data-section="${s.id}">
      <th scope="row"><a href="${listLink(s.id)}">${s.name[l] || s.name.fa}</a><br><span class="muted">${s.description?.[l] || ''}</span></th>
      <td><a href="${listLink(s.id, 'published')}" aria-label="${t('sec.aria.published', { n: fmtNum(s.counts.published), name: s.name[l] })}">${fmtNum(s.counts.published)}</a></td>
      <td><a href="${listLink(s.id, 'unpublished')}" aria-label="${t('sec.aria.unpublished', { n: fmtNum(s.counts.unpublished), name: s.name[l] })}">${fmtNum(s.counts.unpublished)}</a></td>
      <td>${fmtNum(s.counts.inProgress)}</td>
      <td>${s.active ? html`<span class="badge badge--approved">${t('sec.active')}</span>` : html`<span class="badge badge--unpublished">${t('sec.inactive')}</span>`}</td>
      ${manage ? html`<td><button type="button" class="btn btn--secondary btn--sm" data-action="sec-toggle" data-id="${s.id}" aria-haspopup="dialog">${s.active ? t('sec.deactivate') : t('sec.activate')}<span class="vh">: ${s.name[l]}</span></button></td>` : ''}
    </tr>`)}</tbody>
  </table></div>
  ${manage ? '' : html`<p class="field__hint">${icon('lock')}${t('sec.onlyAdmin')}</p>`}
  <dialog class="dialog" id="sec-dialog" aria-labelledby="sec-d-title"><form method="dialog" data-form="sec-toggle"></form></dialog>`);
}
export { render_ as render };

let pendingId = null;
export function openToggle(id) {
  const s = current.find((x) => x.id === id);
  if (!s) return;
  pendingId = id;
  const name = s.name[getLang()];
  render($('#sec-dialog form'), html`<h2 id="sec-d-title">${s.active ? t('sec.deactivate') : t('sec.activate')}: ${name}</h2>
    <p>${s.active ? t('sec.deactivateHelp') : t('sec.activateHelp')}</p>
    <div class="dialog__actions"><button class="btn btn--primary" type="submit" value="ok">${s.active ? t('sec.deactivate') : t('sec.activate')}</button>
    <button class="btn btn--ghost" type="submit" value="cancel">${t('move.cancel')}</button></div>`);
  $('#sec-dialog').showModal();
}

export async function submitToggle(form, submitter) {
  $('#sec-dialog').close();
  const s = current.find((x) => x.id === pendingId);
  pendingId = null;
  if (submitter?.value !== 'ok' || !s) return;
  try {
    await api.updateSection(s.id, { active: !s.active }, { revision: s.revision });
    state.sections = await api.listSections(); // the editor's section lists follow at once
    toast(t(s.active ? 'sec.done.deactivated' : 'sec.done.activated', { name: s.name[getLang()] }), 'success');
  } catch (e) {
    const k = `err.${e?.problem?.code}`;
    toast(t(k) === k ? t('err.generic') : t(k), 'info');
  }
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
