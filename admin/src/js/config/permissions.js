// The FIXED permission list (v0.10.0, addendum v4) + the helpers screens use to ask "may this person do X?".
//
// - Administrators combine these permissions into roles (screen "Users and roles" > Roles); they cannot invent new
//   ones. The same codes are the `x-permission` values and the `PermissionCode` enum in contracts/openapi.yaml
//   (a unit test keeps them in step), so the C# / .NET back end enforces the identical list.
// - A user has exactly ONE role. Effective permissions = role permissions + active direct grants (rules in
//   domain/access.js). The server (here: the mock adapter) computes them and returns them as `user.permissions`.
// - UX ONLY in this stage: the browser hides or disables what a person may not do, as a convenience. Real
//   enforcement is SERVER-SIDE, NOT BUILT YET (feature flag `serverPermissions`).
// Pure module: no DOM, no storage (unit-tested in admin/test/permissions.test.mjs).

export const AREAS = Object.freeze(['articles', 'translation', 'breaking', 'media', 'structure', 'users', 'audit']);

export const AREA_NAMES = Object.freeze({
  articles:    { fa: 'خبرها', en: 'Articles', de: 'Beiträge' },
  translation: { fa: 'ترجمه', en: 'Translation', de: 'Übersetzung' },
  breaking:    { fa: 'خبر فوری', en: 'Breaking news', de: 'Eilmeldungen' },
  media:       { fa: 'رسانه', en: 'Media', de: 'Medien' },
  structure:   { fa: 'ساختار (دسته‌ها، نوع‌ها، مکان‌ها)', en: 'Structure (categories, types, locations)', de: 'Struktur (Kategorien, Typen, Orte)' },
  users:       { fa: 'کاربران و امنیت', en: 'Users and security', de: 'Benutzer und Sicherheit' },
  audit:       { fa: 'گزارش فعالیت‌ها', en: 'Audit', de: 'Protokoll' },
});

const P = (code, area, en, fa, de, dangerous = false) => Object.freeze({ code, area, dangerous, name: Object.freeze({ fa, en, de }) });

/** The fixed list, in display order. `dangerous` = Administrator role only, never granted directly (Elena). */
export const PERMISSION_LIST = Object.freeze([
  P('article.read', 'articles', 'Read all stories', 'خواندن همهٔ خبرها', 'Alle Beiträge lesen'),
  P('article.create', 'articles', 'Create stories', 'نوشتن خبر تازه', 'Beiträge anlegen'),
  P('article.edit.own', 'articles', 'Edit own drafts', 'ویرایش پیش‌نویس‌های خود', 'Eigene Entwürfe bearbeiten'),
  P('article.edit.any', 'articles', 'Edit any story, move it between categories, restore versions', 'ویرایش همهٔ خبرها، جابه‌جایی دسته، بازگرداندن نسخه', 'Alle Beiträge bearbeiten, Kategorie ändern, Versionen wiederherstellen'),
  P('article.submit', 'articles', 'Submit for review', 'فرستادن برای بازبینی', 'Zur Prüfung einreichen'),
  P('article.review', 'articles', 'Review and send back with a comment', 'بازبینی و بازگرداندن با یادداشت', 'Prüfen und mit Kommentar zurückgeben'),
  P('article.approve', 'articles', 'Approve stories', 'تأیید خبر', 'Beiträge freigeben'),
  P('article.schedule', 'articles', 'Schedule publishing', 'زمان‌بندی انتشار', 'Veröffentlichung planen'),
  P('article.publish', 'articles', 'Publish', 'انتشار', 'Veröffentlichen'),
  P('article.unpublish', 'articles', 'Unpublish (with a reason) and bring back', 'برداشتن از انتشار (با دلیل) و بازگرداندن', 'Zurückziehen (mit Grund) und wiederherstellen'),
  P('article.correct', 'articles', 'Correct published stories', 'اصلاح خبر منتشرشده', 'Veröffentlichte Beiträge korrigieren'),
  P('correction.approve', 'articles', 'Approve corrections', 'تأیید اصلاحیه‌ها', 'Korrekturen freigeben'),
  P('workflow.override', 'articles', 'Approve own story (four-eyes exception)', 'تأیید خبر خود (استثنای قانون چهار چشم)', 'Eigenen Beitrag freigeben (Ausnahme Vier-Augen-Prinzip)'),
  P('source.confidential.view', 'articles', 'See confidential sources', 'دیدن منابع محرمانه', 'Vertrauliche Quellen sehen'),
  P('article.delete.hard', 'articles', 'Permanently delete records', 'حذف همیشگی', 'Endgültig löschen', true),
  P('translation.edit', 'translation', 'Write and edit translations', 'نوشتن و ویرایش ترجمه', 'Übersetzungen schreiben und bearbeiten'),
  P('translation.approve', 'translation', 'Approve translations (own review languages only)', 'تأیید ترجمه (فقط در زبان‌های بازبینی خود)', 'Übersetzungen freigeben (nur eigene Prüfsprachen)'),
  P('breaking.confirm', 'breaking', 'Confirm breaking news for the ticker', 'تأیید خبر فوری برای نوار خبر', 'Eilmeldungen für den Ticker bestätigen'),
  P('breaking.withdraw', 'breaking', 'Remove an item from the ticker', 'برداشتن خبر از نوار خبر فوری', 'Meldung aus dem Ticker nehmen'),
  P('media.upload', 'media', 'Upload media', 'بارگذاری تصویر', 'Medien hochladen'),
  P('media.manage', 'media', 'Manage the media library (edit, archive, restore)', 'مدیریت کتابخانهٔ رسانه (ویرایش، بایگانی، بازگرداندن)', 'Mediathek verwalten (bearbeiten, archivieren, wiederherstellen)'),
  P('category.manage', 'structure', 'Manage categories', 'مدیریت دسته‌ها', 'Kategorien verwalten'),
  P('contenttype.manage', 'structure', 'Manage content types', 'مدیریت نوع‌های مطلب', 'Inhaltstypen verwalten'),
  P('location.manage', 'structure', 'Manage locations', 'مدیریت مکان‌ها', 'Orte verwalten'),
  P('user.manage', 'users', 'Manage users and direct permissions', 'مدیریت کاربران و دسترسی‌های مستقیم', 'Benutzer und direkte Rechte verwalten', true),
  P('role.manage', 'users', 'Manage roles and settings', 'مدیریت نقش‌ها و تنظیمات', 'Rollen und Einstellungen verwalten', true),
  P('auditlog.view', 'audit', 'View the audit log', 'دیدن گزارش فعالیت‌ها', 'Protokoll einsehen'),
]);

