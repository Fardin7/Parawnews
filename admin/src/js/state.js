// Small app state: signed-in user, lookups (people, sections, places), UI language.
import { api } from './api/index.js';
import { APP_CONFIG } from './config/app-config.js';
import { setLang, getLang, UI_LANGS, dir } from './i18n/index.js';

const LANG_KEY = 'pn.admin.uiLang';

export const state = { me: null, people: [], sections: [], places: [] };

export function initLang() {
  const saved = localStorage.getItem(LANG_KEY);
  setLang(UI_LANGS.includes(saved) ? saved : APP_CONFIG.defaultUiLang);
  applyLang();
}
export function changeLang(l) {
  setLang(l);
  localStorage.setItem(LANG_KEY, getLang());
  applyLang();
}
function applyLang() {
  document.documentElement.lang = getLang();
  document.documentElement.dir = dir();
}

export async function loadSession() {
  if (!api.hasSession()) { state.me = null; return null; }
  try {
    state.me = await api.getMe();
    [state.people, state.sections, state.places] = await Promise.all([api.listPeople(), api.listSections(), api.listPlaces()]);
  } catch (e) {
    if (e.status === 401) state.me = null; else throw e;
  }
  return state.me;
}
export function clearSession() { state.me = null; state.people = []; }

export const person = (id) => state.people.find((p) => p.id === id);
export const sectionName = (id) => state.sections.find((s) => s.id === id)?.name?.[getLang()] || id;
export const placeName = (id) => state.places.find((p) => p.id === id)?.name?.[getLang()] || id || '';
