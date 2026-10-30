/**
 * Which items of a bar section still fit in the row, and which move into the
 * "..." menu. Pure (widths in, flags out) so it is tested with plain numbers;
 * `bar.tsx` does the measuring and the DOM moves.
 */
export interface FitItem {
  /** The item's natural width in px. */
  width: number;
  /** Priority: a higher number stays in the row longer. Ties keep the earlier item. */
  keep: number;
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
): boolean[] {
  const total =
    items.reduce((sum, item) => sum + item.width, 0) +
    gap * Math.max(0, items.length - 1);
  if (total <= available) return items.map(() => false);

  const budget = available - moreWidth - gap;
  const byPriority = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.keep - a.item.keep || a.index - b.index);

  const inline = new Set<number>();
  let used = 0;
  for (const { item, index } of byPriority) {
    const next = used + item.width + (inline.size > 0 ? gap : 0);
    if (next > budget) break;
    used = next;
    inline.add(index);
  }
  return items.map((_, index) => !inline.has(index));
}
