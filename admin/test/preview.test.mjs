// Phase 5: preview = the public site's own templates. Mapping is pure; the template refactor must not change
// a single byte of the public pages; the browser copy of the templates must not need Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { toPreview, readMinutes } from '../src/js/preview/preview-model.js';
import { makeCtx, STORIES } from '../../parawnews/src/templates/helpers.mjs';
import { article, articleView } from '../../parawnews/src/templates/pages.mjs';

const tr = (language, o = {}) => ({ language, status: 'draft', headline: '', standfirst: '', keyPoints: ['', '', ''], bodyHtml: '', ...o });
const A = {
  id: 'n1', slug: 'article-n1', status: 'in_review', sectionIds: ['local'], place: { placeId: 'kermanshah' }, authorId: 'a1', bylineHidden: false,
  translations: [tr('fa', { headline: 'تیتر', keyPoints: ['یک', 'دو', ''], bodyHtml: '<p>متن</p>' }), tr('en', { status: 'not_started' }), tr('de')],
  sources: [{ id: 's1', label: { fa: 'منبع عمومی', en: 'Public source' } }, { id: 's2', label: { fa: 'محرمانه' }, confidential: true }],
  images: [{ mediaId: 'm1', role: 'lead' }], corrections: [],
};
const opts = { people: [{ id: 'a1', displayName: { fa: 'نویسندهٔ‌آزمون', en: 'Test Writer' } }], mediaById: { m1: { id: 'm1', url: 'assets/samples/c1.svg', alt: { fa: 'جایگزین' }, caption: { fa: 'زیرنویس' }, credit: 'ParawNews' } }, now: '2026-12-12T12:00:00Z', resolveUrl: (u) => `/x/${u}` };

test('mapping: readers-only content (no confidential source, hidden byline stays hidden)', () => {
  const p = toPreview(A, 'fa', opts);
  assert.equal(p.ok, true);
  assert.deepEqual(p.view.sources, ['منبع عمومی']);
  assert.equal(p.view.author, 'نویسندهٔ‌آزمون');
  assert.equal(p.view.image.url, '/x/assets/samples/c1.svg');
  assert.deepEqual(p.story.fa.keyPoints, ['یک', 'دو']);
  assert.equal(p.story.published, opts.now, 'unpublished story shows the preview time');
  assert.equal(toPreview({ ...A, bylineHidden: true }, 'fa', opts).view.author, null);
  assert.equal(toPreview(A, 'en', opts).ok, false, 'not started');
  assert.equal(toPreview(A, 'de', opts).ok, false, 'no headline');
  assert.equal(readMinutes('word '.repeat(450)), 2);
});

test('public article pages are unchanged by the refactor (articleView without options = article)', () => {
  for (const lang of ['en', 'de', 'fa']) for (const s of STORIES) assert.equal(articleView(makeCtx(lang, `article-${s.id}.html`), s), article(makeCtx(lang, `article-${s.id}.html`), s));
  const built = readFileSync(new URL('../../parawnews/dist/fa/article-c1.html', import.meta.url), 'utf8');
  assert.equal(article(makeCtx('fa', 'article-c1.html'), STORIES.find((s) => s.id === 'c1')), built, 'same bytes as the committed public page');
});

test('preview rendering: real body, public sources only, byline hidden, no figure without a lead image', () => {
  const p = toPreview({ ...A, bylineHidden: true, images: [] }, 'fa', opts);
  const out = articleView(makeCtx('fa', 'article-n1.html'), p.story, p.view);
  assert.match(out, /<p>متن<\/p>/);
  assert.match(out, /منبع عمومی/);
  assert.doesNotMatch(out, /محرمانه/);
  assert.doesNotMatch(out, /نویسندهٔ‌آزمون/);
  assert.doesNotMatch(out, /figure--wide/);
  assert.match(out, /<html lang="fa" dir="rtl">/);
});

test('browser copy of the templates has no Node APIs (built by admin/build.mjs)', { skip: !existsSync(new URL('../dist/js/preview/tpl/helpers.js', import.meta.url)) }, () => {
  for (const f of ['helpers', 'layout', 'components', 'pages']) {
    const code = readFileSync(new URL(`../dist/js/preview/tpl/${f}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(code, /node:|readFileSync|\.mjs'/, f);
  }
});
