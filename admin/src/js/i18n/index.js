// UI language (fa default, en) + locale-aware formatting. Content languages (fa/en/de) are separate.
import fa from './fa.js';
import en from './en.js';

export const DICTS = { fa, en };
const META = {
  fa: { dir: 'rtl', locale: 'fa-IR' },   // fa-IR => Solar Hijri calendar + Persian digits via Intl
  en: { dir: 'ltr', locale: 'en-GB' },
};
let lang = 'fa';

export const UI_LANGS = Object.keys(DICTS);
export function setLang(l) { if (DICTS[l]) lang = l; return lang; }
export const getLang = () => lang;
export const dir = (l = lang) => META[l].dir;
export const locale = (l = lang) => META[l].locale;
export const fill = (tpl, vars = {}) => tpl.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
/** t('key', {vars}). Missing keys fall back to English, then to the key itself (visible in review). */
export const t = (key, vars) => fill(DICTS[lang][key] ?? DICTS.en[key] ?? key, vars);

const fmtCache = new Map();
const fmt = (opts) => {
  const k = lang + JSON.stringify(opts);
  if (!fmtCache.has(k)) fmtCache.set(k, new Intl.DateTimeFormat(locale(), opts));
  return fmtCache.get(k);
};
export const fmtDateTime = (iso) => (iso ? fmt({ dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '');
export const fmtDate = (iso) => (iso ? fmt({ dateStyle: 'medium' }).format(new Date(iso)) : '');
export const fmtNum = (n, opts) => new Intl.NumberFormat(locale(), opts).format(n);
/** Pick a person's display name in the UI language. */
export const nameOf = (person) => (person ? person.displayName?.[lang] || person.displayName?.en || person.id : '');
