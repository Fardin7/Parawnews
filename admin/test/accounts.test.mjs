// Phase 5: users and sections (administrator), account guards, hard delete only through the API.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateUserInput, checkAccountChange } from '../src/js/domain/accounts.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

const ADMIN = { id: 'u-admin', role: 'admin', active: true };
const input = { displayName: { fa: 'سارا', en: 'Sara' }, email: 'sara@paranews.example', role: 'reporter', reviewLanguages: ['fa'] };

test('user input: names in Persian and English, valid unique email, known role and languages', () => {
  assert.equal(validateUserInput(input, []), null);
  assert.deepEqual(Object.keys(validateUserInput({ displayName: {}, email: 'nope', role: 'boss' }, [])).sort(), ['displayName.en', 'displayName.fa', 'email', 'role']);
  assert.equal(validateUserInput(input, [{ email: 'SARA@paranews.example' }]).email, 'val.user.emailTaken');
  assert.equal(validateUserInput({ reviewLanguages: ['xx'] }, [], { creating: false }).reviewLanguages, 'val.user.languages');
  assert.equal(validateUserInput({ active: false }, [], { creating: false }), null, 'patch without names is fine');
});

test('guards: no self-demotion or self-deactivation, one active administrator stays', () => {
  assert.equal(checkAccountChange(ADMIN, ADMIN, { role: 'editor' }, [ADMIN]), 'self_lockout');
  assert.equal(checkAccountChange(ADMIN, ADMIN, { active: false }, [ADMIN]), 'self_lockout');
  const other = { id: 'u2', role: 'admin', active: true };
  assert.equal(checkAccountChange(ADMIN, other, { active: false }, [ADMIN, other]), null);
  assert.equal(checkAccountChange({ ...ADMIN, id: 'x' }, other, { role: 'editor' }, [other]), 'last_admin');
  assert.equal(checkAccountChange(ADMIN, { id: 'a1', role: 'reporter', active: true }, { role: 'editor', reviewLanguages: ['en'] }, []), null);
});

let api;
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: only the administrator manages accounts; create + duplicate email', async () => {
  await as('maria');
  await assert.rejects(api.createUser(input), (e) => e.status === 403);
  await as('admin');
  const u = await api.createUser(input);
  assert.equal(u.active, true); assert.equal(u.displayName.de, 'Sara', 'German name falls back to English');
  await assert.rejects(api.createUser(input), (e) => e.status === 400 && e.problem.errors.email === 'val.user.emailTaken');
  assert.match((await api.listAuditLog({ action: 'user.create' })).items[0].summary, /no invitation sent/);
  const r = await api.login({ username: input.email, password: 'x' });
  assert.equal(r.user.id, u.id, 'new account can sign in (mock)');
});

test('mock: role + review languages change; deactivation ends sign-in; guards enforced server-side', async () => {
  await as('admin');
  const neda = (await api.listUsers({ q: 'neda' })).items[0];
  const up = await api.updateUser(neda.id, { role: 'editor', reviewLanguages: ['en', 'fa'] }, { revision: neda.revision });
  assert.equal(up.role, 'editor'); assert.deepEqual(up.reviewLanguages, ['fa', 'en']);
  await api.updateUser(neda.id, { active: false });
  await assert.rejects(api.updateUser('u-admin', { role: 'editor' }), (e) => e.status === 409 && e.problem.code === 'self_lockout');
  await assert.rejects(as('neda'), (e) => e.status === 401, 'deactivated account cannot sign in');
  await as('admin');
  assert.equal((await api.listUsers({ active: 'false' })).items.length, 1);
  assert.equal((await api.listUsers({ active: '' })).items.length, 6, 'empty filter = all');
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
