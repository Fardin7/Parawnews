// Image width rules (pure, no editor import): shared by the editor node, the toolbar and the tests.
// Width = percent of the text column, 20–100 in steps of 5. 100 = full width and is stored as NO attribute;
// other values are stored as data-width="N" on <figure> (shared/sanitize-policy.json allows exactly 20–95).
export const FIGURE_MIN = 20;
export const FIGURE_PRESETS = [25, 50, 75, 100];

export function normWidth(v) {
  const n = Math.round(Number(v) / 5) * 5;
  return Number.isFinite(n) && n > 0 ? Math.min(100, Math.max(FIGURE_MIN, n)) : 100;
}

/** Next preset up (dir > 0) or down from the current width (toolbar buttons; dragging gives 5 % steps). */
export function stepWidth(w, dir) {
  const cur = normWidth(w);
  return dir > 0
    ? (FIGURE_PRESETS.find((p) => p > cur) ?? 100)
    : ([...FIGURE_PRESETS].reverse().find((p) => p < cur) ?? FIGURE_PRESETS[0]);
}

/** Width from a pointer drag: the figure is centred, so width = 2 x distance from its centre (same in RTL and LTR). */
export function dragWidth(clientX, center, avail) {
  if (!(avail > 0)) return 100;
  return normWidth(Math.max(FIGURE_MIN, (2 * Math.abs(clientX - center) / avail) * 100));
}
