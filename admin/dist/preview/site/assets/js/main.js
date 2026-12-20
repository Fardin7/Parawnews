/* ParawNews front-end behaviour.
   Plain JavaScript, no dependencies, progressive enhancement:
   every page works and every link navigates without JS.
   No analytics, no tracking, no storage of personal data. */
(() => {
  'use strict';
  const doc = document.documentElement;
  doc.classList.add('js');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  let I18N = {};
  try { I18N = JSON.parse(document.getElementById('pn-i18n').textContent); } catch (e) { /* strings fall back to keys */ }
  const t = (key) => I18N[key] || key;
  const mqMobile = window.matchMedia('(max-width: 599.98px)');

  /* ---------- mobile navigation drawer ---------- */
  const toggle = $('.menu-toggle');
  const nav = $('#site-nav');
  if (toggle && nav) {
    const setOpen = (open) => {
      toggle.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
      toggle.querySelector('.vh').textContent = open ? t('close') : t('menu');
      $('.icon-menu', toggle).hidden = open;
      $('.icon-close', toggle).hidden = !open;
    };
    toggle.addEventListener('click', () => {
      const open = toggle.getAttribute('aria-expanded') !== 'true';
      setOpen(open);
      if (open) { const first = $('a, input, button', nav); first && first.focus(); }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') { setOpen(false); toggle.focus(); }
    });
  }

  /* ---------- breaking ticker: dismiss for this page view ---------- */
  $$('[data-ticker-dismiss]').forEach((btn) => btn.addEventListener('click', () => {
    const bar = btn.closest('.ticker');
    bar.hidden = true;
    const main = $('#main'); main && main.focus();
  }));

  /* ---------- map: markers/chips open a place panel ---------- */
  $$('[data-map]').forEach((map) => {
    const panel = $('#' + map.dataset.panel);
    if (!panel) return;
    const all = $$(`[data-place][data-map-id="${map.id}"]`); // markers + chips that drive this map
    const places = $$('.map-panel__place', panel);
    const empty = $('.map-panel__empty', panel);
    let lastTrigger = null;

    const open = (id, trigger) => {
      lastTrigger = trigger || lastTrigger;
      all.forEach((el) => el.setAttribute('aria-expanded', String(el.dataset.place === id)));
      places.forEach((p) => { p.hidden = p.dataset.placePanel !== id; });
      if (empty) empty.hidden = true;
      panel.hidden = false;
      panel.classList.add('is-open');
      const h = $(`[data-place-panel="${id}"] h3`, panel);
      if (h) h.focus({ preventScroll: !mqMobile.matches && map.dataset.variant === 'full' });
    };
    const close = () => {
      all.forEach((el) => el.setAttribute('aria-expanded', 'false'));
      places.forEach((p) => { p.hidden = true; });
      panel.classList.remove('is-open');
      if (empty) empty.hidden = false; else panel.hidden = true;
      if (lastTrigger) lastTrigger.focus();
    };
    all.forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); open(el.dataset.place, el); }));
    $$('[data-panel-close]', panel).forEach((b) => b.addEventListener('click', close));
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    // optional deep link: map.html#place=tehran
    const m = location.hash.match(/place=([a-z-]+)/);
    if (m && map.dataset.variant === 'full') open(m[1]);
    if (map.dataset.default && !mqMobile.matches) {
      const d = all.find((el) => el.dataset.place === map.dataset.default);
      if (d) { all.forEach((el) => el.setAttribute('aria-expanded', String(el === d))); places.forEach((p) => { p.hidden = p.dataset.placePanel !== map.dataset.default; }); if (empty) empty.hidden = true; panel.hidden = false; }
    }
  });

  /* ---------- form validation (newsletter + contact) ---------- */
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const icon = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 17h.01"/></svg>';
  function setError(input, msg) {
    const field = input.closest('.field') || input.parentElement;
    const id = input.id + '-error';
    let el = document.getElementById(id);
    if (msg) {
      if (!el) { el = document.createElement('p'); el.id = id; el.className = 'field__error'; (input.closest('.newsletter__row') || input).insertAdjacentElement('afterend', el); }
      el.innerHTML = icon; el.append(document.createTextNode(msg)); // msg comes from our own i18n table, appended as text
      input.setAttribute('aria-invalid', 'true');
      const ids = new Set((input.getAttribute('aria-describedby') || '').split(' ').filter(Boolean)); ids.add(id);
      input.setAttribute('aria-describedby', Array.from(ids).join(' '));
      field.classList.add('field--error');
    } else {
      if (el) el.remove();
      input.removeAttribute('aria-invalid');
      const ids = (input.getAttribute('aria-describedby') || '').split(' ').filter((x) => x && x !== id);
      ids.length ? input.setAttribute('aria-describedby', ids.join(' ')) : input.removeAttribute('aria-describedby');
      field.classList.remove('field--error');
    }
  }
  const rules = {
    email: (v) => (!v ? t('errEmailRequired') : EMAIL.test(v) ? '' : t('errEmailInvalid')),
    name: (v) => (v ? '' : t('errNameRequired')),
    topic: (v) => (v ? '' : t('errTopicRequired')),
    message: (v) => (!v ? t('errMessageRequired') : v.length < 20 ? t('errMessageShort') : ''),
    consent: (_, el) => (el.checked ? '' : t('errConsent')),
  };
  $$('form[data-validate]').forEach((form) => {
    const fields = $$('[data-rule]', form);
    const status = $('[data-form-status]', form);
    fields.forEach((f) => {
      const ev = f.type === 'checkbox' || f.tagName === 'SELECT' ? 'change' : 'blur';
      // Only re-check fields already marked invalid. Validating on first blur would insert an
      // error above the submit button mid-click, shift the layout and swallow the click.
      f.addEventListener(ev, () => { if (f.getAttribute('aria-invalid') === 'true') setError(f, rules[f.dataset.rule](f.value.trim(), f)); });
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault(); // prototype: never submits anywhere
      const errors = [];
      fields.forEach((f) => { const msg = rules[f.dataset.rule](f.value.trim(), f); setError(f, msg); if (msg) errors.push([f, msg]); });
      const summary = $('[data-error-summary]', form);
      if (summary) {
        const list = $('ul', summary); list.textContent = '';
        errors.forEach(([f, msg]) => { const li = document.createElement('li'); const a = document.createElement('a'); a.href = '#' + f.id; a.textContent = msg; a.addEventListener('click', (ev) => { ev.preventDefault(); f.focus(); }); li.append(a); list.append(li); });
        summary.hidden = errors.length === 0;
        if (errors.length) { summary.focus(); }
      } else if (errors.length) { errors[0][0].focus(); }
      if (status) {
        status.hidden = errors.length > 0;
        if (!errors.length) { form.reset(); status.focus(); }
      }
    });
  });

  /* ---------- ad / paywall slot preview (?slots=1 or prototype toggle) ---------- */
  const slotToggle = $('#slot-toggle');
  const params = new URLSearchParams(location.search);
  const setSlots = (on) => { doc.classList.toggle('show-slots', on); $$('.slot').forEach((s) => s.setAttribute('aria-hidden', String(!on))); if (slotToggle) slotToggle.checked = on; };
  setSlots(params.get('slots') === '1');
  if (slotToggle) slotToggle.addEventListener('change', () => {
    setSlots(slotToggle.checked);
    const u = new URL(location.href); slotToggle.checked ? u.searchParams.set('slots', '1') : u.searchParams.delete('slots');
    history.replaceState(null, '', u);
    // keep the flag when clicking around the prototype
    $$('a[href$=".html"]').forEach((a) => { const h = new URL(a.href); slotToggle.checked ? h.searchParams.set('slots', '1') : h.searchParams.delete('slots'); a.href = h.href; });
  });
  if (params.get('slots') === '1') $$('a[href$=".html"]').forEach((a) => { const h = new URL(a.href); if (h.origin === location.origin) { h.searchParams.set('slots', '1'); a.href = h.href; } });

  /* ---------- follow buttons: placeholders ---------- */
  $$('[data-follow]').forEach((b) => b.addEventListener('click', () => { const n = $('#follow-note'); if (n) { n.classList.add('is-flash'); n.focus(); } }));

  /* ---------- client-side sample search (search.html) ---------- */
  const out = $('#search-results');
  const idx = $('#search-index');
  if (out && idx) {
    const data = JSON.parse(idx.textContent);
    const q = (params.get('q') || '').trim();
    const input = $('#search-page-q'); if (input) input.value = q;
    const summary = $('#search-summary');
    if (q) {
      const needle = q.toLocaleLowerCase();
      const hits = data.filter((d) => (d.h + ' ' + d.s + ' ' + d.sec + ' ' + d.place).toLocaleLowerCase().includes(needle));
      summary.textContent = (hits.length ? t('searchResults') : t('searchNone')).replace('{n}', hits.length.toLocaleString(doc.lang)).replace('{q}', q);
      hits.forEach((d) => { // built with DOM APIs + textContent: the query is never injected as HTML
        const li = document.createElement('li'); li.className = 'card card--text';
        const h = document.createElement('h2'); h.className = 'card__title'; const a = document.createElement('a'); a.href = d.url; a.textContent = d.h; h.append(a);
        const meta = document.createElement('div'); meta.className = 'card__meta';
        const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = d.sec; const time = document.createElement('span'); time.textContent = d.date; meta.append(tag, time);
        const p = document.createElement('p'); p.className = 'card__standfirst'; p.textContent = d.s;
        li.append(h, meta, p); out.append(li);
      });
    }
  }
})();
