/**
 * M7.b pure arithmetic (ROADMAP Stage 7): fabricated rects/deltas, no DOM.
 */
import { describe, expect, test } from 'vitest';
import { boxToRect, dragBox, rectToBox, resizeBox } from '../src/geometry.js';

const SLIDE_RECT = { left: 100, top: 50, width: 1280, height: 720 };

describe('rectToBox / boxToRect', () => {
  test('rectToBox expresses an inner rect as percent of the outer rect', () => {
    const inner = { left: 100 + 128, top: 50 + 72, width: 128, height: 72 };
    expect(rectToBox(SLIDE_RECT, inner)).toEqual({
      x: 10,
      y: 10,
      w: 10,
      h: 10,
    });
  });

  test('boxToRect is the inverse of rectToBox', () => {
    const box = { x: 25, y: 25, w: 50, h: 50 };
    const rect = boxToRect(SLIDE_RECT, box);
    expect(rectToBox(SLIDE_RECT, rect)).toEqual(box);
  });

  test('rectToBox lets x/y go negative (bleeding off the top/left) but caps w/h at 100', () => {
    const inner = { left: -1000, top: -1000, width: 5000, height: 5000 };
    const box = rectToBox(SLIDE_RECT, inner);
    expect(box.x).toBeLessThan(0);
    expect(box.y).toBeLessThan(0);
    expect(box.w).toBe(100);
    expect(box.h).toBe(100);
  });
});

describe('dragBox', () => {
  test('a pixel delta becomes a percent delta on x/y, w/h unchanged', () => {
    const start = { x: 10, y: 10, w: 20, h: 20 };
    // 128px = 10% of a 1280px-wide rect; 72px = 10% of a 720px-tall rect.
    const box = dragBox(SLIDE_RECT, start, 128, 72);
    expect(box).toEqual({ x: 20, y: 20, w: 20, h: 20 });
  });

  test('bleeds off the top/left edge instead of stopping at 0 (issue #327)', () => {
    const start = { x: 5, y: 5, w: 20, h: 20 };
    const box = dragBox(SLIDE_RECT, start, -10000, -10000);
    expect(box.x).toBeLessThan(0);
    expect(box.y).toBeLessThan(0);
  });

  test('still caps at the far (100%) edge', () => {
    const start = { x: 5, y: 5, w: 20, h: 20 };
    const box = dragBox(SLIDE_RECT, start, 10000, 10000);
    expect(box.x).toBe(100);
    expect(box.y).toBe(100);
  });
});

describe('resizeBox', () => {
  const start = { x: 20, y: 20, w: 30, h: 30 };

  test('se grows width/height from the fixed top-left corner', () => {
    const box = resizeBox(SLIDE_RECT, start, 'se', 128, 72);
    expect(box).toEqual({ x: 20, y: 20, w: 40, h: 40 });
  });

  test('nw grows width/height while moving the top-left corner', () => {
    const box = resizeBox(SLIDE_RECT, start, 'nw', -128, -72);
    expect(box).toEqual({ x: 10, y: 10, w: 40, h: 40 });
  });

  test('ne adjusts width and the top edge only', () => {
    const box = resizeBox(SLIDE_RECT, start, 'ne', 128, -72);
    expect(box).toEqual({ x: 20, y: 10, w: 40, h: 40 });
  });

  test('sw adjusts height and the left edge only', () => {
    const box = resizeBox(SLIDE_RECT, start, 'sw', -128, 72);
    expect(box).toEqual({ x: 10, y: 20, w: 40, h: 40 });
  });

  test('never shrinks below the minimum size', () => {
    const box = resizeBox(SLIDE_RECT, start, 'se', -100000, -100000);
    expect(box.w).toBeGreaterThan(0);
    expect(box.h).toBeGreaterThan(0);
    expect(box.w).toBeLessThan(start.w);
  });
});

