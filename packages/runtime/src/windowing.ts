/**
 * Index windowing (DESIGN 5.2). Computes the set of slide indices that must be
 * mounted/ready around the current index. The floor is current ±1; a larger
 * `viewDistance` widens it but never drops below ±1.
 */
export function windowIndices(
  current: number,
  total: number,
  viewDistance: number,
  loop: boolean,
): Set<number> {
  const distance = Math.max(1, viewDistance);
  const indices = new Set<number>();
  for (let d = -distance; d <= distance; d++) {
    let i = current + d;
    if (loop) {
      i = ((i % total) + total) % total;
      indices.add(i);
    } else if (i >= 0 && i < total) {
      indices.add(i);
    }
  }
  return indices;
}

/** Clamp or wrap an index depending on `loop`. */
export function normalizeIndex(
  index: number,
  total: number,
  loop: boolean,
): number {
  if (total === 0) return 0;
  if (loop) return ((index % total) + total) % total;
  return Math.max(0, Math.min(total - 1, index));
}
