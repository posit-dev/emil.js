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

  test('rectToBox clamps to the outer rect (0-100)', () => {
    const inner = { left: -1000, top: -1000, width: 5000, height: 5000 };
    const box = rectToBox(SLIDE_RECT, inner);
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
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

  test('clamps at the canvas edges', () => {
    const start = { x: 5, y: 5, w: 20, h: 20 };
    const box = dragBox(SLIDE_RECT, start, -10000, -10000);
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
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
