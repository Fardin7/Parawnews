// v0.11.0: corrections of published stories need a second person; changed Persian text reopens English and German.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { migrateDb } from '../src/js/api/seed.js';
import { correctionActions, checkCorrectionTransition } from '../src/js/domain/corrections.js';
import { needsCheck, translationActions } from '../src/js/domain/workflow.js';
import { seedPermissionsFor } from '../src/js/config/permissions.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

const NOTE = 'تعداد بازدیدکنندگان اصلاح شد.';
let api, storage;
beforeEach(() => { storage = new MemoryStorage(); api = createMockAdapter({ storage, sessionStorage: new MemoryStorage(), seedContent, now: () => new Date('2026-12-12T12:00:00Z') }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });
const refused = (promise, code) => assert.rejects(promise, (e) => { assert.equal(e.problem.code, code); return true; });
const fa = (a) => a.translations.find((t) => t.language === 'fa');
const propose = async (body = {}) => { const a = await api.getArticle('c1'); return api.proposeCorrection('c1', { notes: { fa: NOTE, en: 'Not kept: the text is Persian.' }, translations: [{ language: 'fa', headline: 'تیتر درست' }], ...body }, { revision: a.revision }); };
const decide = async (action, comment) => { const a = await api.getArticle('c1'); return api.transitionCorrection('c1', a.pendingCorrection.id, { action, comment }, { revision: a.revision }); };

test('who may decide: never the author, only with the review languages, no exception for the chief', () => {
  const user = (role, id, reviewLanguages) => ({ id, status: 'active', permissions: seedPermissionsFor(role), reviewLanguages });
  const c = { status: 'open', proposedBy: 'u-maria', languages: ['fa'] };
  assert.deepEqual(correctionActions(user('chief', 'u-maria', ['fa']), c), ['withdraw']);
  assert.deepEqual(correctionActions(user('editor', 'a2', ['fa']), c), ['approve', 'send_back']);
  assert.deepEqual(correctionActions(user('editor', 'a4', ['de', 'en']), c), []);
  assert.deepEqual(correctionActions(user('reporter', 'a1', ['fa']), c), []);
  assert.equal(checkCorrectionTransition(user('chief', 'u-maria', ['fa']), c, { action: 'approve' }).code, 'own_correction');
  assert.equal(checkCorrectionTransition(user('editor', 'a2', ['fa']), c, { action: 'send_back', comment: 'x' }).errors.comment, 'val.comment');
});

test('readers keep the current text until another person approves', async () => {
  await as('lena');
  const before = await api.getArticle('c1');
  await refused(propose({ notes: { fa: 'کوتاه' } }), 'validation');
  await refused(propose({ translations: [{ language: 'fa', headline: fa(before).headline }] }), 'nothing_changed');
  await refused(propose({ translations: [{ language: 'fa', headline: ' ' }] }), 'preconditions_failed');
  let a = await propose({ bylineHidden: true });
  assert.equal(fa(a).headline, fa(before).headline);
  assert.deepEqual([a.pendingCorrection.status, a.pendingCorrection.languages, a.corrections.length, a.correctionProposals], ['open', ['fa'], 0, undefined]);
  await refused(propose(), 'correction_open');
  await refused(decide('approve'), 'own_correction');
  await as('jonas');
  await refused(decide('approve'), 'not_native_reviewer');

  await as('maria');
  assert.ok((await api.listArticles({ reviewableBy: 'u-maria', pageSize: 100 })).items.some((x) => x.id === 'c1'));
  const view = await api.getCorrection('c1', a.pendingCorrection.id);
  assert.deepEqual([fa({ translations: view.before.translations }).headline, fa({ translations: view.after.translations }).headline, view.after.bylineHidden], [fa(before).headline, 'تیتر درست', true]);
  a = await decide('approve');
  assert.deepEqual([fa(a).headline, a.bylineHidden, a.status, a.pendingCorrection], ['تیتر درست', true, 'published', null]);
  assert.deepEqual(a.corrections.at(-1), { at: '2026-12-12T12:00:00.000Z', by: 'a2', approvedBy: 'u-maria', notes: { fa: NOTE } });
  const v = (await api.listVersions('c1'))[0];
  assert.deepEqual([v.kind, v.createdBy, v.approvedBy, v.correctionNotes], ['correction', 'a2', 'u-maria', { fa: NOTE }]);
});

test('sending back keeps the comment; the author can write a new one or withdraw it', async () => {
  await as('lena'); await propose();
  await as('maria');
  let a = await decide('send_back', 'لطفاً منبع را بررسی کنید.');
  assert.deepEqual([a.pendingCorrection.status, a.pendingCorrection.decisionComment], ['sent_back', 'لطفاً منبع را بررسی کنید.']);
  await refused(decide('approve'), 'transition_not_allowed');
  await as('lena');
  a = await propose();
  assert.equal(a.pendingCorrection.status, 'open');
  a = await decide('withdraw');
  assert.equal(a.pendingCorrection, null);
  assert.equal(a.corrections.length, 0);
});

test('a Persian correction marks live English and German until a native reviewer confirms them', async () => {
  await as('lena'); await propose();
  await as('maria');
  let a = await decide('approve');
  assert.deepEqual([needsCheck(a, 'en'), needsCheck(a, 'de')], [true, true]);
  assert.ok(a.translations.every((t) => t.status === 'approved'), 'readers keep the English and German text');
  assert.deepEqual((await api.listArticles({ pageSize: 100 })).items.find((x) => x.id === 'c1').needsCheck, ['en', 'de']);
  const maria = await api.getMe();
  assert.deepEqual(translationActions(maria, a, 'en'), ['confirm']);
  assert.deepEqual(translationActions(maria, a, 'de'), [], 'not a native German reviewer');
  const t = await api.transitionTranslation('c1', 'en', { action: 'confirm' }, { revision: a.revision });
  assert.equal(t.sourceChangedAt, undefined);
  await refused(api.transitionTranslation('c1', 'en', { action: 'confirm' }, { revision: t.revision }), 'transition_not_allowed');
  // Correcting the German text brings it up to date too.
  await as('jonas');
  a = await propose({ notes: { de: 'Die Zahl war falsch.' }, translations: [{ language: 'de', headline: 'Richtig' }] });
  await as('lena');
  a = await decide('approve');
  assert.equal(needsCheck(a, 'de'), false);
});

test('changed Persian text sends approved languages that are not live back to review', async () => {
  await as('lena');
  let a = await api.getArticle('d3'); // approved in all three languages, scheduled
  await api.saveTranslation('d3', 'fa', { headline: 'تیتر تازه' }, { revision: a.revision });
  a = await api.getArticle('d3');
  assert.deepEqual([a.status, ...a.translations.map((t) => t.status)], ['in_review', 'awaiting_review', 'awaiting_review', 'awaiting_review']);
});

test('unpublishing closes the open correction and never lets a marked language go live unchecked', async () => {
  await as('lena'); await propose();
  await as('maria'); await decide('approve');
  await as('lena'); await propose({ translations: [{ language: 'fa', headline: 'باز هم' }] });
  let a = await api.getArticle('c1');
  a = await api.transitionArticle('c1', { action: 'unpublish', reason: 'خطای جدی در متن' }, { revision: a.revision });
  assert.equal(a.pendingCorrection, null);
  assert.deepEqual(a.translations.filter((t) => t.language !== 'fa').map((t) => t.status), ['awaiting_review', 'awaiting_review']);
});

test('restoring an old version of a published story is a correction too', async () => {
  await as('lena'); const old = fa(await api.getArticle('c1')).headline; await propose();
  await as('maria'); await decide('approve');
  let a = await api.getArticle('c1');
  const v1 = (await api.listVersions('c1')).at(-1);
  await refused(api.restoreVersion('c1', v1.id, {}, { revision: a.revision }), 'validation');
  a = await api.restoreVersion('c1', v1.id, { correctionNotes: { fa: 'بازگشت به متن اولیه به دلیل خطا.' } }, { revision: a.revision });
  assert.deepEqual([fa(a).headline, a.pendingCorrection.restoredFrom], ['تیتر درست', v1.id]);
  await as('lena'); a = await decide('approve');
  assert.equal(fa(a).headline, old);
  assert.equal((await api.listVersions('c1'))[0].restoredFrom, v1.id);
});

test('confidential sources in a correction stay hidden from people without access', async () => {
  await as('lena');
  const { sources } = await api.getArticle('c1');
  const a = await propose({ sources: [...sources, { label: { fa: 'منبع محرمانه' }, confidential: true, note: 'phone' }] });
  await as('admin');
  assert.doesNotMatch(JSON.stringify(await api.getCorrection('c1', a.pendingCorrection.id)), /محرمانه|phone/);
  assert.doesNotMatch(JSON.stringify(await api.getArticle('c1')), /محرمانه|phone/);
  assert.doesNotMatch(JSON.stringify(await api.listAuditLog({ pageSize: 5 })), /محرمانه|phone/);
});

test('every language readers see changing needs its own note; no other gets one', async () => {
  await as('lena');
  const errors = async (body) => { try { await propose(body); } catch (e) { return e.problem.errors; } return null; };
  assert.deepEqual(await errors({ translations: undefined, bylineHidden: true, notes: { fa: NOTE } }), { 'notes.en': 'val.correctionNote', 'notes.de': 'val.correctionNote' });
  assert.deepEqual(await errors({ translations: [{ language: 'en', headline: 'Right' }], notes: { fa: NOTE } }), { 'notes.en': 'val.correctionNote' });
  const all = { fa: NOTE, en: 'The name is hidden.', de: 'Der Name ist verborgen.' };
  assert.deepEqual((await propose({ translations: undefined, bylineHidden: true, notes: all })).pendingCorrection.notes, all);
});

test('migration schema 5 -> 6: a note moves to the language it was written for', () => {
  const db = JSON.parse(storage.getItem('pn.admin.db.v1'));
  db.schemaVersion = 5;
  const a = db.articles[0];
  a.correctionProposals = [{ status: 'approved', decidedAt: 't1', languages: ['de'], note: 'Die Zahl war falsch.' }];
  a.corrections = [{ at: 't0', note: NOTE }, { at: 't1', note: 'Die Zahl war falsch.' }];
  db.versions[0].correctionNote = NOTE;
  migrateDb(db);
  assert.deepEqual([db.schemaVersion, a.corrections, a.correctionProposals[0].notes, db.versions[0].correctionNotes],
    [6, [{ at: 't0', notes: { fa: NOTE } }, { at: 't1', notes: { de: 'Die Zahl war falsch.' } }], { de: 'Die Zahl war falsch.' }, { fa: NOTE }]);
});

test('source addresses are web addresses, and the invitation log holds no email address', async () => {
  await as('neda');
  const a = await api.getArticle('d1');
  await refused(api.updateArticle('d1', { sources: [{ label: { fa: 'x' }, url: 'mailto:someone@example.org' }] }, { revision: a.revision }), 'validation');
  await as('admin');
  await api.inviteUser({ displayName: { fa: 'نو', en: 'New', de: 'Neu' }, email: 'new@example.org', roleId: 'reporter' });
  assert.doesNotMatch(JSON.stringify(await api.listAuditLog({ action: 'user.invite' })), /example\.org/);
});

test('migration schema 4 -> 5: editors may approve corrections, Lena reviews Persian', () => {
  const db = JSON.parse(storage.getItem('pn.admin.db.v1'));
  db.schemaVersion = 4;
  const editor = db.roles.find((r) => r.id === 'editor');
  editor.permissionCodes = editor.permissionCodes.filter((c) => c !== 'correction.approve');
  db.users.find((u) => u.id === 'a2').reviewLanguages = ['de', 'en'];
  migrateDb(db);
  assert.equal(db.schemaVersion, 6);
  assert.deepEqual(editor.permissionCodes, seedPermissionsFor('editor'));
  assert.ok(db.users.find((u) => u.id === 'a2').reviewLanguages.includes('fa'));
});
