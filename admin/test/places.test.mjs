// v0.9.0: dynamic locations (places on the map). Pure rules + mock adapter behaviour + schema 2 -> 3 migration.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { validatePlaceInput, parseCoord, mapPosition, placeRecord, placeLabel } from '../src/js/domain/places.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { migrateDb, buildSeed } from '../src/js/api/seed.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

const name = (en, fa = 'نام', de = en) => ({ fa, en, de });
const SANANDAJ = { name: name('Sanandaj', 'سنندج'), region: { en: 'Iran', fa: 'ایران' }, slug: 'sanandaj', lat: 35.3144, lon: 46.9923 };

test('map position reproduces the public sample map for all six seed places', () => {
  for (const p of seedContent.places) {
    const pos = mapPosition(p.lat, p.lon);
    assert.ok(pos, p.id);
    assert.ok(Math.abs(pos.x - p.x) < 0.05 && Math.abs(pos.y - p.y) < 0.05, `${p.id}: ${pos.x},${pos.y} vs ${p.x},${p.y}`);
  }
  assert.equal(mapPosition(40.71, -74.0), null, 'New York is outside the sample map');
});

test('place input: names in fa/en/de, slug, optional region, coordinates in range', () => {
  assert.equal(validatePlaceInput(SANANDAJ, []), null);
  const e = validatePlaceInput({ name: { en: 'X' }, slug: 'x', lat: 91, lon: '' }, [{ slug: 'x' }]);
  assert.equal(e['name.fa'], 'tax.val.name');
  assert.equal(e.slug, 'tax.val.slugTaken');
  assert.equal(e.lat, 'place.val.lat');
  assert.equal(e.lon, 'place.val.lon');
  assert.equal(validatePlaceInput({ ...SANANDAJ, region: { en: 'r'.repeat(61) } }, [])['region.en'], 'tax.val.nameLong');
  assert.equal(validatePlaceInput({ ...SANANDAJ, lat: -90, lon: 180 }, []), null);
});

test('coordinates: Persian/Arabic digits and decimal comma accepted, junk refused', () => {
  assert.equal(parseCoord('۳۴٫۳۱'), 34.31);
  assert.equal(parseCoord('47,06'), 47.06);
  assert.equal(parseCoord('−3.5'), -3.5);
  assert.ok(Number.isNaN(parseCoord('34.3N')));
  assert.ok(Number.isNaN(parseCoord('')));
});

test('stored record: trimmed names, empty region languages dropped, 6 decimals, map position or null', () => {
  const r = placeRecord({ ...SANANDAJ, name: { fa: ' سنندج ', en: 'Sanandaj', de: 'Sanandadsch' }, region: { fa: 'ایران', en: '', de: ' ' }, lat: 35.31441234 });
  assert.equal(r.name.fa, 'سنندج');
  assert.deepEqual(r.region, { fa: 'ایران' });
  assert.equal(r.lat, 35.314412);
  assert.ok(r.x > 0 && r.y > 0);
  assert.equal(placeRecord({ ...SANANDAJ, lat: 40.71, lon: -74 }).x, null);
  assert.equal(placeLabel(r, 'en'), 'Sanandaj (ایران)', 'falls back to the Persian region');
});

let api;
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: seed places are managed (slug, active, order) with story counts', async () => {
  await as('lena');
  const list = await api.listPlaces();
  assert.deepEqual(list.map((p) => p.id), seedContent.places.map((p) => p.id));
  assert.ok(list.every((p) => p.slug === p.id && p.active && p.order && p.revision === 1));
  assert.ok(list.some((p) => p.counts.articles > 0));
});

test('mock: chief creates a location (audit, map position); editors and reporters cannot; duplicates refused', async () => {
  await as('lena');
  await assert.rejects(api.createPlace(SANANDAJ), (e) => e.status === 403);
  await as('maria');
  const p = await api.createPlace(SANANDAJ);
  assert.equal(p.id, 'sanandaj');
  assert.equal(p.order, 7);
  assert.ok(p.x != null);
  await assert.rejects(api.createPlace(SANANDAJ), (e) => e.problem.errors.slug === 'tax.val.slugTaken');
  await assert.rejects(api.createPlace({ ...SANANDAJ, slug: 'other', lat: 'north' }), (e) => e.problem.errors.lat === 'place.val.lat');
  assert.equal((await api.listAuditLog({ action: 'place.create' })).items[0].entityId, 'sanandaj');
  const story = await api.createArticle({ sectionIds: ['local'], place: { placeId: 'sanandaj' } });
  assert.equal(story.place.lat, SANANDAJ.lat);
  assert.deepEqual((await api.listArticles({ place: 'sanandaj' })).items.map((x) => x.id), [story.id]);
});

