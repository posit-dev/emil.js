/**
 * Pure snapping arithmetic for drag/resize (issues #147, #170, #137), the same
 * discipline as `geometry.ts`: no React, no DOM, unit-testable with fabricated
 * numbers. Every source of snap lines (the grid, custom guides, the slide's
 * own edges and center, and sibling blocks' edges and centers) is just a list
 * of `SnapLine`s, so `DragResizeOverlay` builds them once per gesture and the
 * per-pointermove work is a nearest-line comparison. Equal spacing between
 * blocks (issue #137) is the one thing a line can't express, so a move also
 * checks it separately (`spacingSnap`).
 *
 * All positions are slide percentages (the `Box` unit). Thresholds are given
 * per axis in percent because the slide is not square: `snapThreshold`
 * converts a px tolerance using the gesture's cached slide rect.
 */
import {
  rotatedBounds,
  type Box,
  type Edges,
  type Rect,
  type ResizeHandle,
} from './geometry.js';

export type SnapSource = 'guide' | 'block' | 'slide' | 'grid';

export interface SnapLine {
  axis: 'x' | 'y';
  /** Slide percent, the same unit as `Box`. */
  at: number;
  source: SnapSource;
  /**
   * For a block's line: the range along the other axis that block covers, in
   * slide percent. A hit is drawn from there to the moving box rather than
   * across the whole slide. Omitted for lines that run the full slide.
   */
  span?: { from: number; to: number };
}

/**
 * An equal-spacing indicator (issue #137): a gap between two blocks that is the
 * same size as another gap the moving block now makes, drawn with its size.
 */
export interface SnapGap {
  /** The axis the gap is measured along. */
  axis: 'x' | 'y';
  /** The gap's two ends along `axis`, in slide percent. */
  from: number;
  to: number;
  /** Where to draw it on the other axis, in slide percent. */
  at: number;
}

export interface SnapResult {
  /** Percent to add to the raw x / y; 0 when nothing snapped on that axis. */
  dx: number;
  dy: number;
  /** Every line the snapped bounds now sit on, for drawing. */
  hits: SnapLine[];
  /** Equal-spacing gaps the snapped bounds now make, for drawing. */
  gaps: SnapGap[];
}

/** The slide's size in canvas units (`--emiljs-basis` wide, `basis / aspect` tall). */
export interface CanvasUnits {
  w: number;
  h: number;
}

/** How far a drag may be from a line and still snap to it, in screen px. */
export const DEFAULT_SNAP_THRESHOLD_PX = 6;

/** A custom guide beats a block, which beats the slide, which beats the grid. */
const PRIORITY: Record<SnapSource, number> = {
  guide: 0,
  block: 1,
  slide: 2,
  grid: 3,
};

/** Two positions closer than this (percent) count as the same line. */
const EPSILON = 1e-6;

/** The grid is generated over this span of the slide so blocks bleeding off an edge still snap. */
const GRID_SPAN: [number, number] = [-50, 150];

/** Per-axis percent equivalent of a px tolerance, against the gesture's cached slide rect. */
export function snapThreshold(
  rect: Rect,
  px: number = DEFAULT_SNAP_THRESHOLD_PX,
): { x: number; y: number } {
  return {
    x: rect.width > 0 ? (px / rect.width) * 100 : 0,
    y: rect.height > 0 ? (px / rect.height) * 100 : 0,
  };
}

/**
 * Grid lines every `step` canvas units on both axes, starting at the slide's
 * top-left corner. `canvas` is the slide's size in canvas units, so a step of
 * 20 is 20 units wide *and* tall even though the slide is not square.
 */
export function gridLines(step: number, canvas: CanvasUnits): SnapLine[] {
  if (!(step > 0) || !(canvas.w > 0) || !(canvas.h > 0)) return [];
  const lines: SnapLine[] = [];
  const axes: Array<['x' | 'y', number]> = [
    ['x', (step / canvas.w) * 100],
    ['y', (step / canvas.h) * 100],
  ];
  for (const [axis, stepPct] of axes) {
    const first = Math.ceil(GRID_SPAN[0] / stepPct);
    const last = Math.floor(GRID_SPAN[1] / stepPct);
    for (let i = first; i <= last; i++) {
      lines.push({ axis, at: i * stepPct, source: 'grid' });
    }
  }
  return lines;
}

