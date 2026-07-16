import { expect, test } from 'vitest';
import { CONTRACT_VERSION } from '../src/index.js';

test('exposes a contract version', () => {
  expect(CONTRACT_VERSION).toBe('0.1.0');
});
