// Phase 5: users and sections (administrator), account guards, hard delete only through the API.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateUserInput, checkAccountChange } from '../src/js/domain/accounts.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';
import { SEED_ROLES } from '../src/js/config/permissions.js';

const ROLES = SEED_ROLES.map((r) => ({ ...r, active: true }));

const ADMIN = { id: 'u-admin', roleId: 'admin', status: 'active', active: true };
const input = { displayName: { fa: 'سارا', en: 'Sara' }, email: 'sara@paranews.example', roleId: 'reporter', reviewLanguages: ['fa'] };

test('user input: names in Persian and English, valid unique email, known role and languages', () => {
  assert.equal(validateUserInput(input, [], { roles: ROLES }), null);
  assert.deepEqual(Object.keys(validateUserInput({ displayName: {}, email: 'nope', roleId: 'boss' }, [], { roles: ROLES })).sort(), ['displayName.en', 'displayName.fa', 'email', 'roleId']);
  assert.equal(validateUserInput(input, [{ email: 'SARA@paranews.example' }], { roles: ROLES }).email, 'val.user.emailTaken');
  const off = ROLES.map((r) => (r.id === 'reporter' ? { ...r, active: false } : r));
  assert.equal(validateUserInput(input, [], { roles: off }).roleId, 'val.user.role', 'inactive role cannot be chosen');
  assert.equal(validateUserInput({ roleId: 'reporter' }, [], { creating: false, roles: off, currentRoleId: 'reporter' }), null, 'but may stay');
  assert.equal(validateUserInput({ reviewLanguages: ['xx'] }, [], { creating: false }).reviewLanguages, 'val.user.languages');
  assert.equal(validateUserInput({ active: false }, [], { creating: false }), null, 'patch without names is fine');
});

test('guards: no self-demotion or self-deactivation, one active administrator stays', () => {
  assert.equal(checkAccountChange(ADMIN, ADMIN, { roleId: 'editor' }, [ADMIN]), 'self_lockout');
  assert.equal(checkAccountChange(ADMIN, ADMIN, { active: false }, [ADMIN]), 'self_lockout');
  const other = { id: 'u2', roleId: 'admin', status: 'active', active: true };
  assert.equal(checkAccountChange(ADMIN, other, { active: false }, [ADMIN, other]), null);
  assert.equal(checkAccountChange({ ...ADMIN, id: 'x' }, other, { roleId: 'editor' }, [other]), 'last_admin');
  assert.equal(checkAccountChange(ADMIN, { id: 'a1', roleId: 'reporter', status: 'active' }, { roleId: 'editor', reviewLanguages: ['en'] }, []), null);
});

let api;
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: only the administrator manages accounts; invite + duplicate email', async () => {
  await as('maria');
  await assert.rejects(api.inviteUser(input), (e) => e.status === 403);
  await as('admin');
  const u = await api.inviteUser(input);
  assert.equal(u.status, 'invited'); assert.equal(u.displayName.de, 'Sara', 'German name falls back to English');
  await assert.rejects(api.inviteUser(input), (e) => e.status === 400 && e.problem.errors.email === 'val.user.emailTaken');
  assert.match((await api.listAuditLog({ action: 'user.invite' })).items[0].summary, /no invitation email sent/);
  const r = await api.login({ username: input.email, password: 'x' });
  assert.equal(r.user.id, u.id, 'new account can sign in (mock)');
});

test('mock: role + review languages change; deactivation ends sign-in; guards enforced server-side', async () => {
  await as('admin');
  const neda = (await api.listUsers({ q: 'neda' })).items[0];
  const up = await api.updateUser(neda.id, { roleId: 'editor', reviewLanguages: ['en', 'fa'], reason: 'Promoted to desk editor' }, { revision: neda.revision });
  assert.equal(up.roleId, 'editor'); assert.deepEqual(up.reviewLanguages, ['fa', 'en']);
  await api.updateUser(neda.id, { active: false, reason: 'Contract ended' });
  await assert.rejects(api.updateUser('u-admin', { roleId: 'editor', reason: 'testing the guard' }), (e) => e.status === 409 && e.problem.code === 'self_lockout');
  await assert.rejects(as('neda'), (e) => e.status === 401, 'deactivated account cannot sign in');
  await as('admin');
  assert.equal((await api.listUsers({ active: 'false' })).items.length, 1);
  assert.equal((await api.listUsers({ active: '' })).items.length, 7, 'empty filter = all');
});

test('mock: sections - counts, only chief/admin toggle, inactive section refused for new stories', async () => {
  await as('lena');
  const secs = await api.listSections();
  assert.equal(secs.filter((s) => !s.parentId).length, 6);
  const local = secs.find((s) => s.id === 'local');
  assert.ok(local.counts.published >= 1 && local.counts.inProgress >= 1);
  await assert.rejects(api.updateSection('local', { active: false }), (e) => e.status === 403);
  await as('admin');
  await api.updateSection('sports', { active: false }, { revision: 1 });
  assert.equal((await api.listAuditLog({ action: 'section.deactivate' })).items[0].entityId, 'sports');
  await as('lena');
  await assert.rejects(api.createArticle({ sectionIds: ['sports'] }), (e) => e.status === 400);
  assert.ok((await api.listArticles({ section: 'sports' })).total >= 1, 'existing stories keep the section');
});

test('mock: hard delete exists only for the administrator (no screen offers it)', async () => {
  await as('maria');
  await assert.rejects(api.hardDeleteArticle('d1', { reason: 'duplicate story' }), (e) => e.status === 403);
  await as('admin');
  await assert.rejects(api.hardDeleteArticle('d1', {}), (e) => e.status === 400);
  await assert.rejects(api.hardDeleteArticle('c1', { reason: 'test story' }), (e) => e.status === 409, 'published: unpublish first');
  await api.hardDeleteArticle('d1', { reason: 'duplicate story' });
  await assert.rejects(api.getArticle('d1'), (e) => e.status === 404);
  assert.equal((await api.listAuditLog({ action: 'article.hardDelete' })).items[0].reason, 'duplicate story');
  await assert.rejects(api.hardDeleteUser('a1', { reason: 'left the team' }), (e) => e.problem.code === 'in_use');
});
