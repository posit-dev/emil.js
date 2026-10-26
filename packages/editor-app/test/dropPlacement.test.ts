import { describe, expect, test } from 'vitest';
import {
  DROP_CASCADE_PERCENT,
  dropBox,
  pointInRect,
} from '../src/dropPlacement.js';

const SLIDE = { left: 100, top: 50, width: 1280, height: 720 };

describe('pointInRect', () => {
  test('is true inside the slide and false in the letterboxing', () => {
    expect(pointInRect(SLIDE, 740, 410)).toBe(true);
    expect(pointInRect(SLIDE, 50, 410)).toBe(false);
    expect(pointInRect(SLIDE, 740, 800)).toBe(false);
  });

  test('is false for an unmeasured slide', () => {
    expect(pointInRect({ left: 0, top: 0, width: 0, height: 0 }, 0, 0)).toBe(
      false,
    );
  });
});

describe('dropBox', () => {
  test('centers a 16:9 image on the drop point as slide percentages', () => {
    // Slide center is (740, 410); a 16:9 image on a 16:9 slide is 40 x 40.
    const box = dropBox(SLIDE, 740, 410, 16 / 9);
    expect(box).toEqual({ x: 30, y: 30, w: 40, h: 40, r: 0 });
  });

  test('is independent of where the slide sits in the viewport', () => {
    const moved = { ...SLIDE, left: 0, top: 0 };
    expect(dropBox(moved, 640, 360, 16 / 9)).toEqual(
      dropBox(SLIDE, 740, 410, 16 / 9),
    );
  });

  test('follows the slide scale (a zoomed slide gives the same percentages)', () => {
    const zoomed = { left: 0, top: 0, width: 2560, height: 1440 };
    expect(dropBox(zoomed, 1280, 720, 16 / 9)).toEqual(
      dropBox({ left: 0, top: 0, width: 1280, height: 720 }, 640, 360, 16 / 9),
    );
  });

  test('keeps a tall image within the maximum height', () => {
    const box = dropBox(SLIDE, 740, 410, 1 / 2);
    expect(box.h).toBe(60);
    expect(box.w).toBeLessThan(40);
  });

  test('keeps the box on the slide when dropped near an edge', () => {
    const box = dropBox(SLIDE, 100, 50, 16 / 9);
    expect(box.x).toBe(0);
    expect(box.y).toBe(0);
    const far = dropBox(SLIDE, 1380, 770, 16 / 9);
    expect(far.x + far.w).toBe(100);
    expect(far.y + far.h).toBe(100);
  });

  test('falls back to 4:3 when the image cannot be measured', () => {
    const box = dropBox(SLIDE, 740, 410, null);
    expect(box.w / box.h).toBeCloseTo(((4 / 3) * 720) / 1280, 1);
  });

  test('cascades later files by a fixed offset', () => {
    const first = dropBox(SLIDE, 740, 410, 16 / 9, 0);
    const second = dropBox(SLIDE, 740, 410, 16 / 9, 1);
    expect(second.x - first.x).toBe(DROP_CASCADE_PERCENT);
    expect(second.y - first.y).toBe(DROP_CASCADE_PERCENT);
  });
});
