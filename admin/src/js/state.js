// Small app state: signed-in user, lookups (people, sections, places), UI language.
import { api } from './api/index.js';
import { APP_CONFIG } from './config/app-config.js';
import { applyServerFlags } from './config/feature-flags.js';
import { treeOrder, pathName, isSelectable } from './domain/taxonomy.js';
import { placeLabel } from './domain/places.js';
import { can as canUser } from './config/permissions.js';
import { setLang, getLang, UI_LANGS, dir } from './i18n/index.js';

const LANG_KEY = 'pn.admin.uiLang';

export const state = { me: null, people: [], sections: [], places: [], contentTypes: [], roles: [] };

/**
 * THE central permission helper for screens, buttons and menu items: can('article.publish'), can(['a', 'b']) = any of.
 * Based on the effective permissions (role + direct grants) the server returned for the signed-in person.
 * A convenience only, never security: the server (C# Admin.Api; today the mock) is the real gatekeeper.
 */
export const can = (code) => canUser(state.me, code);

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
    [state.people, state.sections, state.places, state.contentTypes, state.roles] = await Promise.all([api.listPeople(), api.listSections(), api.listPlaces(), api.listContentTypes(), api.listRoles()]);
    try { applyServerFlags(await api.listFeatureFlags()); } catch { /* flags fall back to config */ }
  } catch (e) {
    if (e.status === 401) state.me = null; else throw e;
  }
  return state.me;
}
export function clearSession() { state.me = null; state.people = []; state.roles = []; }

/** Role name in the UI language (roles are data since v0.10.0; names are edited in the Roles tab). */
export const roleName = (id) => state.roles.find((r) => r.id === id)?.name?.[getLang()] || state.roles.find((r) => r.id === id)?.name?.en || id || '';

export const person = (id) => state.people.find((p) => p.id === id);
export const sectionName = (id) => state.sections.find((s) => s.id === id)?.name?.[getLang()] || id;
/** "Politics › Iran": the full path, used in pickers and lists so a subcategory is never ambiguous. */
export const sectionPath = (id) => pathName(state.sections, id, getLang());
/** Picker options in tree order: categories that can be chosen now, plus the ones the story already has. */
export const sectionOptions = (keep = []) => treeOrder(state.sections).filter((s) => keep.includes(s.id) || isSelectable(state.sections, s.id));
export const typeName = (id) => state.contentTypes.find((c) => c.id === id)?.name?.[getLang()] || id || '';
/** Content types for a picker: active ones, plus the story's current type even if it was deactivated. */
export const typeOptions = (keep) => state.contentTypes.filter((c) => c.active || c.id === keep);
export const placeName = (id) => state.places.find((p) => p.id === id)?.name?.[getLang()] || id || '';
/** Location picker label with its region ("Kermanshah (Iran)") so two places with the same name stay apart. */
export const placeLabelOf = (id) => placeLabel(state.places.find((p) => p.id === id), getLang()) || id || '';
/** Locations for a picker: active ones in display order, plus the story's current location even if it was switched off. */
export const placeOptions = (keep) => state.places.filter((p) => p.active !== false || p.id === keep);
