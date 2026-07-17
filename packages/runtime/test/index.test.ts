import { expect, test } from 'vitest';
import { SUPPORTED_CONTRACT_VERSION } from '../src/index.js';

test('resolves the @emiljs/contract workspace dependency', () => {
  expect(SUPPORTED_CONTRACT_VERSION).toBe('0.1.0');
});

test('runs in a DOM environment', () => {
  const el = document.createElement('div');
  el.className = 'emiljs';
  expect(el.classList.contains('emiljs')).toBe(true);
});
