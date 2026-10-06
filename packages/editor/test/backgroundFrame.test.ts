/**
 * Background framing arithmetic (issue #331): fabricated rects/deltas, no DOM.
 */
import { describe, expect, test } from 'vitest';
import {
  coverFrame,
  formatFrame,
  moveFrame,
  parseFrame,
  resizeFrame,
} from '../src/backgroundFrame.js';

const RECT = { left: 0, top: 0, width: 1000, height: 500 };

describe('parseFrame / formatFrame', () => {
  test('round-trips percent pairs, including negatives and decimals', () => {
    const frame = parseFrame('-10% 5.5%', '120% 80%');
    expect(frame).toEqual({ x: -10, y: 5.5, w: 120, h: 80 });
    expect(formatFrame(frame!)).toEqual({
      position: '-10% 5.5%',
      size: '120% 80%',
    });
  });

  test('null unless both halves are well-formed', () => {
    expect(parseFrame(undefined, '10% 10%')).toBeNull();
    expect(parseFrame('10% 10%', 'cover')).toBeNull();
    expect(parseFrame('center', '10% 10%')).toBeNull();
  });

  test('rounds to two decimals', () => {
    expect(formatFrame({ x: 1.23456, y: 0, w: 99.999, h: 50 }).position).toBe(
      '1.23% 0%',
    );
  });
});

describe('coverFrame', () => {
  test('a wider image fills the height and overflows horizontally, centered', () => {
    const f = coverFrame({ width: 2000, height: 500 }, RECT);
    expect(f.h).toBeCloseTo(100);
    expect(f.w).toBeCloseTo(200);
    expect(f.x).toBeCloseTo(-50);
    expect(f.y).toBeCloseTo(0);
  });

  test('a taller image fills the width and overflows vertically, centered', () => {
    const f = coverFrame({ width: 1000, height: 1000 }, RECT);
    expect(f.w).toBeCloseTo(100);
    expect(f.h).toBeCloseTo(200);
    expect(f.y).toBeCloseTo(-50);
  });
});

describe('moveFrame', () => {
  test('shifts by the pixel delta as percent, with no clamping', () => {
    const f = moveFrame(RECT, { x: 0, y: 0, w: 100, h: 100 }, -200, 100);
    expect(f).toEqual({ x: -20, y: 20, w: 100, h: 100 });
  });
});

describe('resizeFrame', () => {
  const start = { x: 10, y: 10, w: 40, h: 20 };

  test('se corner grows from the fixed nw corner, axes free by default', () => {
    const f = resizeFrame(RECT, start, 'se', 100, 50);
    expect(f.x).toBe(10);
    expect(f.y).toBe(10);
    expect(f.w).toBeCloseTo(50);
    expect(f.h).toBeCloseTo(30);
  });

  test('lockAspectRatio (Shift) drives height from width, ignoring dy', () => {
    const f = resizeFrame(RECT, start, 'se', 100, 50, true);
    expect(f.w).toBeCloseTo(50);
    expect(f.h).toBeCloseTo(25);
  });

  test('nw corner keeps the se corner fixed, locked or not', () => {
    for (const lock of [false, true]) {
      const f = resizeFrame(RECT, start, 'nw', -100, -50, lock);
      expect(f.x + f.w).toBeCloseTo(50);
      expect(f.y + f.h).toBeCloseTo(30);
    }
  });

  test('can grow past the slide (no 100% cap)', () => {
    const f = resizeFrame(RECT, start, 'se', 2000, 0);
    expect(f.w).toBeGreaterThan(100);
  });

  test('floors at the minimum size', () => {
    const f = resizeFrame(RECT, start, 'se', -5000, -5000);
    expect(f.w).toBe(2);
    expect(f.h).toBe(2);
  });
});
