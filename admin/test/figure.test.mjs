// Image resize rules (pure): width steps, presets, drag maths, and the shared sanitiser/CSS agreement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normWidth, stepWidth, dragWidth, FIGURE_PRESETS } from '../src/js/domain/figure.js';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('normWidth: 5 % steps, clamped to 20-100, junk -> full width', () => {
  assert.equal(normWidth(50), 50);
  assert.equal(normWidth(52), 50);
  assert.equal(normWidth(53), 55);
  assert.equal(normWidth(3), 20);
  assert.equal(normWidth(140), 100);
  for (const bad of [undefined, null, 'x', 0, -10, NaN]) assert.equal(normWidth(bad), 100, String(bad));
  assert.equal(normWidth('75'), 75);
});

test('stepWidth: toolbar buttons move along the presets 25 / 50 / 75 / 100', () => {
  assert.deepEqual(FIGURE_PRESETS, [25, 50, 75, 100]);
  assert.equal(stepWidth(100, -1), 75);
  assert.equal(stepWidth(75, -1), 50);
  assert.equal(stepWidth(25, -1), 25, 'never below the smallest preset');
  assert.equal(stepWidth(60, -1), 50, 'a dragged width goes to the next preset down');
  assert.equal(stepWidth(60, 1), 75);
  assert.equal(stepWidth(100, 1), 100);
  assert.equal(stepWidth(20, 1), 25);
});

test('dragWidth: figure is centred, so width = 2 x distance from the centre (both directions)', () => {
  assert.equal(dragWidth(600, 400, 800), 50);
  assert.equal(dragWidth(200, 400, 800), 50, 'dragging the other way (RTL) gives the same width');
  assert.equal(dragWidth(400, 400, 800), 20, 'minimum');
  assert.equal(dragWidth(2000, 400, 800), 100, 'maximum');
  assert.equal(dragWidth(500, 400, 0), 100, 'no column width -> full');
});

test('sanitiser policy and both style sheets cover exactly data-width 20..95', () => {
  const policy = JSON.parse(read('shared/sanitize-policy.json'));
  assert.ok(policy.allowedAttributes.figure.includes('data-width'));
  const want = []; for (let w = 20; w <= 95; w += 5) want.push(w);
  const admin = read('admin/src/css/05-editor.css');
  const pub = read('parawnews/src/assets/css/06-pages.css');
  for (const w of want) {
    assert.ok(admin.includes(`.ed-figure[data-width="${w}"] { width: ${w}%; }`), `admin ${w}`);
    assert.ok(pub.includes(`.figure[data-width="${w}"] { width: ${w}%; }`), `public ${w}`);
  }
  assert.ok(!pub.includes('data-width="100"') && !pub.includes('data-width="15"'));
  const san = read('admin/src/js/editor/sanitize.js');
  assert.match(san, /n >= 20 && n <= 95 && n % 5 === 0/);
});
