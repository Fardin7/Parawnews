// Shared UI pieces. All return html`` (escaped by default).
import { html, icon, nextId, $ } from './dom.js';
import { t, fmtNum } from '../i18n/index.js';
import { isEnabled } from '../config/feature-flags.js';

/** Workflow status badge: text + shape, never colour alone. */
export const statusBadge = (status) => html`<span class="badge badge--${status}">${t(`status.${status}`)}</span>`;

/** Per-language status chip, e.g. "FA · Approved". */
export const langChip = (lang, status) =>
  html`<span class="lchip lchip--${status}" title="${t(`lang.${lang}`)}: ${t(`tstatus.${status}`)}"><span class="lchip__lang" lang="en">${lang.toUpperCase()}</span><span class="vh">${t(`lang.${lang}`)}</span> <span class="lchip__st">${t(`tstatus.${status}`)}</span></span>`;

/**
 * THE single "unfinished feature" control (rule from Hedi): disabled, same grey style, same label,
 * tooltip explaining it is planned. Stays focusable (aria-disabled, not disabled) so keyboard and
 * screen-reader users can reach the explanation. If the flag is ON, renders `enabled` instead.
 */
export function notConnected(flag, label, { iconName = 'plug', block = false, enabled = null } = {}) {
  if (isEnabled(flag) && enabled) return enabled;
  const tipId = nextId('nc-tip');
  return html`<span class="nc${block ? ' nc--block' : ''}" data-nc="${flag}">
  <button type="button" class="btn btn--nc${block ? ' btn--block' : ''}" aria-disabled="true" aria-describedby="${tipId}">
    ${icon(iconName)}<span>${label}</span><span class="nc__badge">${t('nc.label')}</span>
  </button>
  <span class="nc__tip" role="tooltip" id="${tipId}">${t(`nc.tip.${flag}`)}</span>
</span>`;
}

/** Inline status line for unfinished non-button capabilities (e.g. server-side permission checks). */
export function notConnectedNote(flag, label) {
  if (isEnabled(flag)) return '';
  const tipId = nextId('nc-tip');
  return html`<span class="nc nc--note" data-nc="${flag}">
  <span class="nc__note" tabindex="0" aria-describedby="${tipId}">${icon('plug')}<span>${label}:</span> <span class="nc__badge">${t('nc.label')}</span></span>
  <span class="nc__tip" role="tooltip" id="${tipId}">${t(`nc.tip.${flag}`)}</span>
</span>`;
}

/** Short, dismissible first-time hint. Dismissal is remembered per hint id in this browser. */
const HINT_KEY = 'pn.admin.hints.dismissed';
const dismissed = () => { try { return JSON.parse(localStorage.getItem(HINT_KEY) || '[]'); } catch { return []; } };
export function hint(id, title, body) {
  if (dismissed().includes(id)) return '';
  return html`<aside class="hint" data-hint="${id}" aria-labelledby="hint-${id}">
  ${icon('info')}
  <div class="hint__body"><h2 class="hint__title" id="hint-${id}">${title}</h2><p>${body}</p></div>
  <button type="button" class="btn btn--ghost btn--sm" data-action="dismiss-hint" data-hint-id="${id}">${t('hint.dismiss')}</button>
</aside>`;
}
export function dismissHint(id) {
  const list = dismissed();
  if (!list.includes(id)) localStorage.setItem(HINT_KEY, JSON.stringify([...list, id]));
}

export const emptyState = (text, iconName = 'inbox') => html`<p class="empty">${icon(iconName)}<span>${text}</span></p>`;

export function pager({ page, pageSize, total }, action) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return '';
  return html`<nav class="pager" aria-label="${t('pager.label')}">
  <button type="button" class="btn btn--secondary btn--sm" data-action="${action}" data-page="${page - 1}" ${page <= 1 ? html`aria-disabled="true" disabled` : ''}>${icon('back', { dir: true })}${t('pager.prev')}</button>
  <span class="pager__status">${t('pager.status', { page: fmtNum(page), pages: fmtNum(pages), total: fmtNum(total) })}</span>
  <button type="button" class="btn btn--secondary btn--sm" data-action="${action}" data-page="${page + 1}" ${page >= pages ? html`aria-disabled="true" disabled` : ''}>${t('pager.next')}${icon('arrow', { dir: true })}</button>
</nav>`;
}

/** Polite live region for status messages ("Saved", "Signed out", ...). */
export function announce(msg) {
  const el = $('#live');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 30);
}

/** Visible toast + live region. */
export function toast(msg, kind = 'info') {
  announce(msg);
  const host = $('#toasts');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  el.textContent = msg;
  host.append(el);
  setTimeout(() => el.remove(), 4000);
}
