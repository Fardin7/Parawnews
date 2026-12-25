import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  can, canEditArticle, canViewArticle, canApproveTranslation, canSeeConfidential, navFor, seedPermissionsFor,
  PERMISSION_LIST, PERMISSION_CODES, DANGEROUS, AREAS, SEED_ROLES, SEED_ROLE_IDS, ADMIN_ROLE_ID,
} from '../src/js/config/permissions.js';

// Users as the server returns them: effective permissions in `permissions`.
const user = (roleId, extra = {}) => ({ id: `u-${roleId}`, roleId, status: 'active', active: true, reviewLanguages: [], permissions: seedPermissionsFor(roleId), ...extra });
const reporter = user('reporter'), editor = user('editor', { reviewLanguages: ['de', 'en'] }), chief = user('chief', { reviewLanguages: ['fa'] }), admin = user('admin');
const ROLES = SEED_ROLE_IDS;

test('fixed list: unique codes, known areas, names in fa/en/de; exactly three dangerous permissions', () => {
  assert.equal(new Set(PERMISSION_CODES).size, PERMISSION_CODES.length);
  for (const p of PERMISSION_LIST) {
    assert.ok(AREAS.includes(p.area), p.code);
    for (const l of ['fa', 'en', 'de']) assert.ok(p.name[l]?.trim(), `${p.code} ${l}`);
  }
  assert.deepEqual([...DANGEROUS].sort(), ['article.delete.hard', 'role.manage', 'user.manage']);
  assert.ok(Object.isFrozen(PERMISSION_LIST), 'the list cannot be changed at run time');
});

test('contract: PermissionCode enum equals the fixed list; every x-permission is a known code', () => {
  const yaml = readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const enumLine = yaml.match(/PermissionCode:\n(?:.*\n){0,3}?\s*enum: \[([^\]]+)\]/);
  assert.ok(enumLine, 'PermissionCode enum present');
  assert.deepEqual(enumLine[1].split(',').map((s) => s.trim()), [...PERMISSION_CODES]);
  for (const m of yaml.matchAll(/x-permission: (.+)/g)) for (const code of m[1].split('|').map((s) => s.trim())) assert.ok(PERMISSION_CODES.includes(code), code);
});

test('seed roles: only known codes, dangerous only in the Administrator role, which holds all three', () => {
  for (const r of SEED_ROLES) {
    for (const c of r.permissionCodes) assert.ok(PERMISSION_CODES.includes(c), `${r.id}: ${c}`);
    if (r.id !== ADMIN_ROLE_ID) assert.equal(r.permissionCodes.some((c) => DANGEROUS.includes(c)), false, r.id);
  }
  for (const c of DANGEROUS) assert.ok(seedPermissionsFor(ADMIN_ROLE_ID).includes(c));
});

test('only the administrator can hard-delete, manage users and roles', () => {
  for (const p of DANGEROUS) assert.deepEqual(ROLES.filter((r) => can(user(r), p)), ['admin'], p);
});

test('categories, content types and locations: managed by the chief editor and the administrator', () => {
  for (const p of ['category.manage', 'contenttype.manage', 'location.manage']) assert.deepEqual(ROLES.filter((r) => can(user(r), p)), ['chief', 'admin'], p);
});

test('only the chief editor confirms breaking news and overrides four-eyes; editors approve corrections too', () => {
  assert.deepEqual(ROLES.filter((r) => can(user(r), 'breaking.confirm')), ['chief']);
  assert.deepEqual(ROLES.filter((r) => can(user(r), 'correction.approve')), ['editor', 'chief']);
  assert.deepEqual(ROLES.filter((r) => can(user(r), 'workflow.override')), ['chief']);
});

test('chief editor can do everything an editor can', () => {
  for (const p of seedPermissionsFor('editor')) assert.ok(can(chief, p), p);
});

test('reporter cannot approve, publish, unpublish, schedule or review', () => {
  for (const p of ['article.approve', 'article.publish', 'article.unpublish', 'article.schedule', 'article.review', 'article.read']) assert.equal(can(reporter, p), false, p);
  assert.ok(can(reporter, 'article.create'));
  assert.ok(can(reporter, 'article.submit'));
});

