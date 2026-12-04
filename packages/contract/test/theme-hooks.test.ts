import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// The theme guide's "Selectors you can rely on" table lists the hooks a theme
// may write rules against, each tied to a contract letter. A rule written
// against a hook that no deck emits any more would silently style nothing, so
// each selector in that table must appear in the conformance fixtures' expected
// HTML. The guide is docs, the fixtures are the contract's output: this is the
// one place that ties them together.
const here = dirname(fileURLToPath(import.meta.url));
const guide = readFileSync(
  join(here, '../../../docs/legacy/guide/writing-a-theme.qmd'),
  'utf8',
);
const fixturesDir = join(here, '../fixtures');

/** The text under a `## heading`, up to the next `## `. */
function section(text: string, heading: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l === `## ${heading}`);
  if (start === -1) throw new Error(`no "## ${heading}" section`);
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n');
}

/** Every backticked selector in the first column of the section's table. */
function listedSelectors(): string[] {
  const rows = section(guide, 'Selectors you can rely on')
    .split('\n')
    .filter((l) => l.startsWith('|'))
    .slice(2); // the header and its separator
  return rows.flatMap((row) => {
    const firstCell = row.split('|')[1] ?? '';
    return [...firstCell.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
  });
}

/** All the fixtures' expected HTML, in the three modes. */
const html = readdirSync(fixturesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .flatMap((d) =>
    readdirSync(join(fixturesDir, d.name))
      .filter((f) => f.startsWith('expected.') && f.endsWith('.html'))
      .map((f) => readFileSync(join(fixturesDir, d.name, f), 'utf8')),
  )
  .join('\n');

const classTokens = new Set(
  [...html.matchAll(/\sclass="([^"]*)"/g)].flatMap((m) =>
    m[1]!.split(/\s+/).filter(Boolean),
  ),
);
const hasAttribute = (name: string) =>
  new RegExp(`\\s${name}(=|\\s|>)`).test(html);

describe('the theme guide’s selector table', () => {
  const selectors = listedSelectors();

  test('lists the hooks (the table was found and parsed)', () => {
    expect(selectors).toEqual(
      expect.arrayContaining([
        '.emiljs',
        '.slide',
        '.emiljs-surface',
        '[data-variant~="x"]',
        '.emiljs-footer',
        '.emiljs-logo',
        '.callout-title',
        '[data-step]',
      ]),
    );
  });

  test.each(selectors)(
    '%s is something a deck emits, in the conformance fixtures',
    (selector) => {
      const classes = [...selector.matchAll(/\.([A-Za-z][\w-]*)/g)].map(
        (m) => m[1]!,
      );
      const attributes = [...selector.matchAll(/\[([a-z][\w-]*)/g)].map(
        (m) => m[1]!,
      );
      expect(classes.length + attributes.length).toBeGreaterThan(0);
      for (const name of classes)
        expect(classTokens.has(name), name).toBe(true);
      for (const name of attributes)
        expect(hasAttribute(name), name).toBe(true);
    },
  );
});
