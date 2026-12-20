// Phase 3: workflow state machine (pure) + mock server transitions, corrections, version restore, audit filters.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { TRANSITIONS, availableActions, checkTransition, checkCorrectionNote, approvedLanguages } from '../src/js/domain/workflow.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';
import { seedPermissionsFor } from '../src/js/config/permissions.js';

const user = (role, id = role) => ({ id, roleId: role, status: 'active', active: true, permissions: seedPermissionsFor(role) });
const R = user('reporter', 'a1'), E = user('editor', 'a2'), C = user('chief', 'u-maria'), A = user('admin', 'u-admin');
const ready = (over = {}) => ({
  id: 'x', status: 'draft', authorId: 'a1', createdBy: 'a1', sectionIds: ['local'], place: { lat: 1, lon: 2 }, sources: [{ label: { fa: 'منبع' } }], images: [],
  translations: [{ language: 'fa', status: 'draft', headline: 'تیتر', keyPoints: ['۱', '۲', '۳'], bodyHtml: '<p>متن</p>' }, { language: 'en', status: 'not_started' }], ...over,
});
const NOWMS = Date.parse('2026-12-12T12:00:00Z');

test('state table: every target is a known status and every action names a permission', () => {
  const statuses = ['draft', 'in_review', 'approved', 'scheduled', 'published', 'unpublished'];
  for (const [k, tr] of Object.entries(TRANSITIONS)) {
    assert.ok(statuses.includes(tr.to), k);
    assert.ok(tr.from.every((f) => statuses.includes(f)), k);
    assert.match(tr.perm, /^article\./);
  }
});

test('availableActions per role and status', () => {
  assert.deepEqual(availableActions(R, ready()), ['submit']);
  assert.deepEqual(availableActions(R, ready({ status: 'in_review' })), []);
  assert.deepEqual(availableActions(E, ready({ status: 'in_review' })), ['approve', 'send_back']);
  assert.deepEqual(availableActions(E, ready({ status: 'approved' })), ['send_back', 'schedule', 'publish']);
  assert.deepEqual(availableActions(E, ready({ status: 'scheduled' })), ['send_back', 'unschedule', 'publish']);
  assert.deepEqual(availableActions(E, ready({ status: 'published' })), ['unpublish']);
  assert.deepEqual(availableActions(E, ready({ status: 'unpublished' })), ['restore']);
  assert.deepEqual(availableActions(A, ready({ status: 'in_review' })), [], 'administrators do not run the newsroom workflow');
});

test('four-eyes rule: an editor cannot approve their own story; the chief can (workflow.override)', () => {
  const own = ready({ status: 'in_review', authorId: 'a2', createdBy: 'a2' });
  assert.ok(!availableActions(E, own).includes('approve'));
  assert.deepEqual(checkTransition(E, own, { action: 'approve' }), { status: 403, code: 'own_story' });
  assert.ok(availableActions(C, { ...own, authorId: 'u-maria', createdBy: 'u-maria' }).includes('approve'));
});

test('input checks: comment, reason, schedule window, languages', () => {
  const ir = ready({ status: 'in_review' });
  assert.equal(checkTransition(E, ir, { action: 'send_back', comment: 'کم' }).errors.comment, 'val.comment');
  assert.equal(checkTransition(E, ir, { action: 'send_back', comment: 'لطفاً منبع دوم را اضافه کنید' }), null);
  assert.equal(checkTransition(E, ready({ status: 'published' }), { action: 'unpublish', reason: '' }).errors.reason, 'val.reason');
  const ap = ready({ status: 'approved', translations: [{ ...ready().translations[0], status: 'approved' }, { language: 'en', status: 'draft' }] });
  const at = (min) => new Date(NOWMS + min * 60000).toISOString();
  assert.equal(checkTransition(E, ap, { action: 'schedule', scheduledAt: at(2) }, { now: NOWMS }).errors.scheduledAt, 'val.schedulePast');
  assert.equal(checkTransition(E, ap, { action: 'schedule', scheduledAt: at(60 * 24 * 400) }, { now: NOWMS }).errors.scheduledAt, 'val.scheduleFar');
  assert.equal(checkTransition(E, ap, { action: 'schedule', scheduledAt: 'nope' }, { now: NOWMS }).errors.scheduledAt, 'val.scheduleMissing');
  assert.equal(checkTransition(E, ap, { action: 'schedule', scheduledAt: at(30) }, { now: NOWMS }), null);
  assert.deepEqual(approvedLanguages(ap), ['fa']);
  assert.equal(checkTransition(E, ap, { action: 'publish', languages: ['fa', 'en'] }).errors.languages, 'val.langNotApproved');
  assert.equal(checkTransition(E, ap, { action: 'publish' }), null);
  assert.equal(checkTransition(E, ready({ status: 'approved' }), { action: 'publish' }).errors.languages, 'val.sourceNotApproved');
  assert.equal(checkTransition(E, ready(), { action: 'publish' }).code, 'transition_not_allowed');
  assert.equal(checkTransition(E, ready(), { action: 'fly' }).status, 400);
});