/**
 * A custom guide line (issue #170): a user-placed snap line at an arbitrary
 * position. `at` is in canvas units, like the grid step, so a guide keeps its
 * place if the slide's basis changes; `axis` is the axis it fixes, so `'x'` is
 * a vertical line at that x.
 */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
}

/** Snap lines for custom `guides`, converting their canvas units to slide percent. */
export function guideLines(guides: Guide[], canvas: CanvasUnits): SnapLine[] {
  if (!(canvas.w > 0) || !(canvas.h > 0)) return [];
  return guides.map((g) => ({
    axis: g.axis,
    at: (g.at / (g.axis === 'x' ? canvas.w : canvas.h)) * 100,
    source: 'guide' as const,
  }));
}

/** The slide's own edges and center, on both axes (issue #137). */
export function slideLines(): SnapLine[] {
  return ([0, 50, 100] as const).flatMap((at) => [
    { axis: 'x' as const, at, source: 'slide' as const },
    { axis: 'y' as const, at, source: 'slide' as const },
  ]);
}

/**
 * Snap lines for the edges and centers of other blocks (issue #137). `siblings`
 * are their rotated bounds, so a rotated block offers the edges you see; each
 * line remembers the range its block covers so a hit can be drawn from there.
 */
export function blockLines(siblings: Edges[]): SnapLine[] {
  return siblings.flatMap((e) => [
    ...[e.left, (e.left + e.right) / 2, e.right].map((at) => ({
      axis: 'x' as const,
      at,
      source: 'block' as const,
      span: { from: e.top, to: e.bottom },
    })),
    ...[e.top, (e.top + e.bottom) / 2, e.bottom].map((at) => ({
      axis: 'y' as const,
      at,
      source: 'block' as const,
      span: { from: e.left, to: e.right },
    })),
  ]);
}

/** What `DragResizeOverlay` snaps to; omitted (or empty) means no snapping at all. */
export interface SnapOptions {
  /** Snap to a grid every `step` canvas units. */
  grid?: { step: number; canvas: CanvasUnits };
  /** Snap to the user's custom guides (issue #170). */
  guides?: { items: Guide[]; canvas: CanvasUnits };
  /**
   * Smart guides (issue #137): snap to the slide's edges and center and to
   * other blocks' edges and centers, and to equal spacing between blocks.
   * `canvas` labels the spacing indicators in canvas units.
   */
  smart?: { canvas: CanvasUnits };
  /** Tolerance in screen px; defaults to `DEFAULT_SNAP_THRESHOLD_PX`. */
  thresholdPx?: number;
}

/**
 * Every line `options` asks for, built once per gesture (they don't move
 * mid-drag). `siblings` are the other blocks' rotated bounds, used only by
 * smart guides.
 */
export function buildSnapLines(
  options: SnapOptions | undefined,
  siblings: Edges[] = [],
): SnapLine[] {
  if (!options) return [];
  return [
    ...(options.smart ? [...slideLines(), ...blockLines(siblings)] : []),
    ...(options.grid ? gridLines(options.grid.step, options.grid.canvas) : []),
    ...(options.guides
      ? guideLines(options.guides.items, options.guides.canvas)
      : []),
  ];
}

/**
 * The adjustment that pulls the nearest of `points` onto the nearest of
 * `lines` within `threshold`, or `null` when nothing is close enough. The
 * smallest distance wins; equal distances go to the higher-priority source.
 */
function bestDelta(
  points: number[],
  lines: SnapLine[],
  threshold: number,
): number | null {
  let best: { delta: number; dist: number; priority: number } | null = null;
  for (const p of points) {
    for (const line of lines) {
      const delta = line.at - p;
      const dist = Math.abs(delta);
      if (dist > threshold) continue;
      const priority = PRIORITY[line.source];
      if (
        !best ||
        dist < best.dist - EPSILON ||
        (Math.abs(dist - best.dist) <= EPSILON && priority < best.priority)
      ) {
        best = { delta, dist, priority };
      }
    }
  }
  return best ? best.delta : null;
}

function hitsFor(
  points: number[],
  lines: SnapLine[],
  delta: number,
): SnapLine[] {
  return lines.filter((line) =>
    points.some((p) => Math.abs(p + delta - line.at) <= EPSILON),
  );
}

/**
 * Stretch each hit's span to also cover the snapped box, so a block's guide is
 * drawn from that block to the one being moved. Lines without a span run the
 * full slide and are returned as they are.
 */
