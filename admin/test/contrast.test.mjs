// WCAG 2.2 contrast for the colour pairs the admin panel adds on top of the shared tokens.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const hex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const L = (h) => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

const PAIRS = [
  ['info text #173F94 on info-bg #EEF3FD (badge, hint)', '#173F94', '#EEF3FD', 4.5],
  ['info text #173F94 on white', '#173F94', '#FFFFFF', 4.5],
  ['success #166534 on success-bg #EEFAF1 (approved badge)', '#166534', '#EEFAF1', 4.5],
  ['white on success #166534 (published badge)', '#FFFFFF', '#166534', 4.5],
  ['muted #4D4D4D on white (unpublished badge, nc badge)', '#4D4D4D', '#FFFFFF', 4.5],
  ['ink #111 on surface-sunk #EDEDEB (draft badge, count)', '#111111', '#EDEDEB', 4.5],
  ['not-connected text #6B6B6B on #EDEDEB', '#6B6B6B', '#EDEDEB', 4.5],
  ['not-connected note #555555 on proto bar #FFFBEA', '#555555', '#FFFBEA', 4.5],
  ['muted #4D4D4D on proto bar #FFFBEA', '#4D4D4D', '#FFFBEA', 4.5],
  ['tooltip white on #1A1A1A', '#FFFFFF', '#1A1A1A', 4.5],
  ['error #A53A08 on white (overdue)', '#A53A08', '#FFFFFF', 4.5],
  ['muted #4D4D4D on page bg #F4F4F2', '#4D4D4D', '#F4F4F2', 4.5],
  ['breaking icon #8A5A00 on white (non-text 3:1)', '#8A5A00', '#FFFFFF', 3],
  ['brand red #C8102E on white (links, active menu bar)', '#C8102E', '#FFFFFF', 4.5],
  ['amber #F2A900 column top vs white (decorative, paired with icon + title)', '#F2A900', '#FFFFFF', 1],
];

for (const [name, fg, bg, min] of PAIRS) {
  test(`${name} >= ${min}:1`, () => {
    const r = ratio(fg, bg);
    assert.ok(r >= min, `${r.toFixed(2)}:1`);
  });
}
export { PAIRS, ratio };
