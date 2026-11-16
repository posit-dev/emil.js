import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), 'utf8');

// An unfilled placeholder shows its prompt as generated content (SPEC A25),
// on `::after` so it never collides with a `::before` a theme may draw on a
// title.
describe('placeholder prompt', () => {
  test('uses ::after, not ::before', () => {
    const vocabulary = read('../src/vocabulary.css');

    expect(vocabulary).toMatch(
      /\[data-emiljs-placeholder='true'\]::after\s*{\s*content: attr\(data-emiljs-placeholder-text\)/,
    );
    expect(vocabulary).not.toMatch(
      /\[data-emiljs-placeholder='true'\]::before/,
    );
  });
});