function extendHits(hits: SnapLine[], bounds: Edges): SnapLine[] {
  return hits.map((line) => {
    if (!line.span) return line;
    const [lo, hi] =
      line.axis === 'x'
        ? [bounds.top, bounds.bottom]
        : [bounds.left, bounds.right];
    return {
      ...line,
      span: {
        from: Math.min(line.span.from, lo),
        to: Math.max(line.span.to, hi),
      },
    };
  });
}

/**
 * Equal spacing along `axis` (issue #137): the move that makes the moving
 * bounds' gaps match, using only the `siblings` in its row (those that overlap
 * it on the other axis). Two cases, the closest one winning:
 *
 * - between: with a sibling on each side, the two gaps become equal;
 * - rhythm: the gap to a sibling becomes the same as an existing gap between
 *   two siblings, on either end of that pair.
 *
 * Returns `null` when nothing is within `threshold`. `gaps` are what to draw: the
 * gaps that are now equal. Touching blocks (a zero gap) are an edge alignment,
 * not a spacing, so they are left to the lines.
 */
export function spacingSnap(
  moving: Edges,
  siblings: Edges[],
  axis: 'x' | 'y',
  threshold: number,
): { delta: number; gaps: SnapGap[] } | null {
  const [lo, hi, plo, phi] =
    axis === 'x'
      ? (['left', 'right', 'top', 'bottom'] as const)
      : (['top', 'bottom', 'left', 'right'] as const);
  const row = siblings
    .filter((s) => s[plo] < moving[phi] && s[phi] > moving[plo])
    .sort((a, b) => a[lo] - b[lo]);
  if (row.length === 0) return null;
  const at = (moving[plo] + moving[phi]) / 2;
  const gap = (from: number, to: number): SnapGap => ({ axis, from, to, at });

  let best: { delta: number; gaps: SnapGap[] } | null = null;
  const consider = (delta: number, gaps: SnapGap[]): void => {
    if (Math.abs(delta) > threshold) return;
    if (!best || Math.abs(delta) < Math.abs(best.delta) - EPSILON) {
      best = { delta, gaps };
    }
  };

  // Between the nearest sibling on each side: the one before that ends latest,
  // and the one after that starts earliest (sorting by start alone would pick a
  // block that starts later but ends sooner).
  let before: Edges | undefined;
  let after: Edges | undefined;
  for (const s of row) {
    if (s[hi] <= moving[lo] + EPSILON && (!before || s[hi] > before[hi])) {
      before = s;
    }
    if (s[lo] >= moving[hi] - EPSILON && (!after || s[lo] < after[lo])) {
      after = s;
    }
  }
  if (before && after) {
    const d = (after[lo] - moving[hi] - (moving[lo] - before[hi])) / 2;
    consider(d, [
      gap(before[hi], moving[lo] + d),
      gap(moving[hi] + d, after[lo]),
    ]);
  }

  // Keep an existing rhythm going past either end of a pair of siblings.
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i]!;
    const b = row[i + 1]!;
    const g = b[lo] - a[hi];
    if (!(g > EPSILON)) continue;
    const reference = gap(a[hi], b[lo]);
    consider(b[hi] + g - moving[lo], [gap(b[hi], b[hi] + g), reference]);
    consider(a[lo] - g - moving[hi], [gap(a[lo] - g, a[lo]), reference]);
  }
  return best;
}

function snapAxis(
  points: number[],
  lines: SnapLine[],
  threshold: number,
): { delta: number; hits: SnapLine[] } {
  const delta = bestDelta(points, lines, threshold);
  if (delta === null) return { delta: 0, hits: [] };
  return { delta, hits: hitsFor(points, lines, delta) };
}

/** The smallest axis-aligned region containing every region in `edges`. */
function unionEdges(edges: Edges[]): Edges {
  return {
    left: Math.min(...edges.map((e) => e.left)),
    top: Math.min(...edges.map((e) => e.top)),
    right: Math.max(...edges.map((e) => e.right)),
    bottom: Math.max(...edges.map((e) => e.bottom)),
  };
}

/**
 * Snap a move. `boxes` is everything moving together (one block, or a whole
 * group); their rotated bounds are combined, so a rotated block snaps by the
 * edges you actually see. The left/center/right and top/middle/bottom of those
 * bounds are each compared against the lines; the same `dx`/`dy` is then added
 * to every box.
 */