test('correction note: 10 to 1000 characters', () => {
  assert.equal(checkCorrectionNote('کوتاه'), 'val.correctionNote');
  assert.equal(checkCorrectionNote('تاریخ مسابقه اصلاح شد.'), null);
  assert.equal(checkCorrectionNote('x'.repeat(1001)), 'val.tooLong');
});

// ---------------------------------------------------------------- mock server
let api;
const NOW = new Date('2026-12-12T12:00:00Z');
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent, now: () => NOW }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });
const tr = async (id, req) => { const a = await api.getArticle(id); return api.transitionArticle(id, req, { revision: a.revision }); };

test('full path: review -> send back -> resubmit -> approve -> schedule -> unschedule -> publish -> unpublish -> restore', async () => {
  await as('lena');
  let a = await tr('d2', { action: 'send_back', comment: 'لطفاً عدد بودجه را با منبع دوم تأیید کنید.' });
  assert.equal(a.status, 'draft');
  assert.equal(a.lastReview.text, 'لطفاً عدد بودجه را با منبع دوم تأیید کنید.');
  assert.equal(a.translations.find((t) => t.language === 'fa').status, 'draft');
  a = await tr('d2', { action: 'submit' });
  a = await tr('d2', { action: 'approve' });
  assert.equal(a.status, 'approved');
  assert.equal(a.approvedBy, 'a2');
  assert.equal(a.lastReview, undefined);
  a = await tr('d2', { action: 'schedule', scheduledAt: '2026-12-13T08:00:00Z' });
  assert.equal(a.status, 'scheduled');
  assert.equal(a.scheduledAt, '2026-12-13T08:00:00.000Z');
  a = await tr('d2', { action: 'unschedule' });
  assert.equal(a.status, 'approved');
  assert.equal(a.scheduledAt, undefined);
  a = await tr('d2', { action: 'publish' });
  assert.equal(a.status, 'published');
  assert.equal(a.publishedAt, NOW.toISOString());
  assert.deepEqual(a.publishedLanguages, ['fa']);
  await assert.rejects(tr('d2', { action: 'unpublish', reason: '' }), (e) => e.status === 422 && e.problem.errors.reason === 'val.reason');
  a = await tr('d2', { action: 'unpublish', reason: 'منبع اصلی خبر را پس گرفت.' });
  assert.equal(a.status, 'unpublished');
  assert.equal(a.unpublishReason, 'منبع اصلی خبر را پس گرفت.');
  a = await tr('d2', { action: 'restore' });
  assert.equal(a.status, 'draft');
  const log = await api.listAuditLog({ entityId: 'd2', pageSize: 50 });
  const actions = log.items.map((e) => e.action);
  for (const x of ['article.sendBack', 'article.submit', 'article.approve', 'article.schedule', 'article.unschedule', 'article.publish', 'article.unpublish', 'article.restore']) assert.ok(actions.includes(x), x);
  assert.equal(log.items.find((e) => e.action === 'article.unpublish').reason, 'منبع اصلی خبر را پس گرفت.');
  const vs = await api.listVersions('d2');
  assert.ok(vs.filter((v) => v.kind === 'transition').length >= 8);
});

test('server refuses: wrong status (409), reporter approving (403), own story (403 own_story), stale revision (412)', async () => {
  await as('lena');
  await assert.rejects(tr('d1', { action: 'publish' }), (e) => e.status === 409);
  await assert.rejects(tr('d3', { action: 'send_back', comment: 'x' }), (e) => e.status === 422);
  const d3 = await api.getArticle('d3');
  await assert.rejects(api.transitionArticle('d3', { action: 'unschedule' }, { revision: d3.revision - 1 }), (e) => e.status === 412);
  await as('neda');
  await assert.rejects(tr('d1', { action: 'approve' }), (e) => e.status === 409 || e.status === 403);
  await as('lena');
  const n = await api.createArticle({ sectionIds: ['local'], place: { placeId: 'berlin' } });
  const t = await api.saveTranslation(n.id, 'fa', { headline: 'تیتر', keyPoints: ['۱', '۲', '۳'], bodyHtml: '<p>متن</p>' }, { revision: n.revision });
  const u = await api.updateArticle(n.id, { sources: [{ label: { fa: 'منبع' } }] }, { revision: t.revision });
  const s = await api.transitionArticle(n.id, { action: 'submit' }, { revision: u.revision });
  await assert.rejects(api.transitionArticle(n.id, { action: 'approve' }, { revision: s.revision }), (e) => e.status === 403 && e.problem.code === 'own_story');
  await as('maria');
  const ok = await tr(n.id, { action: 'approve' });
  assert.equal(ok.status, 'approved');
});

