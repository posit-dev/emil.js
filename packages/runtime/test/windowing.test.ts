import { describe, expect, test } from 'vitest';
import { normalizeIndex, windowIndices } from '../src/windowing.js';

describe('windowIndices', () => {
  test('floor is current ±1', () => {
    expect([...windowIndices(2, 5, 1, false)].sort()).toEqual([1, 2, 3]);
  });

  test('viewDistance widens the window', () => {
    expect([...windowIndices(2, 5, 2, false)].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  test('clamps at the edges without loop', () => {
    expect([...windowIndices(0, 5, 1, false)].sort()).toEqual([0, 1]);
    expect([...windowIndices(4, 5, 1, false)].sort()).toEqual([3, 4]);
  });

  test('wraps with loop', () => {
    expect([...windowIndices(0, 5, 1, true)].sort()).toEqual([0, 1, 4]);
  });
});

describe('normalizeIndex', () => {
  test('clamps without loop', () => {
    expect(normalizeIndex(-1, 3, false)).toBe(0);
    expect(normalizeIndex(9, 3, false)).toBe(2);
  });
  test('wraps with loop', () => {
    expect(normalizeIndex(-1, 3, true)).toBe(2);
    expect(normalizeIndex(3, 3, true)).toBe(0);
  });
});
