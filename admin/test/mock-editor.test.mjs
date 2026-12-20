// Phase 2: mock server behaviour behind the editor (update, save translation, autosave, submit, scoping).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

let api;
const NOW = new Date('2026-12-12T12:00:00Z');
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent, now: () => NOW }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });
const ready = { headline: 'تیتر آزمون', keyPoints: ['یک', 'دو', 'سه'], bodyHtml: '<p>متن</p>' };

test('createArticle: reporter creates a Persian draft with place coordinates', async () => {
  await as('neda');
  const a = await api.createArticle({ sectionIds: ['local'], place: { placeId: 'kermanshah' } });
  assert.equal(a.status, 'draft');
  assert.equal(a.authorId, 'a1');
  assert.equal(typeof a.place.lat, 'number');
  assert.equal(a.translations.find((t) => t.language === 'fa').status, 'draft');
  await assert.rejects(api.createArticle({ sectionIds: ['local', 'economy', 'sports'] }), (e) => e.status === 400);
});

test('saveTranslation: manual save makes a version + audit entry, autosave does neither; stale revision -> 412', async () => {
  await as('neda');
  const a = await api.getArticle('d1');
  const v0 = (await api.listVersions('d1')).length;
  const r1 = await api.saveTranslation('d1', 'fa', { headline: 'خودکار' }, { revision: a.revision, autosave: true });
  assert.equal((await api.listVersions('d1')).length, v0);
  const r2 = await api.saveTranslation('d1', 'fa', { headline: 'دستی' }, { revision: r1.revision });
  const vs = await api.listVersions('d1');
  assert.equal(vs.length, v0 + 1);
  assert.match(vs[0].summary, /^fa: headline/);
  assert.equal(r2.revision, r1.revision + 1);
  await assert.rejects(api.saveTranslation('d1', 'fa', { headline: 'x' }, { revision: a.revision }), (e) => e.status === 412);
  await assert.rejects(api.saveTranslation('d1', 'fa', { headline: 'x'.repeat(201) }, { revision: r2.revision }), (e) => e.status === 400);
});

test('editing approved Persian text of an approved story sends it back to review (no silent edits after sign-off)', async () => {
  await as('jonas');
  const a = await api.getArticle('d7');
  const fa = a.translations.find((t) => t.language === 'fa');
  assert.equal(a.status, 'approved');
  assert.equal(fa.status, 'approved');
  const r = await api.saveTranslation('d7', 'fa', { headline: fa.headline + ' تازه' }, { revision: a.revision });
  assert.equal(r.status, 'awaiting_review');
  const after = await api.getArticle('d7');
  assert.equal(after.status, 'in_review');
  const log = await api.listAuditLog({ entityId: 'd7' });
  assert.ok(log.items.some((e) => e.action === 'article.reopened'));
});

test('reporters cannot see or edit other reporters\' drafts (404, not 403: no existence leak)', async () => {
  await as('arash');
  await assert.rejects(api.getArticle('d1'), (e) => e.status === 404);
  await assert.rejects(api.saveTranslation('d1', 'fa', { headline: 'x' }, { revision: 1 }), (e) => e.status === 404);
});

test('published stories: text and metadata need a correction (409); moving sections is allowed for editors', async () => {
  await as('lena');
  const a = await api.getArticle('c1');
  assert.equal(a.status, 'published');
  await assert.rejects(api.saveTranslation('c1', 'fa', { headline: 'x' }, { revision: a.revision }), (e) => e.status === 409 && e.problem.code === 'correction_required');
  await assert.rejects(api.updateArticle('c1', { bylineHidden: true }, { revision: a.revision }), (e) => e.status === 409 && e.problem.code === 'correction_required');
  const moved = await api.updateArticle('c1', { sectionIds: ['culture', 'local'] }, { revision: a.revision });
  assert.deepEqual(moved.sectionIds, ['culture', 'local']);
  const log = await api.listAuditLog({ pageSize: 5 });
  assert.equal(log.items[0].action, 'article.moveSection');
});

test('updateArticle validates sections, place, source URLs and keeps confidential sources flagged', async () => {
  await as('neda');
  const a = await api.getArticle('d1');
  await assert.rejects(api.updateArticle('d1', { sectionIds: ['nope'] }, { revision: a.revision }), (e) => e.status === 400);
  await assert.rejects(api.updateArticle('d1', { sources: [{ label: { fa: 'x' }, url: 'javascript:alert(1)' }] }, { revision: a.revision }), (e) => e.status === 400);
  const r = await api.updateArticle('d1', { sources: [{ label: { fa: 'عمومی' }, url: 'https://example.org' }, { label: { fa: 'منبع محرمانه' }, note: 'تلفن', confidential: true }] }, { revision: a.revision });
  assert.equal(r.sources.length, 2);
  assert.equal(r.sources[1].confidential, true);
  const same = await api.updateArticle('d1', { sources: r.sources }, { revision: r.revision });
  assert.equal(same.revision, r.revision, 'a save without changes is a no-op (no revision bump, no audit noise)');
});

test('submit: 422 with field errors when not ready; otherwise in_review + Persian awaiting review', async () => {
  await as('neda');
  const n = await api.createArticle({ sectionIds: ['local'], place: { placeId: 'kermanshah' } });
  await assert.rejects(api.transitionArticle(n.id, { action: 'submit' }, { revision: n.revision }),
    (e) => e.status === 422 && e.problem.code === 'preconditions_failed' && Boolean(e.problem.errors.headline && e.problem.errors.keyPoints && e.problem.errors.sources));
  const t = await api.saveTranslation(n.id, 'fa', ready, { revision: n.revision });
  const u = await api.updateArticle(n.id, { sources: [{ label: { fa: 'اطلاعیه' } }] }, { revision: t.revision });
  const s = await api.transitionArticle(n.id, { action: 'submit' }, { revision: u.revision });
  assert.equal(s.status, 'in_review');
  assert.equal(s.translations.find((x) => x.language === 'fa').status, 'awaiting_review');
  await assert.rejects(api.transitionArticle(n.id, { action: 'submit' }, { revision: s.revision }), (e) => e.status === 409);
  await assert.rejects(api.transitionArticle(n.id, { action: 'approve' }, { revision: s.revision }), (e) => e.status === 403);
});

test('saving the Persian source label keeps the English and German labels and makes no version when nothing changed', async () => {
  await as('neda');
  const a = await api.getArticle('d1');
  const versions = (await api.listVersions('d1')).length;
  const same = a.sources.map((s) => ({ id: s.id, label: { fa: s.label.fa }, confidential: s.confidential })); // what the editor sends
  const r = await api.updateArticle('d1', { sources: same }, { revision: a.revision });
  assert.equal(r.revision, a.revision, 'no change, no new revision');
  assert.equal((await api.listVersions('d1')).length, versions);
  assert.deepEqual(r.sources[0].label, a.sources[0].label, 'en/de labels kept');
  const r2 = await api.updateArticle('d1', { sources: [{ ...same[0], label: 'اطلاعیهٔ تازه' }] }, { revision: r.revision });
  assert.equal(r2.sources[0].label.fa, 'اطلاعیهٔ تازه');
  assert.equal(r2.sources[0].label.en, a.sources[0].label.en);
});
