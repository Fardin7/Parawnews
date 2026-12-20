// Role -> permission matrix and ownership rules.
// UX ONLY in this stage: the browser hides what a role may not do. Real enforcement is
// SERVER-SIDE, NOT BUILT YET (feature flag `serverPermissions`). The same names are used as
// `x-permission` in contracts/openapi.yaml so the .NET back end can enforce the identical matrix.
// Pure module: no DOM, no storage (unit-tested in admin/test/permissions.test.mjs).

export const ROLES = ['reporter', 'editor', 'chief', 'admin'];

const R = 'reporter', E = 'editor', C = 'chief', A = 'admin';

export const PERMISSIONS = Object.freeze({
  'dashboard.view':      [R, E, C, A],
  'article.view.own':    [R],
  'article.view.all':    [E, C, A],
  'article.create':      [R, E, C],
  'article.edit.own':    [R],          // own drafts only (see canEditArticle)
  'article.edit.any':    [E, C],
  'article.submit':      [R, E, C],
  'article.approve':     [E, C],
  'article.sendBack':    [E, C],
  'article.schedule':    [E, C],
  'article.publish':     [E, C],
  'article.unpublish':   [E, C],
  'article.restore':     [E, C],
  'article.moveSection': [E, C],
  'article.correct':     [E, C],       // edit a published story (correction note required)
  'correction.approve':  [C],
  'breaking.flag':       [R, E, C],
  'breaking.confirm':    [C],
  'breaking.withdraw':   [E, C],       // take an item off the ticker (reason required)
  'workflow.override':   [C],
  'translation.edit':    [R, E, C],
  'translation.approve': [E, C],       // plus: must be a native reviewer for that language
  'version.view':        [R, E, C, A],
  'version.restore':     [E, C],
  'media.view':          [R, E, C, A],
  'media.upload':        [R, E, C],
  'media.archive':       [E, C, A],
  'section.view':        [E, C, A],
  'section.manage':      [C, A],       // categories + subcategories: create, rename, move, reorder, (de)activate
  'contentType.manage':  [C, A],       // content types (News, Article, Report, ...): create, rename, reorder, (de)activate
  'place.manage':        [C, A],       // locations (map places): create, rename, move coordinates, reorder, (de)activate
  'user.manage':         [A],
  'audit.view':          [E, C, A],
  'settings.manage':     [A],
  'record.hardDelete':   [A],          // never offered on normal screens
  'source.confidential.view': [E, C], // plus the story's own author; NOT administrators (they run accounts, not stories)
});

/** All permissions a role holds (what GET /auth/me returns as `permissions`). */
export function permissionsFor(role) {
  return Object.keys(PERMISSIONS).filter((p) => PERMISSIONS[p].includes(role));
}

/** can(user, 'article.publish') or can(user, ['a', 'b']) = any of. */
export function can(user, perm) {
  if (!user || !user.active || !ROLES.includes(user.role)) return false;
  const list = Array.isArray(perm) ? perm : [perm];
  return list.some((p) => (PERMISSIONS[p] || []).includes(user.role));
}

const OWN_EDITABLE = ['draft'];

export function canViewArticle(user, article) {
  if (can(user, 'article.view.all')) return true;
  return can(user, 'article.view.own') && article.authorId === user.id;
}

export function canEditArticle(user, article) {
  if (!article) return false;
  if (article.status === 'published') return can(user, 'article.correct');
  if (can(user, 'article.edit.any')) return true;
  return can(user, 'article.edit.own') && article.authorId === user.id && OWN_EDITABLE.includes(article.status);
}

/** Confidential sources (names + notes) are shown only to editors, the chief editor and the story's author. */
export function canSeeConfidential(user, article) {
  if (!user || !article) return false;
  return can(user, 'source.confidential.view') || (can(user, 'article.view.own') && article.authorId === user.id);
}

/** Approving a language version needs the role AND native-reviewer status for that language. */
export function canApproveTranslation(user, language) {
  return can(user, 'translation.approve') && (user.reviewLanguages || []).includes(language);
}

/** Left menu: max six items; each role only sees what it can use. */
export const NAV = Object.freeze([
  { id: 'dashboard', perm: 'dashboard.view', icon: 'grid' },
  { id: 'articles', perm: ['article.view.own', 'article.view.all'], icon: 'doc' },
  { id: 'media', perm: 'media.view', icon: 'image' },
  { id: 'sections', perm: 'section.view', icon: 'layers' },
  { id: 'users', perm: 'user.manage', icon: 'users' },
  { id: 'settings', perm: ['audit.view', 'settings.manage'], icon: 'gear' },
]);

export const navFor = (user) => NAV.filter((n) => can(user, n.perm));
