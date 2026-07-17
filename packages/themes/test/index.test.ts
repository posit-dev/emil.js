import { expect, test } from 'vitest';
import { CLASSES, generateThemeSchema, TOKENS } from '../src/index.js';

test('public API is exported', () => {
  expect(typeof generateThemeSchema).toBe('function');
  expect(TOKENS.length).toBeGreaterThan(0);
  expect(CLASSES).toContain('top-right');
});
