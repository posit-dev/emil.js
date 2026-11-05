import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), 'utf8');

// An unfilled placeholder shows its prompt as generated content (SPEC A25).
// The title and section variants already draw the title's accent bar with
// `::before` (`base/rules.css`), and that rule is the more specific one, so a
// prompt on `::before` is overwritten by the bar's empty `content` and an empty
// title never shows "Click to add title".
describe('placeholder prompt', () => {
  test('does not use the pseudo-element the title accent bar owns', () => {
    const rules = read('../src/base/rules.css');
    const vocabulary = read('../src/vocabulary.css');

    expect(rules).toMatch(/\[data-role='title'\]::before\s*{\s*content: ''/);
    expect(vocabulary).toMatch(
      /\[data-emiljs-placeholder='true'\]::after\s*{\s*content: attr\(data-emiljs-placeholder-text\)/,
    );
    expect(vocabulary).not.toMatch(
      /\[data-emiljs-placeholder='true'\]::before/,
    );
  });
});
