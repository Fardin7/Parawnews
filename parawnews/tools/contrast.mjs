// Prints WCAG 2.x contrast ratios for the token pairs used in the UI.
// Run: node tools/contrast.mjs   (no dependencies)
const hex = h => h.replace('#', '').match(/../g).map(x => parseInt(x, 16) / 255);
const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const L = h => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const pairs = [
  ['ink #111111 on white', '#111111', '#FFFFFF', 4.5],
  ['ink #111111 on surface-alt #F4F4F2', '#111111', '#F4F4F2', 4.5],
  ['text-muted #4D4D4D on white', '#4D4D4D', '#FFFFFF', 4.5],
  ['text-muted #4D4D4D on #F4F4F2', '#4D4D4D', '#F4F4F2', 4.5],
  ['brand red #C8102E on white (links)', '#C8102E', '#FFFFFF', 4.5],
  ['brand red #C8102E on #F4F4F2', '#C8102E', '#F4F4F2', 4.5],
  ['white on brand red #C8102E (button)', '#FFFFFF', '#C8102E', 4.5],
  ['white on red-hover #A50D26', '#FFFFFF', '#A50D26', 4.5],
  ['error #A53A08 text on white', '#A53A08', '#FFFFFF', 4.5],
  ['error text on error-bg #FFF4ED', '#A53A08', '#FFF4ED', 4.5],
  ['success #166534 on white', '#166534', '#FFFFFF', 4.5],
  ['breaking label #111 on amber #F2A900', '#111111', '#F2A900', 4.5],
  ['ticker text white on #1A1A1A', '#FFFFFF', '#1A1A1A', 4.5],
  ['ticker meta #D0D0D0 on #1A1A1A', '#D0D0D0', '#1A1A1A', 4.5],
  ['amber #F2A900 on #1A1A1A', '#F2A900', '#1A1A1A', 4.5],
  ['focus ring #1F5BD8 vs white (non-text 3:1)', '#1F5BD8', '#FFFFFF', 3],
  ['focus ring on dark #8DB4FF vs #111111', '#8DB4FF', '#111111', 3],
  ['border-strong #767676 vs white (UI 3:1)', '#767676', '#FFFFFF', 3],
  ['disabled text #6B6B6B on #EDEDEB (exempt, still AA)', '#6B6B6B', '#EDEDEB', 4.5],
  ['footer meta #BDBDBD on #111111', '#BDBDBD', '#111111', 4.5],
  ['map marker red #C8102E vs land #FBFBFA (3:1)', '#C8102E', '#FBFBFA', 3],
  ['footer text #E6E6E6 on #111111', '#E6E6E6', '#111111', 4.5],
  ['footer link hover #FF8A9A on #111111', '#FF8A9A', '#111111', 4.5],
];
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [n, a, b, min] of pairs) { const r = ratio(a, b); console.log(`${r.toFixed(2).padStart(6)}:1  ${r >= min ? 'PASS' : 'FAIL'}  ${n}`); }
}
