// Phase 4: per-language workflow (English, German): pure rules + mock server.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { translationActions, checkTranslationTransition, liveLanguages, unpublishedApproved, availableActions } from '../src/js/domain/workflow.js';
import { validateTranslation } from '../src/js/domain/article-rules.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';
import { seedPermissionsFor } from '../src/js/config/permissions.js';

const user = (role, id, reviewLanguages = []) => ({ id, roleId: role, status: 'active', active: true, reviewLanguages, permissions: seedPermissionsFor(role) });
const R = user('reporter', 'a1'), LENA = user('editor', 'a2', ['de', 'en']), MARIA = user('chief', 'u-maria', ['fa', 'en']);
const full = { headline: 'Headline', keyPoints: ['one', 'two', 'three'], bodyHtml: '<p>Body</p>' };
const art = (en = {}, over = {}) => ({
  id: 'x', status: 'draft', authorId: 'a1', createdBy: 'a1',
  translations: [{ language: 'fa', status: 'draft' }, { language: 'en', status: 'draft', ...full, ...en }, { language: 'de', status: 'not_started' }], ...over,
});

test('validateTranslation needs headline, three key points and body', () => {
  assert.deepEqual(validateTranslation(full), {});
  assert.deepEqual(Object.keys(validateTranslation({ keyPoints: ['a'] })).sort(), ['body', 'headline', 'keyPoints']);
});

test('language actions per role: editor of the story requests review, only native reviewers approve or send back', () => {
  assert.deepEqual(translationActions(R, art(), 'en'), ['request_review'], 'reporter on own draft');
  assert.deepEqual(translationActions(LENA, art({ status: 'awaiting_review' }), 'en'), ['approve', 'send_back']);
  assert.deepEqual(translationActions(LENA, art({ status: 'awaiting_review' }), 'de'), [], 'German not started');
  const deWaiting = art({}, { translations: [{ language: 'fa', status: 'draft' }, { language: 'de', status: 'awaiting_review', ...full }] });
  assert.deepEqual(translationActions(MARIA, deWaiting, 'de'), [], 'Maria is not a German reviewer');
  assert.deepEqual(translationActions(LENA, art(), 'fa'), [], 'Persian uses the article workflow');
});

test('checkTranslationTransition: codes for source language, not native, own text, live language, missing text, comment', () => {
  assert.equal(checkTranslationTransition(LENA, art(), 'fa', { action: 'request_review' }).code, 'source_language');
  assert.equal(checkTranslationTransition(user('editor', 'a4', ['de']), art({ status: 'awaiting_review' }), 'en', { action: 'approve' }).code, 'not_native_reviewer');
  assert.equal(checkTranslationTransition(LENA, art({ status: 'awaiting_review', updatedBy: 'a2' }), 'en', { action: 'approve' }).code, 'own_text');
  assert.equal(checkTranslationTransition(MARIA, art({ status: 'awaiting_review', updatedBy: 'u-maria' }), 'en', { action: 'approve' }), null, 'chief may override');
  const live = art({ status: 'approved' }, { status: 'published', publishedLanguages: ['fa', 'en'] });
  assert.equal(checkTranslationTransition(LENA, live, 'en', { action: 'send_back', comment: 'Please fix.' }).code, 'language_live');
  const p = checkTranslationTransition(R, art({ headline: '' }), 'en', { action: 'request_review' });
  assert.equal(p.status, 422); assert.equal(p.errors.headline, 'val.headline');
  assert.equal(checkTranslationTransition(LENA, art({ status: 'awaiting_review' }), 'en', { action: 'send_back', comment: 'no' }).errors.comment, 'val.comment');
  assert.equal(checkTranslationTransition(LENA, art(), 'en', { action: 'nope' }).status, 400);
});

test('live languages and "publish languages" on a published story', () => {
  const a = art({ status: 'approved' }, { status: 'published', publishedLanguages: ['fa'] });
  assert.deepEqual(liveLanguages(a), ['fa']);
  assert.deepEqual(unpublishedApproved(a), ['en']);
  assert.ok(availableActions(LENA, a).includes('publish_languages'));
  assert.ok(!availableActions(LENA, { ...a, publishedLanguages: ['fa', 'en'] }).includes('publish_languages'));
  assert.deepEqual(liveLanguages({ ...a, publishedLanguages: undefined, translations: [{ language: 'fa', status: 'approved' }] }), ['fa'], 'old records: approved = live');
});

