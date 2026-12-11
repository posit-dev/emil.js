/**
 * Parse a `--range` spec (`"1-3,5"`) into an ordered, de-duplicated list of
 * 1-based slide numbers, clamped to `[1, total]`. An empty/undefined spec means
 * every slide. Shared by the PNG, PPTX, and social-card exporters.
 */
import { InvalidRangeError } from '../errors.js';

export function parseRange(
  rawSpec: string | number | undefined,
  total: number,
): number[] {
  // cac coerces a bare `--range 19` to the number 19.
  const spec = rawSpec == null ? undefined : String(rawSpec);
  if (spec == null || spec.trim() === '') {
    return Array.from({ length: total }, (_v, i) => i + 1);
  }
  const out = new Set<number>();
  for (const part of spec.split(',')) {
    const token = part.trim();
    if (token === '') continue;
    const dash = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (dash) {
      const start = Number(dash[1]);
      const end = Number(dash[2]);
      const [lo, hi] = start <= end ? [start, end] : [end, start];
      for (let n = lo; n <= hi; n++) if (n >= 1 && n <= total) out.add(n);
    } else if (/^\d+$/.test(token)) {
      const n = Number(token);
      if (n >= 1 && n <= total) out.add(n);
    } else {
      throw new InvalidRangeError(`Invalid --range token: "${token}"`);
    }
  }
  return [...out].sort((a, b) => a - b);
}