describe('resizeBox never lets the box extend past the canvas edge', () => {
  // Regression: clamping each axis independently to [0, 100] (a bare
  // `clampPercent`) still lets the box's far edge land past 100 whenever the
  // other edge starts anywhere past 0 -- e.g. `y: 7.86, h: 100` clamps to
  // itself even though `y + h` is 107.86. The slide clips anything past its
  // own edges, so that silently crops the block (an image, in the field
  // report this guards) instead of resizing it.
  const offsetStart = { x: 5, y: 7.86, w: 38, h: 50 };

  test('se growing past the bottom edge floors h so y + h stays at 100, not just h', () => {
    const box = resizeBox(SLIDE_RECT, offsetStart, 'se', 0, 1000000);
    expect(box.y + box.h).toBeCloseTo(100);
    expect(box.h).toBeLessThanOrEqual(100);
    // The anchor (nw) corner never moved.
    expect(box.x).toBe(offsetStart.x);
    expect(box.y).toBe(offsetStart.y);
  });

  test('se growing past the right edge floors w so x + w stays at 100', () => {
    const box = resizeBox(SLIDE_RECT, offsetStart, 'se', 1000000, 0);
    expect(box.x + box.w).toBeCloseTo(100);
    expect(box.x).toBe(offsetStart.x);
    expect(box.y).toBe(offsetStart.y);
  });

  test('nw growing past the top-left edge bleeds past x=0, y=0 instead of flooring there (issue #327)', () => {
    const box = resizeBox(SLIDE_RECT, offsetStart, 'nw', -1000000, -1000000);
    expect(box.x).toBeLessThan(0);
    expect(box.y).toBeLessThan(0);
    // The anchor (se) corner never moved.
    expect(box.x + box.w).toBeCloseTo(offsetStart.x + offsetStart.w);
    expect(box.y + box.h).toBeCloseTo(offsetStart.y + offsetStart.h);
  });

  test('a locked (Shift-held) resize also stays on-canvas', () => {
    const box = resizeBox(
      SLIDE_RECT,
      offsetStart,
      'se',
      1000000,
      0,
      undefined,
      true,
    );
    expect(box.x + box.w).toBeLessThanOrEqual(100);
    expect(box.y + box.h).toBeLessThanOrEqual(100);
  });
});

describe('resizeBox with lockAspectRatio (issue #205)', () => {
  // A square canvas rect so percent-space ratios match real px ratios 1:1,
  // keeping the fixture numbers simple. A non-square start box (2:1) so a
  // locked resize's ratio (taken from the box itself, not an external image)
  // is distinguishable from a no-op.
  const SQUARE_RECT = { left: 0, top: 0, width: 1000, height: 1000 };
  const start = { x: 20, y: 20, w: 40, h: 20 };

  test('se: width drives, height is derived from the box’s own 2:1 ratio', () => {
    const box = resizeBox(SQUARE_RECT, start, 'se', 100, 10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // The opposite (nw) corner stays put.
    expect(box.x).toBe(20);
    expect(box.y).toBe(20);
  });

  test('dy is ignored entirely while locked -- every handle touches an e/w edge', () => {
    // Same dx as above, wildly different dy: the result is identical,
    // matching `quarto-revealjs-editable`'s capabilities.js (width always
    // drives a locked corner resize, deterministically, with no per-move
    // choice of which axis "wins" that could flip-flop on a diagonal drag).
    const box = resizeBox(
      SQUARE_RECT,
      start,
      'se',
      100,
      100000,
      undefined,
      true,
    );
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
  });

  test('nw keeps the opposite (se) corner fixed while scaling proportionally', () => {
    const box = resizeBox(SQUARE_RECT, start, 'nw', -100, -10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // se corner (x+w, y+h) unchanged from start (60, 40).
    expect(box.x + box.w).toBeCloseTo(60);
    expect(box.y + box.h).toBeCloseTo(40);
  });

  test('ne keeps the opposite (sw) corner fixed', () => {
    const box = resizeBox(SQUARE_RECT, start, 'ne', 100, -10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // sw corner (x, y+h) unchanged from start (20, 40).
    expect(box.x).toBeCloseTo(20);
    expect(box.y + box.h).toBeCloseTo(40);
  });

  test('sw keeps the opposite (ne) corner fixed', () => {
    const box = resizeBox(SQUARE_RECT, start, 'sw', -100, 10, undefined, true);
    expect(box.w).toBeCloseTo(50);
    expect(box.h).toBeCloseTo(25);
    // ne corner (x+w, y) unchanged from start (60, 20).
    expect(box.x + box.w).toBeCloseTo(60);
    expect(box.y).toBeCloseTo(20);
  });

  test('omitting lockAspectRatio keeps free (independent) resize', () => {
    const box = resizeBox(SQUARE_RECT, start, 'se', 100, 10);
    expect(box.w).toBe(50);
    expect(box.h).toBe(21);
  });
});
