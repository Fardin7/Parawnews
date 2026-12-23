// v0.8.0: categories (nested subcategories) + dynamic content types. Pure rules + mock adapter behaviour.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, validateTermInput, checkParent, isSelectable, treeOrder, pathName, rootOf, movedOrder, checkReorder, descendants, MAX_DEPTH } from '../src/js/domain/taxonomy.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { migrateDb, buildSeed } from '../src/js/api/seed.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

const name = (en, fa = 'نام', de = en) => ({ fa, en, de });
const TREE = [
  { id: 'politics', parentId: null, order: 1, active: true, name: name('Politics', 'سیاست') },
  { id: 'iran', parentId: 'politics', order: 2, active: true, name: name('Iran', 'ایران') },
  { id: 'germany', parentId: 'politics', order: 1, active: true, name: name('Germany') },
  { id: 'tehran', parentId: 'iran', order: 1, active: true, name: name('Tehran') },
  { id: 'sports', parentId: null, order: 2, active: false, name: name('Sports') },
  { id: 'football', parentId: 'sports', order: 1, active: true, name: name('Football') },
];

test('slugify: Latin lowercase with single hyphens; German letters folded', () => {
  assert.equal(slugify('  Middle East & Gulf '), 'middle-east-gulf');
  assert.equal(slugify('Außenpolitik Österreich'), 'aussenpolitik-osterreich');
  assert.equal(slugify('سیاست'), '');
});

test('names in fa/en/de are required, slug format + uniqueness', () => {
  assert.equal(validateTermInput({ name: name('Energy'), slug: 'energy' }, []), null);
  const e = validateTermInput({ name: { fa: ' ', en: 'x'.repeat(61) }, slug: 'Bad Slug' }, []);
  assert.deepEqual(e, { 'name.fa': 'tax.val.name', 'name.en': 'tax.val.nameLong', 'name.de': 'tax.val.name', slug: 'tax.val.slug' });
  assert.equal(validateTermInput({ name: name('A'), slug: 'energy' }, [{ slug: 'energy' }]).slug, 'tax.val.slugTaken');
  assert.equal(validateTermInput({ name: name('A'), slug: 'a--b' }, []).slug, 'tax.val.slug');
});

test('parents: no cycles, at most three levels (the subtree moves along)', () => {
  assert.equal(MAX_DEPTH, 3);
  assert.equal(checkParent(TREE, undefined, 'iran'), null, 'new level-3 under iran');
  assert.equal(checkParent(TREE, undefined, 'tehran'), 'tax.val.depth', 'level 4 refused');
  assert.equal(checkParent(TREE, 'politics', 'tehran'), 'tax.val.parentCycle');
  assert.equal(checkParent(TREE, 'iran', 'iran'), 'tax.val.parentCycle');
  assert.equal(checkParent(TREE, 'iran', 'sports'), null, 'iran + tehran fit under sports (3 levels)');
  assert.equal(checkParent(TREE, 'iran', 'football'), 'tax.val.depth', 'iran > tehran under football would be 4 levels');
  assert.equal(checkParent(TREE, 'iran', 'nope'), 'tax.val.parentMissing');
  assert.deepEqual(descendants(TREE, 'politics').sort(), ['germany', 'iran', 'tehran']);
});

test('selectable only when it and every parent are active; tree order, paths, root', () => {
  assert.equal(isSelectable(TREE, 'tehran'), true);
  assert.equal(isSelectable(TREE, 'football'), false, 'parent sports is inactive');
  assert.deepEqual(treeOrder(TREE).map((s) => `${s.depth}:${s.id}`), ['1:politics', '2:germany', '2:iran', '3:tehran', '1:sports', '2:football']);
  assert.equal(pathName(TREE, 'tehran', 'fa'), 'سیاست › ایران › نام');
  assert.equal(pathName(TREE, 'tehran', 'en'), 'Politics › Iran › Tehran');
  assert.equal(rootOf(TREE, 'tehran'), 'politics');
});

