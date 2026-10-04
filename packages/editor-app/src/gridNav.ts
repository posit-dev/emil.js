/**
 * 2D arrow-key math for a fixed-column roving-tabindex grid (issue #278):
 * `LayoutPicker`'s popover can list 20+ layout-skeleton tiles (PowerPoint's
 * "Bjorn" theme has 23), too many for a flat tab-through-everything list or
 * `AddElementMenu`'s small icon-grid (which has no arrow-key handling at
 * all -- audited and found insufficient to extend, since it assumes a
 * handful of items reachable by Tab alone) to navigate comfortably.
 *
 * Left/Right wrap across the whole grid in reading order (common for
 * flat/wrapping grids -- e.g. GitHub's emoji picker); Up/Down move by a
 * full row and clamp at the first/last item rather than wrapping
 * vertically, since wrapping top-to-bottom reads as a bug for a grid (unlike
 * a single-axis list).
 */

export type GridKey =
  'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

/**
 * The next roving-tabindex index for `key` pressed while `current` is
 * active, within a `total`-item grid laid out at `columns` per row. Returns
 * `current` unchanged for a key with no effect (e.g. `ArrowUp` from the top
 * row).
 */
export function nextGridIndex(
  current: number,
  key: GridKey,
  total: number,
  columns: number,
): number {
  if (total === 0) return current;
  switch (key) {
    case 'ArrowRight':
      return (current + 1) % total;
    case 'ArrowLeft':
      return (current - 1 + total) % total;
    case 'ArrowDown':
      return Math.min(current + columns, total - 1);
    case 'ArrowUp':
      return Math.max(current - columns, 0);
    case 'Home':
      return 0;
    case 'End':
      return total - 1;
  }
}