export const PERMISSION_CODES = Object.freeze(PERMISSION_LIST.map((p) => p.code));
export const DANGEROUS = Object.freeze(PERMISSION_LIST.filter((p) => p.dangerous).map((p) => p.code));
export const permissionOf = (code) => PERMISSION_LIST.find((p) => p.code === code) || null;
export const isDangerous = (code) => DANGEROUS.includes(code);
/** Codes in the fixed display order, unknown codes dropped, no duplicates. */
export const orderCodes = (codes = []) => PERMISSION_CODES.filter((c) => codes.includes(c));

/** The Administrator role: the only role that may hold the dangerous permissions (and always holds them). */
export const ADMIN_ROLE_ID = 'admin';

const REPORTER = ['article.create', 'article.edit.own', 'article.submit', 'translation.edit', 'media.upload'];
const EDITOR = ['article.read', 'article.create', 'article.edit.any', 'article.submit', 'article.review', 'article.approve',
  'article.schedule', 'article.publish', 'article.unpublish', 'article.correct', 'correction.approve', 'source.confidential.view',
  'translation.edit', 'translation.approve', 'breaking.withdraw', 'media.upload', 'media.manage', 'auditlog.view'];
const CHIEF = [...EDITOR, 'workflow.override', 'breaking.confirm', 'category.manage', 'contenttype.manage', 'location.manage'];
const ADMIN = ['article.read', 'media.manage', 'category.manage', 'contenttype.manage', 'location.manage', 'auditlog.view', ...DANGEROUS];