test('reorder: one step among siblings; requests must list exactly the siblings', () => {
  assert.deepEqual(movedOrder(TREE, 'iran', 'up'), ['iran', 'germany']);
  assert.equal(movedOrder(TREE, 'germany', 'up'), null);
  assert.deepEqual(movedOrder(TREE, 'politics', 'down'), ['sports', 'politics']);
  assert.equal(checkReorder(TREE, 'politics', ['iran', 'germany']), true);
  assert.equal(checkReorder(TREE, 'politics', ['iran']), false);
  assert.equal(checkReorder(TREE, 'politics', ['iran', 'iran']), false);
  assert.equal(checkReorder(TREE, null, ['politics', 'iran']), false);
});

let api;
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: chief creates a category, a subcategory and a third level; a fourth is refused; editors cannot', async () => {
  await as('lena');
  await assert.rejects(api.createSection({ name: name('Energy'), slug: 'energy' }), (e) => e.status === 403);
  await as('maria');
  const energy = await api.createSection({ name: name('Energy', 'انرژی', 'Energie'), slug: 'energy' });
  assert.equal(energy.parentId, null);
  assert.equal(energy.order, 7);
  const oil = await api.createSection({ name: name('Oil'), slug: 'oil', parentId: 'energy' });
  const opec = await api.createSection({ name: name('OPEC'), slug: 'opec', parentId: 'oil' });
  assert.equal(opec.parentId, 'oil');
  await assert.rejects(api.createSection({ name: name('Deep'), slug: 'deep', parentId: 'opec' }), (e) => e.status === 400 && e.problem.errors.parentId === 'tax.val.depth');
  await assert.rejects(api.createSection({ name: name('Dup'), slug: 'oil' }), (e) => e.problem.errors.slug === 'tax.val.slugTaken');
  await assert.rejects(api.createSection({ name: { en: 'Only English' }, slug: 'x' }), (e) => e.problem.errors['name.fa'] === 'tax.val.name');
  const log = await api.listAuditLog({ action: 'section.create' });
  assert.equal(log.items.length, 3);
  assert.equal(oil.revision, 1);
});

test('mock: edit names/slug (id stays), move with cycle + depth checks, reorder, deactivate keeps stories', async () => {
  await as('admin');
  const s = (await api.listSections()).find((x) => x.id === 'politics-iran');
  const upd = await api.updateSection(s.id, { name: { en: 'Iran politics' }, slug: 'iran' }, { revision: s.revision });
  assert.equal(upd.id, 'politics-iran');
  assert.equal(upd.slug, 'iran');
  assert.equal(upd.name.fa, 'ایران', 'other languages kept');
  await assert.rejects(api.updateSection('politics', { parentId: 'politics-iran' }), (e) => e.problem.errors.parentId === 'tax.val.parentCycle');
  const moved = await api.updateSection('politics-germany', { parentId: 'economy' });
  assert.equal(moved.parentId, 'economy');
  const order = await api.reorderSections({ parentId: null, orderedIds: ['local', 'politics', 'economy', 'culture', 'sports', 'tech'] });
  assert.equal(order[0].id, 'local');
  await assert.rejects(api.reorderSections({ parentId: null, orderedIds: ['local'] }), (e) => e.status === 400);
  // deactivate a parent: its subcategory can no longer be chosen, existing stories keep theirs
  await as('maria');
  const iranStory = await api.createArticle({ sectionIds: ['politics-iran'] });
  await api.updateSection('politics', { active: false });
  await assert.rejects(api.createArticle({ sectionIds: ['politics-iran'] }), (e) => e.status === 400);
  const kept = await api.updateArticle(iranStory.id, { sectionIds: ['politics-iran', 'tech'] }, { revision: iranStory.revision });
  assert.deepEqual(kept.sectionIds, ['politics-iran', 'tech'], 'a category the story already has may stay');
});

