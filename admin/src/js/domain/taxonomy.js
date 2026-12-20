// Categories (sections with nested subcategories) and content types (News, Article, Report, ... added by editors).
// Pure rules shared by the screens AND the mock adapter, so both refuse the same input (unit-tested in
// admin/test/taxonomy.test.mjs). The future .NET Admin.Api must apply the same rules.
//
// Category tree: a category has `parentId` (null = top level) and `order` among its siblings. Depth is limited
// to MAX_DEPTH levels (category > subcategory > sub-subcategory). Nothing is ever deleted: a category or type is
// deactivated, existing stories keep it, and an inactive category also hides its subcategories from pickers.

export const LANGS = ['fa', 'en', 'de'];
export const MAX_DEPTH = 3;
export const NAME_MAX = 60;
export const SLUG_MAX = 60;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Web-address slug from a (usually English) name: lowercase Latin letters, digits and single hyphens. */
export function slugify(s = '') {
  return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, SLUG_MAX).replace(/-+$/, '');
}

/**
 * Names in all three languages + a unique slug. `others` = the other items of the same kind (slug uniqueness
 * is global per kind, because the slug is part of the public web address).
 * @returns {null | Record<string, string>} i18n error keys per field (`name.fa`, `slug`)
 */
export function validateTermInput(input = {}, others = []) {
  const errors = {};
  for (const l of LANGS) {
    const v = String(input.name?.[l] ?? '').trim();
    if (!v) errors[`name.${l}`] = 'tax.val.name';
    else if (v.length > NAME_MAX) errors[`name.${l}`] = 'tax.val.nameLong';
  }
  const slug = String(input.slug ?? '').trim();
  if (!slug || slug.length > SLUG_MAX || !SLUG_RE.test(slug)) errors.slug = 'tax.val.slug';
  else if (others.some((o) => o.slug === slug)) errors.slug = 'tax.val.slugTaken';
  return Object.keys(errors).length ? errors : null;
}

const byId = (list, id) => list.find((x) => x.id === id);

/** Parent, grandparent, ... (nearest first). Stops on a broken or circular chain. */
export function ancestors(list, id) {
  const out = [];
  const seen = new Set([id]);
  let cur = byId(list, id);
  while (cur?.parentId && !seen.has(cur.parentId)) {
    seen.add(cur.parentId);
    cur = byId(list, cur.parentId);
    if (!cur) break;
    out.push(cur);
  }
  return out;
}
export const depthOf = (list, id) => ancestors(list, id).length + 1;
export const childrenOf = (list, parentId) => sortSiblings(list.filter((x) => (x.parentId || null) === (parentId || null)));

/** Every id below `id` (children, grandchildren, ...). */
export function descendants(list, id) {
  const out = [];
  const walk = (pid) => { for (const c of list.filter((x) => x.parentId === pid)) { if (!out.includes(c.id) && c.id !== id) { out.push(c.id); walk(c.id); } } };
  walk(id);
  return out;
}
/** Levels in the subtree starting at `id` (1 = no subcategories). */
export function subtreeHeight(list, id) {
  const kids = list.filter((x) => x.parentId === id);
  return 1 + (kids.length ? Math.max(...kids.map((k) => subtreeHeight(list, k.id))) : 0);
}

/**
 * Can `id` (undefined when creating) sit under `parentId`? Checks existence, cycles and the depth limit
 * (the whole subtree moves with it).
 * @returns {null | 'tax.val.parentMissing' | 'tax.val.parentCycle' | 'tax.val.depth'}
 */
export function checkParent(list, id, parentId) {
  if (!parentId) return null;
  if (!byId(list, parentId)) return 'tax.val.parentMissing';
  if (id && (parentId === id || descendants(list, id).includes(parentId))) return 'tax.val.parentCycle';
  const height = id ? subtreeHeight(list, id) : 1;
  if (depthOf(list, parentId) + height > MAX_DEPTH) return 'tax.val.depth';
  return null;
}

/** Usable for a new choice: the category and all its parents are active. */
export function isSelectable(list, id) {
  const s = byId(list, id);
  return Boolean(s?.active) && ancestors(list, id).every((a) => a.active);
}

export function sortSiblings(list) {
  return [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || String(a.id).localeCompare(String(b.id)));
}

/** Depth-first tree order with `depth` (1-based), for tables and pickers. */
export function treeOrder(list) {
  const out = [];
  const seen = new Set();
  const walk = (pid, depth) => {
    for (const s of childrenOf(list, pid)) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      out.push({ ...s, depth });
      walk(s.id, depth + 1);
    }
  };
  walk(null, 1);
  for (const s of list) if (!seen.has(s.id)) out.push({ ...s, depth: 1 }); // orphan (parent missing): still listed
  return out;
}

/** "Politics › Iran" in the given language (falls back to Persian, then the id). */
export function pathName(list, id, lang, sep = ' › ') {
  const s = byId(list, id);
  if (!s) return id || '';
  const label = (x) => x.name?.[lang] || x.name?.fa || x.id;
  return [...ancestors(list, id).reverse(), s].map(label).join(sep);
}

/** The top-level category a story ends up in (public site sections). */
export function rootOf(list, id) {
  const chain = ancestors(list, id);
  return chain.length ? chain[chain.length - 1].id : id;
}

export function nextOrder(list, parentId = null) {
  const sibs = list.filter((x) => (x.parentId || null) === (parentId || null));
  return sibs.length ? Math.max(...sibs.map((x) => x.order ?? 0)) + 1 : 1;
}

/**
 * Sibling ids after moving `id` one place up or down, or null when it is already at that end.
 * Works for categories (siblings = same parent) and content types (flat list, no parentId).
 */
export function movedOrder(list, id, direction) {
  const item = byId(list, id);
  if (!item) return null;
  const sibs = childrenOf(list, item.parentId || null).map((x) => x.id);
  const i = sibs.indexOf(id);
  const j = direction === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= sibs.length) return null;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  return sibs;
}

/** A reorder request must name exactly the current siblings, each once. */
export function checkReorder(list, parentId, orderedIds) {
  const sibs = list.filter((x) => (x.parentId || null) === (parentId || null)).map((x) => x.id).sort();
  const ids = Array.isArray(orderedIds) ? orderedIds : [];
  return ids.length === sibs.length && new Set(ids).size === ids.length && [...ids].sort().every((x, i) => x === sibs[i]);
}
