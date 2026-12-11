import { describe, expect, test } from 'vitest';
import { parseRange } from '../src/export/range.js';

describe('parseRange', () => {
  test('undefined/empty means every slide', () => {
    expect(parseRange(undefined, 3)).toEqual([1, 2, 3]);
    expect(parseRange('', 3)).toEqual([1, 2, 3]);
  });

  test('parses singles and ranges, sorted and de-duplicated', () => {
    expect(parseRange('3,1-2,2', 5)).toEqual([1, 2, 3]);
  });

  test('clamps to [1, total]', () => {
    expect(parseRange('0-2,9', 4)).toEqual([1, 2]);
  });

  test('normalizes a reversed range', () => {
    expect(parseRange('3-1', 5)).toEqual([1, 2, 3]);
  });

  test('accepts a bare number (cac coerces "--range 19" to 19)', () => {
    expect(parseRange(19, 20)).toEqual([19]);
  });

  test('throws on a malformed token', () => {
    expect(() => parseRange('1-a', 5)).toThrow(/Invalid --range/);
  });
});
