import { expect, test } from 'vitest';
import { THEMES_PACKAGE } from '../src/index.js';

test('package entry loads', () => {
  expect(THEMES_PACKAGE).toBe('@emiljs/themes');
});