test('mock: edit keeps the id and updates the copy on every story; reorder; last active protected', async () => {
  await as('admin');
  const before = await api.listPlaces();
  const k = before.find((x) => x.id === 'kermanshah');
  const using = (await api.listArticles({ place: 'kermanshah', pageSize: 100 })).items;
  assert.ok(using.length > 0);
  const upd = await api.updatePlace('kermanshah', { name: { en: 'Kermanshah City' }, slug: 'kermanshah-city', lat: 34.32 }, { revision: k.revision });
  assert.equal(upd.id, 'kermanshah');
  assert.equal(upd.slug, 'kermanshah-city');
  assert.equal(upd.name.fa, k.name.fa, 'other languages kept');
  const story = await api.getArticle(using[0].id);
  assert.equal(story.place.lat, 34.32);
  assert.equal(story.place.name.en, 'Kermanshah City');
  await assert.rejects(api.updatePlace('kermanshah', { lat: 1 }, { revision: k.revision }), (e) => e.status === 412);
  const order = await api.reorderPlaces({ orderedIds: ['kermanshah', 'tehran', 'shiraz', 'berlin', 'cologne', 'munich'] });
  assert.equal(order[0].id, 'kermanshah');
  await assert.rejects(api.reorderPlaces({ orderedIds: ['kermanshah'] }), (e) => e.status === 400);
  for (const id of ['tehran', 'shiraz', 'berlin', 'cologne', 'munich']) await api.updatePlace(id, { active: false });
  await assert.rejects(api.updatePlace('kermanshah', { active: false }), (e) => e.status === 409 && e.problem.code === 'last_active');
});

test('mock: inactive location cannot be chosen, stories keep theirs; place change on a published story needs no correction', async () => {
  await as('maria');
  const s = await api.createArticle({ sectionIds: ['tech'], place: { placeId: 'berlin' } });
  await api.updatePlace('berlin', { active: false });
  await assert.rejects(api.createArticle({ sectionIds: ['tech'], place: { placeId: 'berlin' } }), (e) => Boolean(e.problem.errors.place));
  const kept = await api.updateArticle(s.id, { place: { placeId: 'berlin' }, sectionIds: ['tech', 'economy'] }, { revision: s.revision });
  assert.equal(kept.place.placeId, 'berlin', 'the location the story already has may stay');
  const other = await api.createArticle({ sectionIds: ['tech'], place: { placeId: 'munich' } });
  await assert.rejects(api.updateArticle(other.id, { place: { placeId: 'berlin' } }, { revision: other.revision }), (e) => e.status === 400);
  const published = (await api.listArticles({ status: 'published', pageSize: 1 })).items[0];
  const full = await api.getArticle(published.id);
  const target = full.placeId === 'tehran' ? 'shiraz' : 'tehran';
  const changed = await api.updateArticle(full.id, { place: { placeId: target } }, { revision: full.revision });
  assert.equal(changed.placeId, target);
  assert.equal(changed.corrections.length, full.corrections.length, 'no correction recorded');
});

test('seed migration 2 -> 3 keeps demo work and makes places managed', () => {
  const v4 = buildSeed(seedContent);
  assert.equal(v4.schemaVersion, 5);
  const v2 = structuredClone(v4);
  v2.schemaVersion = 2;
  v2.places = seedContent.places.map((p) => structuredClone(p));
  v2.articles[0].translations[0].headline = 'kept';
  const m = migrateDb(v2);
  assert.equal(m.schemaVersion, 5); // on through 4 (roles) and 5 (corrections)
  assert.equal(m.articles[0].translations[0].headline, 'kept');
  assert.ok(m.places.every((p) => p.slug === p.id && p.active === true && p.order >= 1 && p.revision === 1));
  // the mock loads old browser data through the same migration instead of reseeding
  const storage = new MemoryStorage();
  storage.setItem('pn.admin.db.v1', JSON.stringify(v2));
  createMockAdapter({ storage, sessionStorage: new MemoryStorage(), seedContent });
  const saved = JSON.parse(storage.getItem('pn.admin.db.v1'));
  assert.equal(saved.schemaVersion, 5);
  assert.equal(saved.articles[0].translations[0].headline, 'kept');
});
