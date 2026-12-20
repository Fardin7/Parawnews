import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, canEditArticle, canViewArticle, canApproveTranslation, navFor, permissionsFor, PERMISSIONS, ROLES } from '../src/js/config/permissions.js';

const user = (role, extra = {}) => ({ id: `u-${role}`, role, active: true, reviewLanguages: [], ...extra });
const reporter = user('reporter'), editor = user('editor', { reviewLanguages: ['de', 'en'] }), chief = user('chief', { reviewLanguages: ['fa'] }), admin = user('admin');

test('every permission names only known roles', () => {
  for (const [p, roles] of Object.entries(PERMISSIONS)) for (const r of roles) assert.ok(ROLES.includes(r), `${p}: ${r}`);
});

test('only the administrator can hard-delete, manage users and settings', () => {
  for (const p of ['record.hardDelete', 'user.manage', 'settings.manage']) {
    assert.deepEqual(ROLES.filter((r) => can(user(r), p)), ['admin'], p);
  }
});

test('categories and content types: managed by the chief editor and the administrator', () => {
  for (const p of ['section.manage', 'contentType.manage']) assert.deepEqual(ROLES.filter((r) => can(user(r), p)), ['chief', 'admin'], p);
});

test('only the chief editor confirms breaking news and approves corrections', () => {
  assert.deepEqual(ROLES.filter((r) => can(user(r), 'breaking.confirm')), ['chief']);
  assert.deepEqual(ROLES.filter((r) => can(user(r), 'correction.approve')), ['chief']);
  assert.deepEqual(ROLES.filter((r) => can(user(r), 'workflow.override')), ['chief']);
});

test('chief editor can do everything an editor can', () => {
  for (const p of permissionsFor('editor')) assert.ok(can(chief, p), p);
});

test('reporter cannot approve, publish, unpublish or schedule', () => {
  for (const p of ['article.approve', 'article.publish', 'article.unpublish', 'article.schedule', 'article.sendBack']) assert.equal(can(reporter, p), false, p);
  assert.ok(can(reporter, 'article.create'));
  assert.ok(can(reporter, 'article.submit'));
});

test('administrator does not write or approve articles', () => {
  for (const p of ['article.create', 'article.edit.any', 'article.approve', 'translation.approve']) assert.equal(can(admin, p), false, p);
});

test('inactive or unknown users have no permissions (fail closed)', () => {
  assert.equal(can({ ...editor, active: false }, 'dashboard.view'), false);
  assert.equal(can({ id: 'x', role: 'superuser', active: true }, 'dashboard.view'), false);
  assert.equal(can(null, 'dashboard.view'), false);
  assert.equal(can(editor, 'no.such.permission'), false);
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

test('reporter only sees own articles', () => {
  assert.ok(canViewArticle(reporter, { authorId: reporter.id }));
  assert.equal(canViewArticle(reporter, { authorId: 'other' }), false);
  assert.ok(canViewArticle(editor, { authorId: 'other' }));
});

test('translation approval needs the role AND native-reviewer language', () => {
  assert.ok(canApproveTranslation(editor, 'de'));
  assert.equal(canApproveTranslation(editor, 'fa'), false);
  assert.ok(canApproveTranslation(chief, 'fa'));
  assert.equal(canApproveTranslation(user('reporter', { reviewLanguages: ['fa'] }), 'fa'), false);
});

test('menu: max six items, each role sees only its screens', () => {
  const ids = (u) => navFor(u).map((n) => n.id);
  assert.deepEqual(ids(reporter), ['dashboard', 'articles', 'media']);
  assert.deepEqual(ids(editor), ['dashboard', 'articles', 'media', 'sections', 'settings']);
  assert.deepEqual(ids(chief), ['dashboard', 'articles', 'media', 'sections', 'settings']);
  assert.deepEqual(ids(admin), ['dashboard', 'articles', 'media', 'sections', 'users', 'settings']);
  for (const r of ROLES) assert.ok(navFor(user(r)).length <= 6);
});