test('mock: the last active top-level category / content type cannot be switched off', async () => {
  await as('admin');
  for (const id of ['economy', 'culture', 'sports', 'tech', 'local']) await api.updateSection(id, { active: false });
  await assert.rejects(api.updateSection('politics', { active: false }), (e) => e.status === 409 && e.problem.code === 'last_active');
  await api.updateContentType('article', { active: false });
  await api.updateContentType('report', { active: false });
  await assert.rejects(api.updateContentType('news', { active: false }), (e) => e.problem.code === 'last_active');
});

test('mock: list filter by category includes its subcategories', async () => {
  await as('maria');
  const a = await api.createArticle({ sectionIds: ['politics-germany'] });
  const all = await api.listArticles({ section: 'politics', pageSize: 100 });
  assert.ok(all.items.some((x) => x.id === a.id));
  const sub = await api.listArticles({ section: 'politics-germany', pageSize: 100 });
  assert.deepEqual(sub.items.map((x) => x.id), [a.id]);
});

test('mock: content types seeded News/Article/Report; chief adds one, renames, reorders; filter + counts', async () => {
  await as('lena');
  const seeded = await api.listContentTypes();
  assert.deepEqual(seeded.map((c) => c.id), ['news', 'article', 'report']);
  assert.deepEqual(seeded.map((c) => c.name.en), ['News', 'Article', 'Report']);
  assert.ok(seeded[0].counts.articles > seeded[2].counts.articles);
  await assert.rejects(api.createContentType({ name: name('Interview'), slug: 'interview' }), (e) => e.status === 403);
  await as('maria');
  const iv = await api.createContentType({ name: name('Interview', 'گفت‌وگو', 'Interview'), slug: 'interview' });
  assert.equal(iv.order, 4);
  await api.updateContentType('interview', { name: { de: 'Gespräch' } }, { revision: 1 });
  await api.reorderContentTypes({ orderedIds: ['interview', 'news', 'article', 'report'] });
  assert.equal((await api.listContentTypes())[0].id, 'interview');
  const story = await api.createArticle({ sectionIds: ['tech'], typeId: 'interview' });
  assert.equal(story.typeId, 'interview');
  assert.deepEqual((await api.listArticles({ type: 'interview' })).items.map((x) => x.id), [story.id]);
  assert.equal((await api.listArticles({ type: 'report', pageSize: 100 })).items.every((x) => x.typeId === 'report'), true);
});

test('mock: stories default to the first active type; inactive types refused; type change on a published story needs no correction', async () => {
  await as('lena');
  const a = await api.createArticle({ sectionIds: ['tech'] });
  assert.equal(a.typeId, 'news');
  await as('maria');
  await api.updateContentType('report', { active: false });
  await as('lena');
  await assert.rejects(api.createArticle({ sectionIds: ['tech'], typeId: 'report' }), (e) => Boolean(e.problem.errors.typeId));
  await assert.rejects(api.updateArticle(a.id, { typeId: 'report' }, { revision: a.revision }), (e) => e.status === 400);
  const published = await api.getArticle('t1');
  const changed = await api.updateArticle('t1', { typeId: 'article' }, { revision: published.revision });
  assert.equal(changed.typeId, 'article');
  assert.equal((await api.listAuditLog({ action: 'article.changeType' })).items[0].entityId, 't1');
});

test('seed migration 1 -> 2 keeps demo work and adds types + tree fields', () => {
  const v2 = buildSeed(seedContent);
  const v1 = structuredClone(v2);
  v1.schemaVersion = 1; delete v1.contentTypes;
  v1.sections = v1.sections.filter((s) => !s.parentId).map(({ parentId, slug, order, ...rest }) => rest);
  for (const a of v1.articles) delete a.typeId;
  v1.articles[0].translations[0].headline = 'kept';
  const m = migrateDb(v1);
  assert.equal(m.schemaVersion, 5); // migrates on through 2 -> 3 (locations), 4 (roles) and 5 (corrections)
  assert.equal(m.articles[0].translations[0].headline, 'kept');
  assert.ok(m.articles.every((a) => a.typeId));
  assert.equal(m.contentTypes.length, 3);
  assert.ok(m.sections.every((s) => s.slug && 'parentId' in s && s.order));
  assert.equal(m.sections.length, 8);
});
