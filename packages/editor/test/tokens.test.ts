import { describe, expect, test } from 'vitest';
import { formatTokenField, parseTokenField } from '../src/tokens.js';

describe('parseTokenField', () => {
  test('splits on commas and whitespace', () => {
    expect(parseTokenField('a, b  c')).toEqual(['a', 'b', 'c']);
  });

  test('returns undefined for empty input (removes the key)', () => {
    expect(parseTokenField('')).toBeUndefined();
    expect(parseTokenField('   ')).toBeUndefined();
  });
});

describe('formatTokenField', () => {
  test('joins tokens with ", "', () => {
    expect(formatTokenField(['a', 'b'])).toBe('a, b');
  });

  test('renders undefined as an empty string', () => {
    expect(formatTokenField(undefined)).toBe('');
  });
});
