import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const bundledCss = [
  join(src, 'vocabulary.css'),
  join(src, 'base', 'rules.css'),
  ...readdirSync(join(src, 'themes'))
    .filter((f) => f.endsWith('.css'))
    .map((f) => join(src, 'themes', f)),
];

// `variant` is a mechanism: core emits `data-variant`, and an author theme
// defines what a name means. Backs the browser no-op check in
// examples/reference-deck/e2e/variant.spec.ts (a `focus` slide is unstyled under
// the bundled themes), without needing a browser to say so.
test('no bundled theme CSS styles the author-defined `focus` variant', () => {
  expect(bundledCss.length).toBeGreaterThan(3);
  for (const file of bundledCss) {
    // Strip comments, then look for `focus` as a whole word anywhere in a
    // selector that mentions `data-variant` (across lines, nested in :is()).
    const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = css.match(/[^{}]*data-variant[^{}]*(?=\{)/g) ?? [];
    for (const selector of selectors) {
      expect(selector, file).not.toMatch(/\bfocus\b/);
    }
  }
});
