// Phase 6 hardening: recovery copies (per user, purge, no confidential data, full storage), confidential-source
// redaction in the mock server, and the storage-full error.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { writeRecovery, readRecovery, removeRecovery, purgeRecovery, stripConfidential } from '../src/js/editor/recovery.js';
import { mergeSources } from '../src/js/domain/article-rules.js';
import { canSeeConfidential } from '../src/js/config/permissions.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';
import { seedPermissionsFor } from '../src/js/config/permissions.js';

test('recovery copies belong to one user: others cannot read them, sign-out purges only your own (+ legacy)', () => {
  const s = new MemoryStorage();
  assert.equal(writeRecovery(s, 'a1', 'd1', { data: 1 }), true);
  writeRecovery(s, 'a2', 'd1', { data: 2 });
  writeRecovery(s, 'a1', 'd2.en', { snap: 3 });
  s.setItem('pn.admin.recovery.d6', JSON.stringify({ savedAt: 'x', data: {} })); // pre-0.6 record, no owner
  s.setItem('pn.admin.uiLang', 'fa');
  assert.equal(readRecovery(s, 'a1', 'd1').data, 1);
  assert.equal(readRecovery(s, 'a2', 'd1').data, 2, 'same story, separate copies');
  assert.equal(readRecovery(s, 'a4', 'd1'), null);
  assert.equal(readRecovery(s, null, 'd1'), null);
  assert.equal(purgeRecovery(s, 'a1'), 3);
  assert.equal(readRecovery(s, 'a1', 'd1'), null);
  assert.equal(readRecovery(s, 'a2', 'd1').data, 2, "another user's copy stays");
  assert.equal(s.getItem('pn.admin.uiLang'), 'fa');
  removeRecovery(s, 'a2', 'd1');
  assert.equal(readRecovery(s, 'a2', 'd1'), null);
});

test('recovery: a broken record reads as none, a full storage returns false, confidential sources are never copied', () => {
  const s = new MemoryStorage();
  s.setItem('pn.admin.recovery.a1.d1', '{broken');
  assert.equal(readRecovery(s, 'a1', 'd1'), null);
  const full = { setItem() { throw new Error('QuotaExceededError'); } };
  assert.equal(writeRecovery(full, 'a1', 'd1', {}), false);
  const snap = { text: { headline: 'x' }, meta: { sources: [{ label: { fa: 'public' } }, { label: { fa: 'secret' }, note: 'n', confidential: true }] } };
  assert.deepEqual(stripConfidential(snap).meta.sources, [{ label: { fa: 'public' } }]);
  assert.equal(JSON.stringify(stripConfidential(snap)).includes('secret'), false);
  assert.equal(snap.meta.sources.length, 2, 'input not mutated');
});

test('confidential sources: editors, chief and the author only (not administrators, not other reporters)', () => {
  const a = { authorId: 'a3' };
  const u = (role, id) => ({ id, roleId: role, status: 'active', active: true, permissions: seedPermissionsFor(role) });
  assert.equal(canSeeConfidential(u('editor', 'a2'), a), true);
  assert.equal(canSeeConfidential(u('chief', 'u-maria'), a), true);
  assert.equal(canSeeConfidential(u('reporter', 'a3'), a), true);
  assert.equal(canSeeConfidential(u('reporter', 'a1'), a), false);
  assert.equal(canSeeConfidential(u('admin', 'u-admin'), a), false);
  assert.equal(canSeeConfidential(null, a), false);
});

let api, storage;
const NOW = new Date('2026-12-12T12:00:00Z');
beforeEach(() => { storage = new MemoryStorage(); api = createMockAdapter({ storage, sessionStorage: new MemoryStorage(), seedContent, now: () => NOW }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });
const conf = (a) => a.sources.filter((s) => s.confidential);

test('mock: the administrator never receives confidential sources (story or version snapshot)', async () => {
  await as('lena');
  assert.equal(conf(await api.getArticle('d2')).length, 1);
  await as('arash'); // author of d2
  assert.equal(conf(await api.getArticle('d2')).length, 1);
  await as('admin');
  const a = await api.getArticle('d2');
  assert.equal(conf(a).length, 0);
  assert.ok(a.sources.length >= 1, 'public sources still there');
  const [v] = await api.listVersions('d2');
  const full = await api.getVersion('d2', v.id);
  assert.equal(JSON.stringify(full.snapshot).includes('confidential":true'), false);
});

test('confidential sources: closed in every answer; reading them needs the right and writes one audit entry', async () => {
  const SECRET = /\(محرمانه\)|Baker in district/;
  await as('lena');
  const a = await api.getArticle('d2');
  assert.deepEqual(Object.keys(conf(a)[0]), ['id', 'confidential']);
  const [v] = await api.listVersions('d2');
  assert.doesNotMatch(JSON.stringify([a, await api.getVersion('d2', v.id)]), SECRET);
  const views = async () => (await api.listAuditLog({ action: 'source.view' })).items;
  assert.equal((await views()).length, 0);
  assert.match(JSON.stringify(await api.showConfidentialSources('d2', {})), SECRET);
  assert.match(JSON.stringify(await api.showConfidentialSources('d2', { versionId: v.id })), SECRET);
  const log = await views();
  assert.equal(log.length, 2);
  assert.doesNotMatch(JSON.stringify(log), SECRET);
  for (const who of ['admin', 'kian']) { await as(who); await assert.rejects(api.showConfidentialSources('d2', {}), (e) => [403, 404].includes(e.status), who); }
  await as('lena');
  assert.equal((await views()).length, 2, 'a refused attempt shows nothing');
});

test('mergeSources: a closed source keeps what is stored, a public one gets only what is sent, an empty one goes', () => {
  const stored = { id: 's1', label: { fa: 'راز', en: 'Secret' }, confidential: true, note: 'n' };
  const merge = (...list) => mergeSources({ sources: [stored] }, list, { maySeeConfidential: true, nextId: () => 'new' });
  assert.deepEqual(merge({ id: 's1', confidential: true }), [stored]);
  assert.deepEqual(merge({ id: 's1', confidential: true, label: { fa: 'راز تازه' } }), [{ id: 's1', label: { fa: 'راز تازه', en: 'Secret' }, confidential: true }]);
  assert.deepEqual(merge({ id: 's1', confidential: false }), [{ id: 's1', label: {}, confidential: false }]);
  assert.deepEqual(merge({ id: 'other', confidential: true }, { confidential: true, label: { fa: ' ' } }), []);
});

test('mock: storage full -> 507 storage_full and the change is not kept', async () => {
  await as('lena');
  const before = await api.getArticle('d1');
  const set = storage.setItem.bind(storage);
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(api.updateArticle('d1', { deadline: '2027-01-01T10:00:00Z' }, { revision: before.revision }), (e) => e.status === 507 && e.code === 'storage_full');
  storage.setItem = set;
  assert.equal((await api.getArticle('d1')).revision, before.revision);
});