/** Seed roles (same behaviour as v0.9.0). Administrators edit them, or add their own, in the Roles tab. */
export const SEED_ROLES = Object.freeze([
  { id: 'reporter', name: { fa: 'خبرنگار', en: 'Reporter', de: 'Reporter:in' },
    description: { fa: 'خبر خودش را می‌نویسد و برای بازبینی می‌فرستد.', en: 'Writes and submits own stories.', de: 'Schreibt eigene Beiträge und reicht sie ein.' },
    requiresTwoFactor: false, permissionCodes: orderCodes(REPORTER) },
  { id: 'editor', name: { fa: 'دبیر', en: 'Editor', de: 'Redakteur:in' },
    description: { fa: 'خبر را ویرایش، تأیید، زمان‌بندی، منتشر و اصلاح می‌کند و اصلاحیهٔ دیگران را تأیید می‌کند.', en: 'Edits, approves, schedules, publishes and corrects stories, and approves corrections by others.', de: 'Bearbeitet, gibt frei, plant, veröffentlicht und korrigiert Beiträge und gibt Korrekturen anderer frei.' },
    requiresTwoFactor: true, permissionCodes: orderCodes(EDITOR) },
  { id: 'chief', name: { fa: 'سردبیر', en: 'Chief editor', de: 'Chefredaktion' },
    description: { fa: 'همهٔ کارهای دبیر، به‌علاوهٔ تأیید خبر فوری و مدیریت ساختار.', en: 'Everything an editor does, plus confirming breaking news and managing the structure.', de: 'Alles wie Redaktion, dazu Eilmeldungen bestätigen und Struktur verwalten.' },
    requiresTwoFactor: true, permissionCodes: orderCodes(CHIEF) },
  { id: ADMIN_ROLE_ID, name: { fa: 'تیم فنی', en: 'Administrator', de: 'Administration' },
    description: { fa: 'حساب‌ها، نقش‌ها، ساختار و تنظیمات؛ خبر نمی‌نویسد و منتشر نمی‌کند.', en: 'Accounts, roles, structure and settings; does not write or publish.', de: 'Konten, Rollen, Struktur und Einstellungen; schreibt und veröffentlicht nicht.' },
    requiresTwoFactor: true, permissionCodes: orderCodes(ADMIN) },
]);
export const SEED_ROLE_IDS = Object.freeze(SEED_ROLES.map((r) => r.id));
/** Permissions of a seed role (fixtures, tests and the first seed only; live data comes from the server). */
export const seedPermissionsFor = (roleId) => [...(SEED_ROLES.find((r) => r.id === roleId)?.permissionCodes || [])];

/** Signed in and not deactivated. */
export const isActiveUser = (user) => Boolean(user && user.active !== false && user.status !== 'deactivated');

/**
 * can(user, 'article.publish') or can(user, ['a', 'b']) = any of; can(user, null) = any signed-in, active user.
 * Reads the EFFECTIVE permissions the server returned (`user.permissions`). Fails closed: no list = nothing.
 * Never a security check: the server decides.
 */
export function can(user, perm) {
  if (!isActiveUser(user)) return false;
  if (perm == null || (Array.isArray(perm) && !perm.length)) return true;
  const have = Array.isArray(user.permissions) ? user.permissions : [];
  const list = Array.isArray(perm) ? perm : [perm];
  return list.some((p) => have.includes(p));
}

const OWN_EDITABLE = ['draft'];

/** Everyone sees their own stories; `article.read` sees all. */
export function canViewArticle(user, article) {
  if (!isActiveUser(user) || !article) return false;
  return can(user, 'article.read') || article.authorId === user.id;
}

export function canEditArticle(user, article) {
  if (!article) return false;
  if (article.status === 'published') return can(user, 'article.correct');
  if (can(user, 'article.edit.any')) return true;
  return can(user, 'article.edit.own') && article.authorId === user.id && OWN_EDITABLE.includes(article.status);
}

/** Confidential sources (names + notes): `source.confidential.view` (editors, chief editor; not administrators) and the story's author. */
export function canSeeConfidential(user, article) {
  if (!isActiveUser(user) || !article) return false;
  return can(user, 'source.confidential.view') || article.authorId === user.id;
}

/** Approving a language version needs the permission AND native-reviewer status for that language. */
export function canApproveTranslation(user, language) {
  return can(user, 'translation.approve') && (user.reviewLanguages || []).includes(language);
}

/** Left menu: max six items; each person only sees what they can use (perm null = every signed-in user). */
export const NAV = Object.freeze([
  { id: 'dashboard', perm: null, icon: 'grid' },
  { id: 'articles', perm: null, icon: 'doc' },
  { id: 'media', perm: null, icon: 'image' },
  { id: 'sections', perm: ['article.read', 'category.manage', 'contenttype.manage', 'location.manage'], icon: 'layers' },
  { id: 'users', perm: ['user.manage', 'role.manage'], icon: 'users' },
  { id: 'settings', perm: ['auditlog.view', 'role.manage'], icon: 'gear' },
]);

export const navFor = (user) => NAV.filter((n) => can(user, n.perm));
