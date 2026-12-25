import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMockAdapter, normalize } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

let api, storage, session;
const NOW = new Date('2026-12-12T12:00:00Z');
beforeEach(() => {
  storage = new MemoryStorage(); session = new MemoryStorage();
  api = createMockAdapter({ storage, sessionStorage: session, seedContent, now: () => NOW });
});
const as = (email) => api.login({ username: email, password: 'x' });

test('every call needs a session (401) and returns RFC 9457 problems', async () => {
  await assert.rejects(api.getMe(), (e) => e.status === 401 && e.problem.code === 'unauthorized' && e.problem.status === 401);
  await assert.rejects(api.listArticles(), (e) => e.status === 401);
});

test('login validates input and does not reveal whether an account exists', async () => {
  await assert.rejects(api.login({ username: '', password: '' }), (e) => e.status === 400 && Boolean(e.problem.errors.username && e.problem.errors.password));
  await assert.rejects(api.login({ username: 'nobody@x.example', password: 'x' }), (e) => e.status === 401 && e.problem.code === 'invalid_credentials');
  const s = await as('NEDA@paranews.example');
  assert.match(s.token, /^mock_[0-9a-f]{48}$/);
  const me = await api.getMe();
  assert.equal(me.roleId, 'reporter');
  assert.ok(me.permissions.includes('article.create'));
});

test('seed mirrors the public content: 19 published stories, 6 top-level sections (+2 sample subcategories), 6 places', async () => {
  await as('lena@paranews.example');
  const pub = await api.listArticles({ status: 'published', pageSize: 100 });
  assert.equal(pub.total, seedContent.stories.length + 1); // + breaking story
  const secs = await api.listSections();
  assert.equal(secs.filter((s) => !s.parentId).length, 6);
  assert.deepEqual(secs.filter((s) => s.parentId).map((s) => s.id), ['politics-iran', 'politics-germany']);
  assert.equal(secs.reduce((n, s) => n + s.counts.published, 0), pub.total);
  assert.equal((await api.listPlaces()).length, 6);
});

test('reporters only ever receive their own articles (server-side scoping)', async () => {
  await as('neda@paranews.example');
  const res = await api.listArticles({ pageSize: 100 });
  assert.ok(res.total > 0);
  assert.ok(res.items.every((a) => a.authorId === 'a1'));
  await assert.rejects(api.getArticle('d2'), (e) => e.status === 404); // other author: 404, not 403
});

test('permission checks: reporter cannot read the audit log, admin can', async () => {
  await as('neda@paranews.example');
  await assert.rejects(api.listAuditLog(), (e) => e.status === 403 && e.problem.code === 'forbidden');
  await as('admin@paranews.example');
  const log = await api.listAuditLog({ pageSize: 5 });
  assert.equal(log.items.length, 5);
  assert.ok(log.items[0].at >= log.items[4].at, 'newest first');
});

test('dashboard filters: review queue respects native-reviewer languages', async () => {
  await as('lena@paranews.example'); // editor, reviews de + en
  const lena = await api.listArticles({ reviewableBy: 'a2', pageSize: 100 });
  const ids = lena.items.map((a) => a.id).sort();
  assert.ok(ids.includes('d2') && ids.includes('d4'), 'in_review articles');
  assert.ok(ids.includes('d7'), 'German translation awaiting review');
  const overdue = await api.listArticles({ overdue: true });
  assert.deepEqual(overdue.items.map((a) => a.id), ['d1']);
  const sched = await api.listArticles({ status: 'scheduled' });
  assert.deepEqual(sched.items.map((a) => a.id), ['d3']);
  const br = await api.listArticles({ breaking: true, pageSize: 100 });
  assert.deepEqual(br.items.map((a) => [a.id, a.breakingConfirmed]).sort(), [['b1', true], ['d4', false]]);
});

test('filters by section, language status and search (Persian normalisation)', async () => {
  await as('lena@paranews.example');
  const tech = await api.listArticles({ section: 'tech', pageSize: 100 });
  assert.ok(tech.items.every((a) => a.sectionIds.includes('tech')));
  const twoSections = await api.listArticles({ section: 'local', pageSize: 100 });
  assert.ok(twoSections.items.some((a) => a.id === 'd7'), 'tagged under two sections');
  const deAwait = await api.listArticles({ language: 'de', languageStatus: 'awaiting_review' });
  assert.deepEqual(deAwait.items.map((a) => a.id), ['d7']);
  const q1 = await api.listArticles({ q: 'نان' });
  assert.ok(q1.items.some((a) => a.id === 'd2'));
  const q2 = await api.listArticles({ q: 'كرمانشاه' }); // Arabic kaf
  assert.ok(q2.total > 0);
  assert.equal(normalize('۱۵ درصد'), '15 درصد');
});

