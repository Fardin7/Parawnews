// Phase 5: breaking-news lane: pure rules + mock server (flag, ticker text, chief confirmation, withdraw, ticker feed).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { confirmChecks, checkBreakingConfirm, checkBreakingWithdraw, tickerState, tickerItem, checkTickerLabel, TICKER_MAX } from '../src/js/domain/breaking.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';
import { seedPermissionsFor } from '../src/js/config/permissions.js';

const user = (role, id) => ({ id, roleId: role, status: 'active', active: true, permissions: seedPermissionsFor(role) });
const LENA = user('editor', 'a2'), MARIA = user('chief', 'u-maria'), NEDA = user('reporter', 'a1');
const src = [{ id: 's1', label: { fa: 'منبع' }, confidential: false }];
const art = (over = {}) => ({ id: 'x', slug: 'article-x', status: 'in_review', isBreaking: true, sources: src, translations: [{ language: 'fa', status: 'approved' }],
  breaking: { flaggedBy: 'a1', flaggedAt: '2026-12-12T10:00:00Z', tickerLabel: { fa: 'متن نوار' } }, ...over });

test('confirmation needs the chief editor, a Persian ticker text and a public source', () => {
  assert.equal(checkBreakingConfirm(MARIA, art()), null);
  assert.equal(checkBreakingConfirm(LENA, art()).status, 403);
  assert.equal(checkBreakingConfirm(MARIA, art({ isBreaking: false })).code, 'not_breaking');
  const noLabel = checkBreakingConfirm(MARIA, art({ breaking: { flaggedAt: 'x', tickerLabel: {} } }));
  assert.equal(noLabel.status, 422); assert.ok(noLabel.errors.tickerLabel);
  const onlyConfidential = checkBreakingConfirm(MARIA, art({ sources: [{ id: 's', label: { fa: 'محرمانه' }, confidential: true }] }));
  assert.ok(onlyConfidential.errors.sources, 'a confidential source does not count');
  assert.equal(checkBreakingConfirm(MARIA, art({ breaking: { ...art().breaking, confirmedAt: 'y' } })).code, 'already_confirmed');
  assert.deepEqual(confirmChecks(art()).map((c) => c.ok), [true, true, true]);
});

test('ticker text limit and withdraw reason', () => {
  assert.equal(checkTickerLabel({ fa: 'x'.repeat(TICKER_MAX) }), null);
  assert.ok(checkTickerLabel({ en: 'x'.repeat(TICKER_MAX + 1) })['tickerLabel.en']);
  assert.equal(checkBreakingWithdraw(NEDA, art(), 'long enough').status, 403, 'reporters cannot pull items off the ticker');
  assert.equal(checkBreakingWithdraw(LENA, art(), 'no').status, 400);
  assert.equal(checkBreakingWithdraw(LENA, art(), 'Wrong place'), null);
});

test('ticker shows an item only when confirmed AND live in that language with a label', () => {
  const live = art({ status: 'published', publishedLanguages: ['fa'], breaking: { ...art().breaking, confirmedAt: '2026-12-12T11:00:00Z', tickerLabel: { fa: 'فوری', en: 'Breaking' } } });
  assert.equal(tickerState(art()), 'awaiting');
  assert.equal(tickerState({ ...live, status: 'approved' }), 'confirmed');
  assert.equal(tickerState(live), 'live');
  assert.equal(tickerItem([live], 'fa').label, 'فوری');
  assert.equal(tickerItem([live], 'en'), null, 'English not published: no English ticker even with a label');
  assert.equal(tickerItem([{ ...live, isBreaking: false }], 'fa'), null);
});

let api;
const NOW = new Date('2026-12-12T12:00:00Z');
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent, now: () => NOW }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: chief confirms d4, editors cannot; audit entry written', async () => {
  await as('lena');
  await assert.rejects(api.confirmBreaking('d4'), (e) => e.status === 403);
  await as('maria');
  const a = await api.confirmBreaking('d4', { revision: (await api.getArticle('d4')).revision });
  assert.equal(a.breaking.confirmedBy, 'u-maria');
  await assert.rejects(api.confirmBreaking('d4'), (e) => e.problem.code === 'already_confirmed');
  const log = await api.listAuditLog({ entityId: 'd4', action: 'breaking.confirm' });
  assert.equal(log.items[0].actorId, 'u-maria');
  const s = (await api.listArticles({ breaking: true })).items.find((x) => x.id === 'd4');
  assert.equal(s.breakingConfirmed, true);
});

test('mock: changing the ticker text resets confirmation; turning the flag off needs withdraw', async () => {
  await as('maria');
  await api.confirmBreaking('d4');
  await assert.rejects(api.updateArticle('d4', { isBreaking: false }), (e) => e.problem.code === 'use_withdraw');
  const a = await api.updateArticle('d4', { tickerLabel: { fa: 'متن تازهٔ نوار خبر' } });
  assert.equal(a.breaking.confirmedAt, undefined);
  assert.equal(a.breaking.tickerLabel.fa, 'متن تازهٔ نوار خبر');
  await assert.rejects(api.updateArticle('d4', { tickerLabel: { fa: 'x'.repeat(91) } }), (e) => e.status === 400);
});

test('mock: flag + ticker text on a PUBLISHED story need no correction note; withdraw keeps the story', async () => {
  await as('lena');
  const a = await api.updateArticle('c1', { isBreaking: true, tickerLabel: { fa: 'خبر فوری نمونه', en: 'Sample breaking' } });
  assert.equal(a.isBreaking, true); assert.equal(a.corrections.length, 0);
  await assert.rejects(api.withdrawBreaking('c1', { reason: 'no' }), (e) => e.status === 400);
  const w = await api.withdrawBreaking('c1', { reason: 'Wrong story flagged' });
  assert.equal(w.isBreaking, false); assert.equal(w.status, 'published'); assert.equal(w.breaking.withdrawReason, 'Wrong story flagged');
  assert.equal((await api.listAuditLog({ entityId: 'c1', action: 'breaking.withdraw' })).items[0].reason, 'Wrong story flagged');
});

test('mock: ticker feed (getBreaking) follows confirmation and publication', async () => {
  await as('maria');
  const before = await api.getBreaking('fa');
  assert.ok(before?.label, 'seeded confirmed public breaking item');
  await api.updateArticle('c1', { isBreaking: true, tickerLabel: { fa: 'کاروانسرا بازگشایی شد' } });
  assert.equal((await api.getBreaking('fa')).slug, before.slug, 'flagged but not confirmed: ticker unchanged');
  await api.confirmBreaking('c1');
  assert.equal((await api.getBreaking('fa')).label, 'کاروانسرا بازگشایی شد', 'newest confirmed live item wins');
  assert.equal((await api.getBreaking('de'))?.slug ?? before.slug, before.slug, 'no German label: German ticker keeps the older item');
});