// ---------------------------------------------------------------- mock server
const NOW = new Date('2026-12-12T12:00:00Z');
let api;
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent, now: () => NOW }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: write English by hand, request review, native reviewer approves; then it can be published', async () => {
  await as('lena');
  let a = await api.getArticle('d7');
  const de = a.translations.find((t) => t.language === 'de');
  assert.equal(de.status, 'awaiting_review');
  // Lena writes the English correction of a key point -> approved English goes back to draft (re-approval needed)
  const en = a.translations.find((t) => t.language === 'en');
  let r = await api.saveTranslation('d7', 'en', { keyPoints: [en.keyPoints[0], en.keyPoints[1], 'Construction starts in spring.'], origin: 'pasted_from_tool' }, { revision: a.revision });
  assert.equal(r.status, 'draft'); assert.equal(r.origin, 'pasted_from_tool'); assert.equal(r.updatedBy, 'a2');
  r = await api.transitionTranslation('d7', 'en', { action: 'request_review' }, { revision: r.revision });
  assert.equal(r.status, 'awaiting_review');
  await assert.rejects(api.transitionTranslation('d7', 'en', { action: 'approve' }, { revision: r.revision }), (e) => e.status === 403 && e.problem.code === 'own_text');
  await as('maria');
  r = await api.transitionTranslation('d7', 'en', { action: 'approve' }, { revision: r.revision });
  assert.equal(r.status, 'approved'); assert.equal(r.reviewerId, 'u-maria');
  await assert.rejects(api.transitionTranslation('d7', 'de', { action: 'approve' }, { revision: r.revision }), (e) => e.status === 403 && e.problem.code === 'not_native_reviewer');
  await as('lena');
  a = await api.getArticle('d7');
  await assert.rejects(api.transitionArticle('d7', { action: 'publish', languages: ['fa', 'en', 'de'] }, { revision: a.revision }), (e) => e.status === 422 && e.problem.errors.languages === 'val.langNotApproved');
  a = await api.transitionArticle('d7', { action: 'publish', languages: ['fa', 'en'] }, { revision: a.revision });
  assert.deepEqual(a.publishedLanguages, ['fa', 'en']);
  const log = await api.listAuditLog({ entityId: 'd7' });
  assert.ok(['translation.requestReview', 'translation.approve', 'article.publish'].every((x) => log.items.some((e) => e.action === x)));
});

test('mock: German approved later goes live with publish_languages; live text changes only with a correction note', async () => {
  await as('lena');
  let a = await api.getArticle('d7');
  a = await api.transitionArticle('d7', { action: 'publish', languages: ['fa', 'en'] }, { revision: a.revision });
  // German not live: editing it is not a correction, and autosave works
  let r = await api.saveTranslation('d7', 'de', { headline: 'Münchner Stadtrat beschließt Wohnungsplan (Beispiel)' }, { revision: a.revision, autosave: true });
  assert.equal(r.status, 'awaiting_review');
  await as('jonas');
  r = await api.transitionTranslation('d7', 'de', { action: 'approve' }, { revision: r.revision });
  a = await api.getArticle('d7');
  assert.deepEqual(unpublishedApproved(a), ['de']);
  a = await api.transitionArticle('d7', { action: 'publish_languages' }, { revision: a.revision });
  assert.deepEqual(a.publishedLanguages.sort(), ['de', 'en', 'fa']);
  // now German is live
  await assert.rejects(api.saveTranslation('d7', 'de', { headline: 'X' }, { revision: a.revision, autosave: true }), (e) => e.problem.code === 'correction_required');
  await assert.rejects(api.transitionTranslation('d7', 'de', { action: 'send_back', comment: 'Bitte prüfen.' }, { revision: a.revision }), (e) => e.problem.code === 'language_live');
  r = await api.saveTranslation('d7', 'de', { headline: 'Münchner Stadtrat beschließt Plan (Beispiel)', correctionNote: 'Überschrift präzisiert.' }, { revision: a.revision });
  assert.equal(r.status, 'approved');
  assert.equal((await api.getArticle('d7')).corrections.at(-1).note, 'Überschrift präzisiert.');
});

test('mock: send back a translation with a comment; source labels per language keep the Persian label', async () => {
  await as('jonas');
  let a = await api.getArticle('d7');
  let r = await api.transitionTranslation('d7', 'de', { action: 'send_back', comment: 'Bitte Zahlen prüfen.' }, { revision: a.revision });
  assert.equal(r.status, 'draft'); assert.equal(r.lastReview.text, 'Bitte Zahlen prüfen.');
  a = await api.getArticle('d7');
  const src = a.sources.find((s) => !s.confidential);
  if (src) {
    r = await api.saveTranslation('d7', 'de', { sourceLabels: { [src.id]: 'Stadtrat München' } }, { revision: a.revision });
    const after = (await api.getArticle('d7')).sources.find((s) => s.id === src.id);
    assert.equal(after.label.de, 'Stadtrat München');
    assert.equal(after.label.fa, src.label.fa);
  }
  await assert.rejects(api.transitionTranslation('d7', 'fa', { action: 'approve' }, { revision: r.revision }), (e) => e.status === 409 && e.problem.code === 'source_language');
});
