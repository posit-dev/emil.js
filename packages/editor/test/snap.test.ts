/**
 * Pure snapping arithmetic (issue #147): fabricated rects and lines, no DOM.
 */
import { describe, expect, test } from 'vitest';
import { rotatedBounds, type Box } from '../src/geometry.js';
import {
  buildSnapLines,
  gridLines,
  guideLines,
  snapMove,
  snapResizeBox,
  snapThreshold,
  type SnapLine,
} from '../src/snap.js';

const SLIDE = { left: 0, top: 0, width: 1280, height: 720 };
const CANVAS = { w: 1280, h: 720 };
const THRESHOLD = { x: 0.5, y: 0.5 };

const box = (b: Partial<Box>): Box => ({
  x: 0,
  y: 0,
  w: 20,
  h: 10,
  r: 0,
  ...b,
});
const xLine = (at: number, source: SnapLine['source'] = 'grid'): SnapLine => ({
  axis: 'x',
  at,
  source,
});
const yLine = (at: number, source: SnapLine['source'] = 'grid'): SnapLine => ({
  axis: 'y',
  at,
  source,
});

describe('snapThreshold', () => {
  test('converts px to percent per axis, since the slide is not square', () => {
    const t = snapThreshold(SLIDE, 6);
    expect(t.x).toBeCloseTo(0.46875);
    expect(t.y).toBeCloseTo(0.83333);
  });

  test('an unmeasured slide never snaps', () => {
    expect(snapThreshold({ left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
    });
  });
});

describe('gridLines', () => {
  test('a step is the same number of canvas units wide and tall', () => {
    const lines = gridLines(128, CANVAS);
    const xs = lines.filter((l) => l.axis === 'x').map((l) => l.at);
    const ys = lines.filter((l) => l.axis === 'y').map((l) => l.at);
    expect(xs).toContainEqual(0);
    expect(xs.some((x) => Math.abs(x - 10) < 1e-9)).toBe(true);
    expect(xs.some((x) => Math.abs(x - 100) < 1e-9)).toBe(true);
    // 128 / 720 of the height, not 10%.
    expect(ys.some((y) => Math.abs(y - (128 / 720) * 100) < 1e-9)).toBe(true);
    expect(ys.some((y) => Math.abs(y - 10) < 1e-9)).toBe(false);
    expect(lines.every((l) => l.source === 'grid')).toBe(true);
  });

  test('covers the area just outside the slide, for a block bleeding off an edge', () => {
    const xs = gridLines(128, CANVAS)
      .filter((l) => l.axis === 'x')
      .map((l) => l.at);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(100);
  });

  test('a non-positive step or an empty canvas yields no lines', () => {
    expect(gridLines(0, CANVAS)).toEqual([]);
    expect(gridLines(-4, CANVAS)).toEqual([]);
    expect(gridLines(20, { w: 0, h: 720 })).toEqual([]);
  });
});

describe('buildSnapLines', () => {
  test('no options means no lines', () => {
    expect(buildSnapLines(undefined)).toEqual([]);
    expect(buildSnapLines({})).toEqual([]);
  });

  test('a grid option builds the grid', () => {
    expect(
      buildSnapLines({ grid: { step: 128, canvas: CANVAS } }).length,
    ).toBeGreaterThan(0);
  });
});

describe('guideLines', () => {
  test('converts canvas units to slide percent on each axis', () => {
    expect(
      guideLines(
        [
          { axis: 'x', at: 640 },
          { axis: 'y', at: 180 },
        ],
        CANVAS,
      ),
    ).toEqual([
      { axis: 'x', at: 50, source: 'guide' },
      { axis: 'y', at: 25, source: 'guide' },
    ]);
  });

  test('an empty canvas yields none', () => {
    expect(guideLines([{ axis: 'x', at: 5 }], { w: 0, h: 0 })).toEqual([]);
  });

  test('buildSnapLines adds guides to the grid, and works with guides alone', () => {
    const guides = { items: [{ axis: 'x' as const, at: 640 }], canvas: CANVAS };
    expect(buildSnapLines({ guides })).toEqual([
      { axis: 'x', at: 50, source: 'guide' },
    ]);
    const both = buildSnapLines({
      grid: { step: 128, canvas: CANVAS },
      guides,
    });
    expect(both.filter((l) => l.source === 'guide')).toHaveLength(1);
    expect(both.filter((l) => l.source === 'grid').length).toBeGreaterThan(0);
  });
});

describe('snapMove', () => {
  test('pulls the left edge onto a nearby line', () => {
    const r = snapMove([box({ x: 9.8 })], SLIDE, [xLine(10)], THRESHOLD);
    expect(r.dx).toBeCloseTo(0.2);
    expect(r.dy).toBe(0);
    expect(r.hits).toEqual([xLine(10)]);
  });

  test('pulls the right edge and the center, not just the left', () => {
    // right edge at 29.8, center at 19.8
    expect(
      snapMove([box({ x: 9.8 })], SLIDE, [xLine(30)], THRESHOLD).dx,
    ).toBeCloseTo(0.2);
    expect(
      snapMove([box({ x: 9.8 })], SLIDE, [xLine(20)], THRESHOLD).dx,
    ).toBeCloseTo(0.2);
  });

  test('snaps y independently of x', () => {
    const r = snapMove(
      [box({ x: 9.8, y: 4.7 })],
      SLIDE,
      [xLine(10), yLine(5)],
      THRESHOLD,
    );
    expect(r.dx).toBeCloseTo(0.2);
    expect(r.dy).toBeCloseTo(0.3);
    expect(r.hits).toHaveLength(2);
  });

  test('does not snap outside the threshold', () => {
    const r = snapMove([box({ x: 9 })], SLIDE, [xLine(10)], THRESHOLD);
    expect(r).toEqual({ dx: 0, dy: 0, hits: [] });
  });

  test('the nearest line wins', () => {
    const r = snapMove(
      [box({ x: 10 })],
      SLIDE,
      [xLine(10.4), xLine(10.1)],
      THRESHOLD,
    );
    expect(r.dx).toBeCloseTo(0.1);
    expect(r.hits).toEqual([xLine(10.1)]);
  });

  test('on a tie a custom guide beats a block, the slide and the grid', () => {
    const lines = [
      xLine(10.2, 'grid'),
      xLine(9.8, 'guide'),
      xLine(10.2, 'block'),
    ];
    const r = snapMove([box({ x: 10 })], SLIDE, lines, THRESHOLD);
    expect(r.dx).toBeCloseTo(-0.2);
    expect(r.hits).toEqual([xLine(9.8, 'guide')]);
  });

  test('every line at the snapped position is reported, not just the winner', () => {
    const r = snapMove(
      [box({ x: 9.9 })],
      SLIDE,
      [xLine(10, 'grid'), xLine(10, 'guide')],
      THRESHOLD,
    );
    expect(r.hits).toHaveLength(2);
  });

  test('a group snaps by its combined bounds', () => {
    // bounds run from 0 to 49.8; the right edge meets the line at 50
    const r = snapMove(
      [box({ x: 0, w: 10 }), box({ x: 39.8, w: 10 })],
      SLIDE,
      [xLine(50)],
      THRESHOLD,
    );
    expect(r.dx).toBeCloseTo(0.2);
  });

  test('a rotated box snaps by its rotated bounds', () => {
    const rotated = box({ x: 30, y: 30, w: 20, h: 10, r: 90 });
    const bounds = rotatedBounds(rotated, SLIDE);
    const r = snapMove([rotated], SLIDE, [xLine(bounds.left - 0.3)], THRESHOLD);
    expect(r.dx).toBeCloseTo(-0.3);
  });

  test('no lines or no boxes is a no-op', () => {
    expect(snapMove([box({})], SLIDE, [], THRESHOLD).hits).toEqual([]);
    expect(snapMove([], SLIDE, [xLine(10)], THRESHOLD).hits).toEqual([]);
  });
});

describe('snapResizeBox', () => {
  test('se snaps the right and bottom edges, leaving the anchored corner alone', () => {
    const r = snapResizeBox(
      box({ x: 0.1, y: 0.1, w: 49.8, h: 9.9 }),
      'se',
      // 0.1 / 0.1 are near the anchored top-left, so must be ignored
      [xLine(50), yLine(10.2), xLine(0), yLine(0)],
      THRESHOLD,
    );
    expect(r.box.x).toBeCloseTo(0.1);
    expect(r.box.y).toBeCloseTo(0.1);
    expect(r.box.x + r.box.w).toBeCloseTo(50);
    expect(r.box.y + r.box.h).toBeCloseTo(10.2);
  });

  test('nw snaps the left and top edges and keeps the far corner fixed', () => {
    const start = box({ x: 10.2, y: 5.3, w: 20, h: 10 });
    const r = snapResizeBox(start, 'nw', [xLine(10), yLine(5)], THRESHOLD);
    expect(r.box.x).toBeCloseTo(10);
    expect(r.box.y).toBeCloseTo(5);
    expect(r.box.x + r.box.w).toBeCloseTo(start.x + start.w);
    expect(r.box.y + r.box.h).toBeCloseTo(start.y + start.h);
  });

  test('does not snap the center of a resized box', () => {
    // center is at 19.9; only the center is near the line
    const r = snapResizeBox(
      box({ x: 10, w: 19.8 }),
      'se',
      [xLine(20)],
      THRESHOLD,
    );
    expect(r.hits).toEqual([]);
  });

  test('a locked resize snaps only the driving x edge and the height follows the ratio', () => {
    const start = box({ x: 0, y: 0, w: 49.8, h: 24.9 });
    const r = snapResizeBox(
      start,
      'se',
      [xLine(50), yLine(25)],
      THRESHOLD,
      true,
    );
    expect(r.box.w).toBeCloseTo(50);
    expect(r.box.h).toBeCloseTo(25);
    expect(r.box.w / r.box.h).toBeCloseTo(start.w / start.h);
    expect(r.hits).toEqual([xLine(50)]);
  });

  test('a locked ne resize keeps the bottom edge fixed', () => {
    const start = box({ x: 0, y: 30, w: 49.8, h: 24.9 });
    const r = snapResizeBox(start, 'ne', [xLine(50)], THRESHOLD, true);
    expect(r.box.y + r.box.h).toBeCloseTo(start.y + start.h);
  });

  test('a rotated box is left alone', () => {
    const start = box({ x: 49.8, r: 30 });
    const r = snapResizeBox(start, 'se', [xLine(70)], THRESHOLD);
    expect(r.box).toBe(start);
    expect(r.hits).toEqual([]);
  });

  test('a snap that would collapse the box is ignored', () => {
    const start = box({ x: 0.1, w: 0.3 });
    const r = snapResizeBox(start, 'nw', [xLine(0.5)], THRESHOLD);
    expect(r.box).toEqual(start);
    expect(r.hits).toEqual([]);
  });

  test('no lines is a no-op', () => {
    const start = box({});
    expect(snapResizeBox(start, 'se', [], THRESHOLD).box).toBe(start);
  });
});
