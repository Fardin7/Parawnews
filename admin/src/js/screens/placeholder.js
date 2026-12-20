// Calm placeholder for screens that arrive in later build phases (development checkpoint only).
import { html, icon, render } from '../ui/dom.js';
import { t, fmtNum } from '../i18n/index.js';

export function renderPlaceholder(main, { titleText, phase }) {
  render(main, html`<div class="page-head"><h1 tabindex="-1">${titleText}</h1></div>
<div class="placeholder">${icon('info')}<p>${t('placeholder.body', { phase: fmtNum(phase) })}</p>
<a class="btn btn--secondary" href="#/dashboard">${icon('back', { dir: true })}${t('placeholder.back')}</a></div>`);
}