test('corrections: published text changes need a note, show "corrected on", no autosave; one entry per save', async () => {
  await as('lena');
  const a = await api.getArticle('c1');
  await assert.rejects(api.saveTranslation('c1', 'fa', { headline: 'x' }, { revision: a.revision }), (e) => e.problem.code === 'correction_required');
  await assert.rejects(api.saveTranslation('c1', 'fa', { headline: 'x' }, { revision: a.revision, autosave: true }), (e) => e.problem.code === 'correction_required');
  await assert.rejects(api.saveTranslation('c1', 'fa', { headline: 'x', correctionNote: 'کوتاه' }, { revision: a.revision }), (e) => e.status === 400);
  const note = 'تعداد بازدیدکنندگان اصلاح شد.';
  const fa = a.translations.find((t) => t.language === 'fa');
  const t = await api.saveTranslation('c1', 'fa', { headline: fa.headline + ' (اصلاح)', correctionNote: note }, { revision: a.revision });
  assert.equal(t.status, 'approved', 'a correction stays live: no new approval round');
  const b = await api.updateArticle('c1', { bylineHidden: true, correctionNote: note }, { revision: t.revision });
  assert.equal(b.status, 'published');
  assert.equal(b.corrections.length, 1, 'text + metadata in one save = one public correction');
  assert.equal(b.corrections[0].note, note);
  assert.equal(b.correctedAt, NOW.toISOString());
  const vs = await api.listVersions('c1');
  assert.equal(vs[0].kind, 'correction');
  assert.equal(vs[0].correctionNote, note);
});

test('version restore: creates a new version, keeps status, needs a note on published stories, approved -> back to review', async () => {
  await as('jonas');
  let a = await api.getArticle('d7');
  const v1 = (await api.listVersions('d7')).at(-1);
  const orig = (await api.getVersion('d7', v1.id)).snapshot.translations.find((t) => t.language === 'fa').headline;
  const t = await api.saveTranslation('d7', 'fa', { headline: 'تیتر عوض شد' }, { revision: a.revision });
  a = await api.getArticle('d7');
  const r = await api.restoreVersion('d7', v1.id, {}, { revision: t.revision });
  assert.equal(r.translations.find((x) => x.language === 'fa').headline, orig);
  const vs = await api.listVersions('d7');
  assert.equal(vs[0].kind, 'restore');
  assert.equal(vs[0].restoredFrom, v1.id);
  assert.ok(vs.length >= 3, 'history is never rewritten');
  await as('lena');
  const c = await api.getArticle('c1');
  const cv = (await api.listVersions('c1')).at(-1);
  await assert.rejects(api.restoreVersion('c1', cv.id, {}, { revision: c.revision }), (e) => e.status === 400);
  const rc = await api.restoreVersion('c1', cv.id, { correctionNote: 'بازگشت به متن اولیه به دلیل خطا.' }, { revision: c.revision });
  assert.equal(rc.status, 'published');
  assert.equal(rc.corrections.length, 1);
  await as('neda');
  await assert.rejects(api.restoreVersion('d1', 'd1-v1', {}, { revision: 1 }), (e) => e.status === 403);
});

test('audit log filters: actor, action prefix, entity, date range', async () => {
  await as('lena');
  await tr('d2', { action: 'approve' });
  await as('maria');
  const byLena = await api.listAuditLog({ actorId: 'a2', pageSize: 100 });
  assert.ok(byLena.items.length > 0 && byLena.items.every((e) => e.actorId === 'a2'));
  const articles = await api.listAuditLog({ action: 'article', pageSize: 100 });
  assert.ok(articles.items.every((e) => e.action.startsWith('article.')));
  const d2 = await api.listAuditLog({ entityId: 'd2' });
  assert.ok(d2.items.every((e) => e.entityId === 'd2'));
  const future = await api.listAuditLog({ from: '2027-01-01T00:00:00Z' });
  assert.equal(future.total, 0);
});
