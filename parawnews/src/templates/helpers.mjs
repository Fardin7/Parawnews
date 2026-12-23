// Small, dependency-free helpers shared by all templates.
import { readFileSync } from 'node:fs';

export const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fill = (tpl, vars = {}) => tpl.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
export const html = (strings, ...vals) => strings.reduce((out, s, i) => out + s + (i < vals.length ? (Array.isArray(vals[i]) ? vals[i].join('') : vals[i] ?? '') : ''), '');

const load = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
export const LANGS = ['en', 'de', 'fa'];
export const I18N = Object.fromEntries(LANGS.map((l) => [l, load(`i18n/${l}.json`)]));
// `live` = built from the Public API (build-live.mjs); then content holds one language and stories bring their own page data.
export const LIVE = load('content/site.json').live;
// hidden: no longer in the menu or on the map, but older stories still name it.
const ALL_SECTIONS = load('content/sections.json');
export const SECTIONS = ALL_SECTIONS.filter((s) => !s.hidden);
export const STORIES = load('content/stories.json').sort((a, b) => b.published.localeCompare(a.published));
const ALL_PLACES = load('content/places.json');
export const PLACES = ALL_PLACES.filter((p) => !p.hidden);
export const AUTHORS = load('content/authors.json');
export const BREAKING = load('content/breaking.json');
// Editorial rule: breaking items are only displayed once an editor has confirmed them.
export const BREAKING_CONFIRMED = Boolean(BREAKING.confirmedBy && BREAKING.confirmedAt);

/** Context object handed to every template: language, strings, formatters. */
export function makeCtx(lang, page, langs = LANGS) {
  const t = I18N[lang];
  const df = (opts) => new Intl.DateTimeFormat(t.locale, { timeZone: t.timeZone, ...opts });
  // Persian: ICU prints "(+۰۳:۳۰ گرینویچ)"; use a readable label instead ("به وقت تهران").
  const tzOwn = t.lang === 'fa';
  const tz = tzOwn ? {} : { timeZoneName: 'short' };
  const withTz = (f) => (d) => (tzOwn ? `${f.format(d)} ${t.tzLabel}` : f.format(d));
  const long = { format: withTz(df({ day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', ...tz })) };
  const short = df({ day: 'numeric', month: 'short', year: 'numeric' });
  const time = { format: withTz(df({ hour: '2-digit', minute: '2-digit', ...tz })) };
  const num = new Intl.NumberFormat(t.locale);
  return {
    lang, page, t, dir: t.dir,
    langs, // languages in which this page exists
    tr: (key, vars) => fill(t[key] ?? key, vars),
    dateLong: (iso) => long.format(new Date(iso)),
    dateShort: (iso) => short.format(new Date(iso)),
    time: (iso) => time.format(new Date(iso)),
    num: (n) => num.format(n),
    section: (id) => ALL_SECTIONS.find((s) => s.id === id),
    place: (id) => ALL_PLACES.find((p) => p.id === id),
    secName: (id) => ALL_SECTIONS.find((s) => s.id === id).name[lang],
    placeName: (id) => ALL_PLACES.find((p) => p.id === id).name[lang],
    author: (id) => AUTHORS[id][lang],
  };
}

export const storyUrl = (s) => s.url ?? (s.id === BREAKING.id ? 'breaking-article.html' : `article-${s.id}.html`);
export const imgUrl = (s) => s.image?.url ?? `../assets/img/samples/${s.id}.svg`;
export const imgAlt = (ctx, s) => s.image?.alt ?? `${ctx.t.imageAltPrefix} ${s[ctx.lang].caption.replace(/\s*\(.*\)\.?$/, '')}`;
/** Live stories may come without a picture (image: null). */
export const hasImage = (s) => s.image !== null;
export const byPlace = (id) => STORIES.filter((s) => s.place === id);
export const bySection = (id) => STORIES.filter((s) => s.section === id);

/* Inline SVG icons (stroke icons, 24px grid). `dir` icons mirror in RTL via .icon--dir */
const P = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  pin: '<path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6M12 7.5h.01"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 17h.01"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
export const icon = (name, { dir = false, cls = '' } = {}) =>
  `<svg class="icon${dir ? ' icon--dir' : ''}${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name]}</svg>`;

export const LOGO_MARK = `<svg class="brand__mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="32" cy="32" r="30" fill="#C8102E"/><path d="M10 45 L25 24 L32 33 L38 26 L54 45 Z" fill="#fff"/></svg>`;
