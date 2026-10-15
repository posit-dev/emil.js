/**
 * Fitting content to a slide by arithmetic. Given one measurement of a slide
 * (see `measure.ts`), these functions answer "how tall would this be at a
 * smaller font size?" and "where could it be cut?" without touching a browser.
 *
 * Why the first can be answered from widths alone: every size on a slide is in
 * `em` of its font size, and the padding and the canvas are not. Shrinking the
 * font by `k` is the same as laying the content out at the original size in a
 * box `1/k` as wide and then scaling it by `k`, so the only thing that changes
 * besides the scale is where lines wrap, and wrapping is a loop over the
 * measured word widths.
 */
import type { SlideMetrics, UnitMetrics } from './measure.js';

/** Content may overhang by this many px before a slide counts as overflowing (sub-pixel layout noise). */
export const OVERFLOW_TOLERANCE = 1;

/** The fraction of the content height kept free when planning, since the model is not the browser. */
export const SAFETY_MARGIN = 0.015;

/** How far a slide's content runs past its content box, in px (0 or less if it fits). */
export function overflowOf(m: SlideMetrics): number {
  return m.measured ? m.used - m.available : 0;
}

export const isOverflowing = (m: SlideMetrics): boolean =>
  overflowOf(m) > OVERFLOW_TOLERANCE;

/** Lines a run of words wraps to in `width` px with every size scaled by `k`. */
export function wrapLines(
  words: readonly number[],
  space: number,
  width: number,
  k: number,
): number {
  if (words.length === 0) return 0;
  let lines = 1;
  let line = words[0]! * k;
  for (let i = 1; i < words.length; i++) {
    const next = line + (space + words[i]!) * k;
    if (next <= width) {
      line = next;
    } else {
      lines++;
      line = words[i]! * k;
    }
  }
  return lines;
}

function unitHeightAt(unit: UnitMetrics, k: number): number {
  if (unit.kind === 'fixed') return unit.height;
  if (unit.kind === 'scaled') return unit.height * k;
  const words = unit.words ?? [];
  const before = wrapLines(words, unit.space ?? 0, unit.width ?? Infinity, 1);
  const after = wrapLines(words, unit.space ?? 0, unit.width ?? Infinity, k);
  // Relative to the measured height, so the prediction is exact at k = 1.
  return before === 0 ? unit.height * k : (unit.height * k * after) / before;
}

/** The height the in-flow content needs with the font size scaled by `k`. */
export function usedAt(m: SlideMetrics, k: number): number {
  const measured = m.units.reduce((sum, u) => sum + u.height, 0);
  // Margins, gaps and padding between the units: all in em, so they scale.
  const rest = Math.max(0, m.used - measured);
  return rest * k + m.units.reduce((sum, u) => sum + unitHeightAt(u, k), 0);
}

export interface ScaleOptions {
  /** The smallest scale to consider (0 to 1). */
  min: number;
  step?: number;
}

/**
 * The largest font scale in `[min, 1)` at which the content is predicted to
 * fit, in hundredths, or `null` if even `min` does not fit.
 */
export function largestScale(
  m: SlideMetrics,
  { min, step = 0.01 }: ScaleOptions,
): number | null {
  const limit = m.available * (1 - SAFETY_MARGIN);
  const steps = Math.round((1 - min) / step);
  for (let i = 1; i <= steps; i++) {
    const k = Math.round((1 - i * step) * 100) / 100;
    if (usedAt(m, k) <= limit) return k;
  }
  return null;
}

/** A font-size token value (a share of the canvas width) for `k` times the slide's current size, rounded down. */
export function fontSizeToken(m: SlideMetrics, k: number): string {
  const share = ((m.fontSize * k) / m.canvas.width) * 100;
  return `${Math.floor(share * 100) / 100}%`;
}

// -- Splitting ---------------------------------------------------------------

/** A place a slide can be cut: at a source line, with where the content before and after it sits. */
export interface Cut {
  /** 0-based source line the second piece starts at. */
  line: number;
  /** Top of the content that follows the cut. */
  top: number;
  /** Bottom of the content that precedes it. */
  prevBottom: number;
}

export interface Heading {
  height: number;
  /** The gap between the heading and the block under it. */
  gap: number;
}

/**
 * Where to cut a slide so every piece fits at its current size, choosing the
 * last cut that fits each time so there are as few pieces as possible. A
 * heading at the top is repeated on every piece. Returns the indexes of the
 * chosen `cuts`, or `null` if some single unit is taller than a slide.
 */
export function planCuts(
  m: SlideMetrics,
  cuts: readonly Cut[],
  heading: Heading | null,
): number[] | null {
  const limit = m.available * (1 - SAFETY_MARGIN);
  const first = m.blocks[0];
  if (!first) return null;
  const lastBottom = m.blocks.reduce((max, b) => Math.max(max, b.bottom), 0);
  const repeated = heading ? heading.height + heading.gap : 0;

  const chosen: number[] = [];
  let startIndex = -1;
  let startTop = first.top;
  for (;;) {
    const prefix = startIndex === -1 ? 0 : repeated;
    if (prefix + lastBottom - startTop <= limit) return chosen;

    let pick = -1;
    for (let c = cuts.length - 1; c > startIndex; c--) {
      if (prefix + cuts[c]!.prevBottom - startTop <= limit) {
        pick = c;
        break;
      }
    }
    if (pick === -1) return null;
    chosen.push(pick);
    startIndex = pick;
    startTop = cuts[pick]!.top;
  }
}
