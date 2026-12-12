// Preview (phase 5): the story rendered by the PUBLIC site's templates and CSS (see js/preview/frame.js) in an
// iframe, desktop or phone width, Persian / English / German with the right direction. Shows the last SAVED text.
import { html, icon, render, $ } from '../ui/dom.js';
import { t } from '../i18n/index.js';
import { langChip } from '../ui/components.js';
import { liveLanguages } from '../domain/workflow.js';
import { api } from '../api/index.js';

export const title = () => t('pv.title');
const LANGS = ['fa', 'en', 'de'];
const DEVICES = ['desktop', 'mobile'];
let onMsg = null;

export async function render_(main, { id, query = '' }) {
  const q = new URLSearchParams(query);
  const lang = LANGS.includes(q.get('lang')) ? q.get('lang') : 'fa';
  const device = DEVICES.includes(q.get('device')) ? q.get('device') : 'desktop';
  const article = await api.getArticle(id);
  if (!main.isConnected) return undefined;
  const tr = Object.fromEntries(article.translations.map((x) => [x.language, x]));
  const hasText = (l) => tr[l] && tr[l].status !== 'not_started' && tr[l].headline?.trim();
  const live = liveLanguages(article);
  const href = (o) => `#/articles/${id}/preview?${new URLSearchParams({ lang, device, ...o })}`;
  const back = lang === 'fa' ? `#/articles/${id}` : `#/articles/${id}/lang/${lang}`;
  const headline = tr[lang]?.headline || tr.fa.headline;
  const notes = [
    !live.includes(lang) && html`<p class="notice notice--info">${icon('info')}<span>${article.status === 'published' ? t('pv.notLiveLang') : t('pv.notLive')}</span></p>`,
    hasText(lang) && tr[lang].status !== 'approved' && html`<p class="notice notice--warn">${icon('alert')}<span>${t('pv.notApproved')}</span></p>`,
    article.bylineHidden && html`<p class="notice notice--info">${icon('lock')}<span>${t('pv.bylineHidden')}</span></p>`,
  ].filter(Boolean);

  render(main, html`<div class="pv">
  <div class="ed__bar">
    <a class="btn btn--ghost btn--sm" href="${back}">${icon('back', { dir: true })}${t('pv.back')}</a>
    <span class="ed__status">${t('pv.savedOnly')}</span>
  </div>
  <h1 tabindex="-1" class="pv__title">${t('pv.title')}: <span lang="${hasText(lang) ? lang : 'fa'}" dir="auto">${headline}</span></h1>
  <div class="pv__controls">
    <nav aria-label="${t('pv.language')}"><ul class="seg">${LANGS.map((l) => html`<li>${hasText(l)
      ? html`<a class="seg__item" href="${href({ lang: l })}" ${l === lang ? html`aria-current="page"` : ''}>${t(`lang.${l}`)} ${langChip(l, tr[l].status)}</a>`
      : html`<span class="seg__item seg__item--off">${t(`lang.${l}`)} <span class="muted">${t('pv.noText')}</span></span>`}</li>`)}</ul></nav>
    <nav aria-label="${t('pv.device')}"><ul class="seg">${DEVICES.map((d) => html`<li><a class="seg__item" href="${href({ device: d })}" ${d === device ? html`aria-current="page"` : ''}>${icon(d === 'mobile' ? 'phone' : 'monitor')}${t(`pv.${d}`)}</a></li>`)}</ul></nav>
  </div>
  ${notes}
  ${hasText(lang)
    ? html`<div class="pv__stage pv__stage--${device}"><iframe class="pv__frame pv__frame--${device}" id="pv-frame" src="preview.html#${id}/${lang}" title="${t('pv.frameTitle', { lang: t(`lang.${lang}`) })}" loading="eager"></iframe></div>
      <p class="field__hint" id="pv-status" role="status">${t('pv.loading')}</p>`
    : html`<p class="notice notice--info">${icon('info')}<span>${t('pv.noTextLong')}</span></p>`}
  <p class="field__hint">${t('pv.note')}</p>
</div>`);
  onMsg = (e) => {
    if (e.origin !== location.origin || e.source !== $('#pv-frame')?.contentWindow || e.data?.type !== 'pn-preview') return;
    const s = $('#pv-status');
    if (s) s.textContent = e.data.state === 'ready' ? t('pv.ready') : t('pv.failed');
  };
  window.addEventListener('message', onMsg);
  return () => { window.removeEventListener('message', onMsg); onMsg = null; };
}
export { render_ as render };