test('pagination is bounded (max 100) and clamps the page', async () => {
  await as('lena@paranews.example');
  const p = await api.listArticles({ pageSize: 1000, page: 99 });
  assert.equal(p.pageSize, 100);
  assert.equal(p.page, 1);
  const p2 = await api.listArticles({ pageSize: 5, page: 2 });
  assert.equal(p2.items.length, 5);
  assert.equal(p2.page, 2);
});

test('createArticle: role check, validation, Persian source draft, version + audit entry', async () => {
  await as('admin@paranews.example');
  await assert.rejects(api.createArticle({ sectionIds: ['tech'] }), (e) => e.status === 403);
  await as('neda@paranews.example');
  await assert.rejects(api.createArticle({ sectionIds: [] }), (e) => e.status === 400);
  await assert.rejects(api.createArticle({ sectionIds: ['a', 'b', 'c'] }), (e) => e.status === 400);
  const a = await api.createArticle({ sectionIds: ['local'], place: { placeId: 'kermanshah' } });
  assert.equal(a.status, 'draft');
  assert.equal(a.authorId, 'a1');
  assert.deepEqual(a.translations.map((t) => [t.language, t.status]), [['fa', 'draft'], ['en', 'not_started'], ['de', 'not_started']]);
  assert.equal(a.place.lat, 34.31);
  await as('admin@paranews.example');
  const log = await api.listAuditLog({ entityId: a.id });
  assert.equal(log.items[0].action, 'article.create');
  assert.equal(log.items[0].actorId, 'a1');
});

test('section deactivation: chief editor / administrator only, revision-checked, audited', async () => {
  await as('lena@paranews.example');
  await assert.rejects(api.updateSection('tech', { active: false }), (e) => e.status === 403);
  await as('admin@paranews.example');
  await assert.rejects(api.updateSection('tech', { active: false }, { revision: 99 }), (e) => e.status === 412);
  const s = await api.updateSection('tech', { active: false }, { revision: 1 });
  assert.equal(s.active, false);
  const log = await api.listAuditLog({ action: 'section' });
  assert.equal(log.items[0].action, 'section.deactivate');
});

test('unfinished features answer 501 not_connected, never fake success', async () => {
  await as('lena@paranews.example');
  await assert.rejects(api.requestMachineTranslation('d2', 'en'), (e) => e.status === 501 && e.problem.code === 'not_connected' && e.problem.flag === 'aiTranslation');
  await assert.rejects(api.requestPasswordReset({ email: 'x@y.z' }), (e) => e.problem.flag === 'passwordReset');
});

test('data persists across adapter instances (localStorage) and resets on demand', async () => {
  await as('neda@paranews.example');
  const a = await api.createArticle({ sectionIds: ['tech'] });
  const api2 = createMockAdapter({ storage, sessionStorage: session, seedContent, now: () => NOW });
  assert.equal((await api2.getArticle(a.id)).id, a.id);
  await api2.resetDemoData();
  await assert.rejects(api2.getArticle(a.id), (e) => e.status === 404);
});

test('returned objects are copies: mutating them does not change stored data', async () => {
  await as('lena@paranews.example');
  const a = await api.getArticle('d2');
  a.status = 'published';
  assert.equal((await api.getArticle('d2')).status, 'in_review');
});

test('expired session is rejected', async () => {
  await as('lena@paranews.example');
  const later = createMockAdapter({ storage, sessionStorage: session, seedContent, now: () => new Date(NOW.getTime() + 9 * 3600e3) });
  await assert.rejects(later.getMe(), (e) => e.status === 401);
});

test('contract conformance: the mock exposes every Admin.Api operationId in contracts/openapi.yaml', async () => {
  const { readFileSync } = await import('node:fs');
  const yaml = readFileSync(new URL('../../contracts/openapi.yaml', import.meta.url), 'utf8');
  const publishing = ['listPublishedArticles', 'getPublishedArticle', 'getBreaking', 'listPublicSections', 'listPublicPlaces']; // Public API, not the admin adapter
  const ops = [...yaml.matchAll(/operationId:\s*(\w+)/g)].map((m) => m[1]).filter((o) => !publishing.includes(o));
  assert.ok(ops.length >= 30);
  for (const op of ops) assert.equal(typeof api[op], 'function', op);
});
