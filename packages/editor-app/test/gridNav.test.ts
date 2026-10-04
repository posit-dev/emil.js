import { describe, expect, test } from 'vitest';
import { nextGridIndex } from '../src/gridNav.js';

describe('nextGridIndex', () => {
  test('ArrowRight moves to the next item and wraps at the end', () => {
    expect(nextGridIndex(0, 'ArrowRight', 10, 4)).toBe(1);
    expect(nextGridIndex(9, 'ArrowRight', 10, 4)).toBe(0);
  });

  test('ArrowLeft moves to the previous item and wraps at the start', () => {
    expect(nextGridIndex(1, 'ArrowLeft', 10, 4)).toBe(0);
    expect(nextGridIndex(0, 'ArrowLeft', 10, 4)).toBe(9);
  });

  test('ArrowDown moves a full row down and clamps at the last item', () => {
    expect(nextGridIndex(0, 'ArrowDown', 10, 4)).toBe(4);
    expect(nextGridIndex(8, 'ArrowDown', 10, 4)).toBe(9);
    expect(nextGridIndex(9, 'ArrowDown', 10, 4)).toBe(9);
  });

  test('ArrowUp moves a full row up and clamps at the first item', () => {
    expect(nextGridIndex(4, 'ArrowUp', 10, 4)).toBe(0);
    expect(nextGridIndex(1, 'ArrowUp', 10, 4)).toBe(0);
    expect(nextGridIndex(0, 'ArrowUp', 10, 4)).toBe(0);
  });

  test('Home jumps to the first item, End to the last', () => {
    expect(nextGridIndex(5, 'Home', 10, 4)).toBe(0);
    expect(nextGridIndex(5, 'End', 10, 4)).toBe(9);
  });

  test('a single-item grid is a no-op for every key', () => {
    for (const key of [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ] as const) {
      expect(nextGridIndex(0, key, 1, 4)).toBe(0);
    }
  });

  test('an empty grid returns the current index unchanged', () => {
    expect(nextGridIndex(0, 'ArrowRight', 0, 4)).toBe(0);
  });
});
