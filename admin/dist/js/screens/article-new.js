// "New article": one small decision (section + place), then straight into the editor.
import { html, icon, render } from '../ui/dom.js';
import { t } from '../i18n/index.js';
import { state, sectionName, placeName } from '../state.js';
import { api } from '../api/index.js';

export const title = () => t('new.title');

export async function render_(main) {
  const active = state.sections.filter((s) => s.active);
  render(main, html`<div class="page-head"><h1 tabindex="-1">${t('new.title')}</h1></div>
<form class="card form-narrow" data-form="new-article" novalidate>
  <p class="lede">${t('new.intro')}</p>
  <div class="field"><label class="field__label" for="na-section">${t('move.primary')}</label>
    <select class="select" id="na-section" name="section" required>${active.map((s) => html`<option value="${s.id}">${sectionName(s.id)}</option>`)}</select></div>
  <div class="field"><label class="field__label" for="na-second">${t('move.secondary')}</label>
    <select class="select" id="na-second" name="second"><option value="">${t('move.none')}</option>${active.map((s) => html`<option value="${s.id}">${sectionName(s.id)}</option>`)}</select>
    <p class="field__error" id="na-error" hidden></p></div>
  <div class="field"><label class="field__label" for="na-place">${t('new.place')}</label>
    <select class="select" id="na-place" name="place"><option value="">${t('new.noPlace')}</option>${state.places.map((p) => html`<option value="${p.id}">${placeName(p.id)}</option>`)}</select></div>
  <div class="form-actions">
    <button class="btn btn--primary btn--lg" type="submit">${icon('edit')}${t('new.start')}</button>
    <a class="btn btn--ghost" href="#/dashboard">${t('move.cancel')}</a>
  </div>
</form>`);
}
export { render_ as render };

export async function submitNew(form) {
  const section = form.section.value;
  const second = form.second.value;
  const err = form.querySelector('#na-error');
  if (second && second === section) {
    err.hidden = false;
    render(err, html`${icon('alert')}<span>${t('move.same')}</span>`);
    form.second.setAttribute('aria-invalid', 'true');
    form.second.focus();
    return;
  }
  const a = await api.createArticle({ sectionIds: second ? [section, second] : [section], place: form.place.value ? { placeId: form.place.value } : undefined });
  location.hash = `#/articles/${a.id}`;
}
