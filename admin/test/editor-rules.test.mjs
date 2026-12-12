// Phase 2: editor document mapping, review readiness rules, diff summaries (pure, no DOM).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEditorHtml, extractFromJSON, htmlTextLength, SAFE_URL } from '../src/js/editor/doc-model.js';
import { validateForReview, diffSummary, LIMITS } from '../src/js/domain/article-rules.js';

const ZWNJ = '‌';

test('buildEditorHtml: always 3 key point lines, escapes text, drops unsafe source URLs', () => {
  const h = buildEditorHtml({ keyPoints: ['<b>یک</b>'], bodyHtml: '<p>متن</p>', sources: [{ label: 'x', url: 'javascript:alert(1)' }, { label: 'y', url: 'https://ok.example/a?b=1&c="2"' }] });
  assert.equal((h.match(/<aside data-node="key-points">(.*?)<\/aside>/)[1].match(/<p>/g) || []).length, 3);
  assert.ok(h.includes('&lt;b&gt;یک&lt;/b&gt;'));
  assert.ok(!h.includes('javascript:'));
  assert.ok(h.includes('href="https://ok.example/a?b=1&amp;c=&quot;2&quot;"'));
  assert.ok(buildEditorHtml({}).includes('<p></p><section'), 'empty body still has a paragraph to type in');
});

test('extractFromJSON: structured key points + public sources, ZWNJ and Persian punctuation untouched', () => {
  const kp = (t) => ({ type: 'keyPoint', content: t ? [{ type: 'text', text: t }] : [] });
  const doc = { type: 'doc', content: [
    { type: 'keyPoints', content: [kp(` پیاده${ZWNJ}راه؛ «نمونه» `), kp('دو'), kp('')] },
    { type: 'paragraph', content: [{ type: 'text', text: 'متن، چرا؟' }] },
    { type: 'sources', content: [
      { type: 'sourceItem', content: [{ type: 'text', text: 'گزارش', marks: [{ type: 'link', attrs: { href: 'https://example.org' } }] }] },
      { type: 'sourceItem', content: [{ type: 'text', text: 'بد', marks: [{ type: 'link', attrs: { href: 'javascript:x' } }] }] },
      { type: 'sourceItem', content: [] },
    ] },
  ] };
  const r = extractFromJSON(doc);
  assert.deepEqual(r.keyPoints, [`پیاده${ZWNJ}راه؛ «نمونه»`, 'دو', '']);
  assert.deepEqual(r.sources, [{ label: 'گزارش', url: 'https://example.org' }, { label: 'بد' }]);
  assert.equal(r.body.length, 1);
  assert.equal(r.bodyText, 'متن، چرا؟');
});

test('SAFE_URL and htmlTextLength', () => {
  assert.ok(SAFE_URL.test('https://a') && SAFE_URL.test('mailto:x@y') && !SAFE_URL.test('data:text/html,1') && !SAFE_URL.test(' javascript:1'));
  assert.equal(htmlTextLength('<p>ab</p><p>&nbsp;</p>'), 2);
});

const ready = () => ({
  sectionIds: ['local'], place: { lat: 34.3, lon: 47.1 }, sources: [{ label: { fa: 'اطلاعیه' } }], images: [],
  translations: [{ language: 'fa', headline: 'تیتر', keyPoints: ['۱', '۲', '۳'], bodyHtml: '<p>متن</p>' }],
});

test('validateForReview: complete article passes; each missing piece maps to its field', () => {
  assert.deepEqual(validateForReview(ready()), {});
  const a = ready(); a.translations[0].headline = ' '; a.translations[0].keyPoints = ['۱', '', '۳']; a.translations[0].bodyHtml = '<p></p>';
  a.sectionIds = []; a.place = null; a.sources = [{ label: { fa: ' ' } }];
  assert.deepEqual(validateForReview(a), { headline: 'val.headline', keyPoints: 'val.keyPoints', body: 'val.body', sections: 'val.sections', place: 'val.place', sources: 'val.sources' });
});

test('validateForReview: limits, three sections, image without alt text', () => {
  const a = ready(); a.translations[0].headline = 'x'.repeat(LIMITS.headline + 1); a.sectionIds = ['a', 'b', 'c'];
  a.images = [{ mediaId: 'm1' }];
  const e = validateForReview(a, { mediaById: { m1: { alt: { fa: '', en: '' } } } });
  assert.equal(e.headline, 'val.headlineLong');
  assert.equal(e.sections, 'val.sections');
  assert.equal(e.images, 'val.imageAlt');
  const b = ready(); b.translations[0].keyPoints = ['۱', '۲', 'x'.repeat(LIMITS.keyPoint + 1)];
  assert.equal(validateForReview(b).keyPoints, 'val.keyPointLong');
});

test('diffSummary names changed fields and the size change', () => {
  assert.equal(diffSummary('fa', { headline: 'a' }, { headline: 'a' }), 'fa: no text changes');
  assert.equal(diffSummary('fa', { headline: 'a', bodyHtml: '<p>12</p>' }, { headline: 'ab', bodyHtml: '<p>1234</p>' }), 'fa: headline, body (+3 chars)');
});
