/**
 * Which items of a bar section still fit, and which move into the "..." menu.
 * Pure (widths in, flags out) so it is tested with plain numbers;
 * `bar.tsx` does the measuring and the DOM moves.
 *
 * A section may wrap its items onto several rows (`rows`) before it resorts to
 * the menu. The wrapping is simulated here the way a flex container does it:
 * items in their on-screen order, each added to the current row while it fits
 * and starting a new row when it does not.
 */
export interface FitItem {
  /** The item's natural width in px. */
  width: number;
  /** Priority: a higher number stays in the row longer. Ties keep the earlier item. */
  keep: number;
}

/**
 * Whether `widths` (in on-screen order) fit in `rows` rows of `room` px, with
 * `gap` between neighbors. An item wider than a whole row never fits: it would
 * poke out of the section.
 */
function fits(
  widths: readonly number[],
  room: number,
  gap: number,
  rows: number,
): boolean {
  let row = 1;
  let used = 0;
  for (const width of widths) {
    if (width > room) return false;
    if (used === 0) {
      used = width;
    } else if (used + gap + width <= room) {
      used += gap + width;
    } else {
      row += 1;
      used = width;
    }
  }
  return row <= rows;
}

/**
 * `true` for each item (in the order given) that must overflow.
 *
 * Everything fits: nothing overflows and the "..." button is not needed.
 * Otherwise the button takes `moreWidth` (plus one `gap`) off the room, and
 * items are admitted in priority order until the next one would not fit. It
 * stops there rather than skipping ahead to a smaller item, so what stays in
 * the row is always the highest-priority prefix and the result never has an
 * unexplained hole (a wide control hiding while a narrow, less important one
 * stays).
 */
export function computeOverflow(
  items: readonly FitItem[],
  available: number,
  gap: number,
  moreWidth: number,
  rows = 1,
): boolean[] {
  const all = items.map((item) => item.width);
  if (fits(all, available, gap, rows)) return items.map(() => false);

  const budget = available - moreWidth - gap;
  const byPriority = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.keep - a.item.keep || a.index - b.index);

  const inline = new Set<number>();
  for (const { index } of byPriority) {
    const candidate = [...inline, index]
      .sort((a, b) => a - b)
      .map((i) => items[i]!.width);
    if (!fits(candidate, budget, gap, rows)) break;
    inline.add(index);
  }
  return items.map((_, index) => !inline.has(index));
}
