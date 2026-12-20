// Phase 5: media library rules + mock (edit text, archive, upload checks that stop at "Not connected yet").
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { sniffImageType, validateMediaFile, validateMediaMeta } from '../src/js/domain/media-rules.js';
import { createMockAdapter } from '../src/js/api/mock-adapter.js';
import { MemoryStorage, seedContent } from './helpers.mjs';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG = [0xff, 0xd8, 0xff, 0xe0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const file = (o = {}) => ({ name: 'photo.png', type: 'image/png', size: 200_000, head: PNG, width: 1600, ...o });
const meta = { alt: { fa: 'حیاط کاروانسرا پس از مرمت' }, caption: { fa: 'حیاط داخلی' }, credit: 'ParawNews' };

test('file type is checked by content, not only by name or MIME type', () => {
  assert.equal(sniffImageType(PNG), 'image/png'); assert.equal(sniffImageType(JPG), 'image/jpeg'); assert.equal(sniffImageType(WEBP), 'image/webp');
  assert.equal(sniffImageType([0x3c, 0x73, 0x76, 0x67]), null, 'SVG (XML) is not accepted for upload');
  assert.equal(validateMediaFile(file()), null);
  assert.equal(validateMediaFile(file({ name: 'a.jpg', type: 'image/jpeg', head: JPG })), null);
  assert.equal(validateMediaFile(file({ name: 'x.svg', type: 'image/svg+xml' })).file, 'val.media.type');
  assert.equal(validateMediaFile(file({ name: 'x.png', head: JPG })).file, 'val.media.content', 'renamed JPEG');
  assert.equal(validateMediaFile(file({ name: 'x.exe', type: 'image/png' })).file, 'val.media.type', 'extension must match');
  assert.equal(validateMediaFile(file({ size: 11 * 1024 * 1024 })).file, 'val.media.size');
  assert.equal(validateMediaFile(file({ size: 0 })).file, 'val.media.empty');
  assert.equal(validateMediaFile(file({ width: 640 })).file, 'val.media.small');
  assert.equal(validateMediaFile(null).file, 'val.media.fileMissing');
});

test('alt text (>= 5), caption and credit are required in Persian', () => {
  assert.equal(validateMediaMeta(meta), null);
  assert.deepEqual(Object.keys(validateMediaMeta({ alt: { fa: 'کم' }, caption: {}, credit: ' ' })).sort(), ['alt.fa', 'caption.fa', 'credit']);
  assert.equal(validateMediaMeta({ ...meta, alt: { ...meta.alt, en: 'x'.repeat(251) } })['alt.en'], 'val.tooLong');
});

let api;
beforeEach(() => { api = createMockAdapter({ storage: new MemoryStorage(), sessionStorage: new MemoryStorage(), seedContent }); });
const as = (who) => api.login({ username: `${who}@paranews.example`, password: 'x' });

test('mock: edit text per language, keep required fields, never delete', async () => {
  await as('neda');
  const m = (await api.listMedia({})).items[0];
  const u = await api.updateMedia(m.id, { alt: { en: 'New English alt text' } }, { revision: m.revision });
  assert.equal(u.alt.en, 'New English alt text'); assert.equal(u.alt.fa, m.alt.fa, 'other languages kept');
  await assert.rejects(api.updateMedia(m.id, { alt: { fa: '' } }), (e) => e.status === 400 && Boolean(e.problem.errors['alt.fa']));
  await assert.rejects(api.updateMedia(m.id, { status: 'archived' }), (e) => e.status === 403, 'reporters cannot archive');
  await assert.rejects(api.updateMedia(m.id, { credit: 'x' }, { revision: 1 }), (e) => e.status === 412);
});

test('mock: archive hides the image from the library list (not deleted); admin (media.manage) archives and may edit text; a reporter may not archive', async () => {
  await as('neda');
  const m0 = (await api.listMedia({})).items[0];
  await assert.rejects(api.updateMedia(m0.id, { status: 'archived' }), (e) => e.status === 403);
  await as('admin');
  const m = (await api.listMedia({})).items[0];
  await api.updateMedia(m.id, { credit: 'Other' });
  await api.updateMedia(m.id, { status: 'archived' });
  assert.ok(!(await api.listMedia({ pageSize: 100 })).items.some((x) => x.id === m.id));
  assert.ok((await api.listMedia({ status: 'archived' })).items.some((x) => x.id === m.id));
  assert.equal((await api.getMedia(m.id)).status, 'archived');
  assert.equal((await api.listAuditLog({ action: 'media.archive' })).items[0].entityId, m.id);
});

test('mock: upload runs every check, then stops at Not connected yet (nothing is saved)', async () => {
  await as('neda');
  const before = (await api.listMedia({ pageSize: 100 })).total;
  await assert.rejects(api.uploadMedia({ file: file({ size: 0 }), ...meta }), (e) => e.status === 400 && Boolean(e.problem.errors.file));
  await assert.rejects(api.uploadMedia({ file: file(), alt: {}, caption: {}, credit: '' }), (e) => e.status === 400 && Boolean(e.problem.errors['alt.fa']));
  await assert.rejects(api.uploadMedia({ file: file(), ...meta }), (e) => e.status === 501 && e.problem.code === 'not_connected' && e.problem.flag === 'fileStorage');
  assert.equal((await api.listMedia({ pageSize: 100 })).total, before);
  await as('admin');
  await assert.rejects(api.uploadMedia({ file: file(), ...meta }), (e) => e.status === 403, 'administrators do not upload');
});