test('administrator does not write or approve articles and does not see confidential sources', () => {
  for (const p of ['article.create', 'article.edit.any', 'article.approve', 'translation.approve', 'source.confidential.view']) assert.equal(can(admin, p), false, p);
  assert.equal(canSeeConfidential(admin, { authorId: 'x' }), false);
  assert.ok(canSeeConfidential(editor, { authorId: 'x' }));
  assert.ok(canSeeConfidential(reporter, { authorId: reporter.id }), 'the author sees own confidential sources');
});

test('fail closed: deactivated, missing permission list, unknown codes; null = any active user', () => {
  assert.equal(can({ ...editor, status: 'deactivated', active: false }, 'article.read'), false);
  assert.equal(can({ ...editor, status: 'deactivated' }, null), false);
  assert.equal(can({ id: 'x', roleId: 'editor', active: true }, 'article.read'), false, 'no permission list = nothing');
  assert.equal(can(null, null), false);
  assert.equal(can(editor, 'no.such.permission'), false);
  assert.ok(can(reporter, null));
  assert.ok(can(user('reporter', { status: 'invited' }), null), 'invited accounts are not deactivated');
});

test('direct permissions count like role permissions (the server sends role + direct)', () => {
  const kian = user('reporter', { permissions: [...seedPermissionsFor('reporter'), 'media.manage'] });
  assert.ok(can(kian, 'media.manage'));
  assert.equal(can(reporter, 'media.manage'), false);
});

test('reporter edits only own drafts; editors edit any unpublished; published needs correction rights', () => {
  const own = { authorId: reporter.id, status: 'draft' };
  assert.ok(canEditArticle(reporter, own));
  assert.equal(canEditArticle(reporter, { ...own, status: 'in_review' }), false);
  assert.equal(canEditArticle(reporter, { authorId: 'someone', status: 'draft' }), false);
  assert.ok(canEditArticle(editor, { authorId: 'someone', status: 'in_review' }));
  assert.equal(canEditArticle(reporter, { ...own, status: 'published' }), false);
  assert.ok(canEditArticle(editor, { authorId: 'x', status: 'published' }));
  assert.equal(canEditArticle(admin, { authorId: 'x', status: 'draft' }), false);
});

test('everyone sees own articles; article.read sees all', () => {
  assert.ok(canViewArticle(reporter, { authorId: reporter.id }));
  assert.equal(canViewArticle(reporter, { authorId: 'other' }), false);
  assert.ok(canViewArticle(editor, { authorId: 'other' }));
  assert.ok(canViewArticle(admin, { authorId: 'other' }));
});

test('translation approval needs the permission AND native-reviewer language', () => {
  assert.ok(canApproveTranslation(editor, 'de'));
  assert.equal(canApproveTranslation(editor, 'fa'), false);
  assert.ok(canApproveTranslation(chief, 'fa'));
  assert.equal(canApproveTranslation(user('reporter', { reviewLanguages: ['fa'] }), 'fa'), false);
});

test('menu: max six items, each person sees only what their permissions allow', () => {
  const ids = (u) => navFor(u).map((n) => n.id);
  assert.deepEqual(ids(reporter), ['dashboard', 'articles', 'media']);
  assert.deepEqual(ids(editor), ['dashboard', 'articles', 'media', 'sections', 'settings']);
  assert.deepEqual(ids(chief), ['dashboard', 'articles', 'media', 'sections', 'settings']);
  assert.deepEqual(ids(admin), ['dashboard', 'articles', 'media', 'sections', 'users', 'settings']);
  assert.deepEqual(ids(user('reporter', { permissions: [...seedPermissionsFor('reporter'), 'auditlog.view'] })), ['dashboard', 'articles', 'media', 'settings'], 'a direct grant can add a menu item');
  for (const r of ROLES) assert.ok(navFor(user(r)).length <= 6);
});