export function snapMove(
  boxes: Box[],
  slide: Rect,
  lines: SnapLine[],
  threshold: { x: number; y: number },
  siblings: Edges[] = [],
): SnapResult {
  if (boxes.length === 0 || (lines.length === 0 && siblings.length === 0)) {
    return { dx: 0, dy: 0, hits: [], gaps: [] };
  }
  const b = unionEdges(boxes.map((box) => rotatedBounds(box, slide)));
  const x = snapAxis(
    [b.left, (b.left + b.right) / 2, b.right],
    lines.filter((l) => l.axis === 'x'),
    threshold.x,
  );
  const y = snapAxis(
    [b.top, (b.top + b.bottom) / 2, b.bottom],
    lines.filter((l) => l.axis === 'y'),
    threshold.y,
  );
  // Equal spacing takes an axis when it is closer than the nearest line. When
  // it lands exactly where a line does, both are shown, like a block that is
  // aligned and evenly spaced at once.
  const gaps: SnapGap[] = [];
  let dx = x.delta;
  let dy = y.delta;
  let xHits = x.hits;
  let yHits = y.hits;
  const sx = spacingSnap(b, siblings, 'x', threshold.x);
  if (sx) {
    if (xHits.length === 0 || Math.abs(sx.delta) < Math.abs(dx) - EPSILON) {
      dx = sx.delta;
      xHits = [];
      gaps.push(...sx.gaps);
    } else if (Math.abs(sx.delta - dx) <= EPSILON) {
      gaps.push(...sx.gaps);
    }
  }
  const sy = spacingSnap(b, siblings, 'y', threshold.y);
  if (sy) {
    if (yHits.length === 0 || Math.abs(sy.delta) < Math.abs(dy) - EPSILON) {
      dy = sy.delta;
      yHits = [];
      gaps.push(...sy.gaps);
    } else if (Math.abs(sy.delta - dy) <= EPSILON) {
      gaps.push(...sy.gaps);
    }
  }
  const snapped: Edges = {
    left: b.left + dx,
    right: b.right + dx,
    top: b.top + dy,
    bottom: b.bottom + dy,
  };
  return {
    dx,
    dy,
    hits: extendHits([...xHits, ...yHits], snapped),
    gaps,
  };
}

/**
 * Snap a corner resize: only the edges `handle` is dragging are compared, never
 * the anchored corner or the center. `box` is the raw resized box.
 *
 * A rotated box is left alone (its resize works in its own un-rotated frame,
 * so its edges are not where the bounds are). With `lockAspectRatio` only the
 * driving x edge snaps and the height follows the box's ratio, so a y snap
 * can't fight the lock.
 */
export function snapResizeBox(
  box: Box,
  handle: ResizeHandle,
  lines: SnapLine[],
  threshold: { x: number; y: number },
  lockAspectRatio = false,
): { box: Box; hits: SnapLine[] } {
  if (box.r !== 0 || lines.length === 0 || box.w <= 0 || box.h <= 0) {
    return { box, hits: [] };
  }
  const west = handle === 'nw' || handle === 'sw';
  const north = handle === 'nw' || handle === 'ne';
  const x = snapAxis(
    [west ? box.x : box.x + box.w],
    lines.filter((l) => l.axis === 'x'),
    threshold.x,
  );
  const y = lockAspectRatio
    ? { delta: 0, hits: [] as SnapLine[] }
    : snapAxis(
        [north ? box.y : box.y + box.h],
        lines.filter((l) => l.axis === 'y'),
        threshold.y,
      );

  let { x: bx, y: by, w, h } = box;
  const nextW = west ? w - x.delta : w + x.delta;
  if (x.delta !== 0 && nextW > 0) {
    if (west) bx += x.delta;
    if (lockAspectRatio) {
      const nextH = h * (nextW / w);
      if (north) by += h - nextH;
      h = nextH;
    }
    w = nextW;
  } else {
    x.hits = [];
  }
  const nextH = north ? h - y.delta : h + y.delta;
  if (y.delta !== 0 && nextH > 0) {
    if (north) by += y.delta;
    h = nextH;
  } else {
    y.hits = [];
  }
  const next = { ...box, x: bx, y: by, w, h };
  return {
    box: next,
    hits: extendHits([...x.hits, ...y.hits], {
      left: next.x,
      top: next.y,
      right: next.x + next.w,
      bottom: next.y + next.h,
    }),
  };
}
