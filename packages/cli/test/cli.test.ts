import { expect, test } from 'vitest';
import { createCli } from '../src/cli.js';

test('registers the Stage 1 build and dev commands', () => {
  const names = createCli().commands.map((c) => c.name);
  expect(names).toContain('build');
  expect(names).toContain('dev');
});
