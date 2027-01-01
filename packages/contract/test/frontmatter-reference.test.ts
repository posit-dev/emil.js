import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

// The docs site's frontmatter reference page is generated from the JSON
// Schemas plus a prose file. This is the coverage guard: every schema key is on
// the page, and the prose file names no key the schema no longer has.

const lib = (name: string): string =>
  new URL(`../../../docs/scripts/lib/${name}`, import.meta.url).href;
const { renderFrontmatterReference, schemaKeys } = (await import(
  lib('frontmatter-reference.mjs')
)) as {
  renderFrontmatterReference: (d: unknown, s: unknown, t: unknown) => string;
  schemaKeys: (schema: unknown) => string[];
};
const text = (await import(lib('frontmatter-reference-text.mjs'))) as {
  DOCUMENT: Record<string, unknown>;
  SLIDE: Record<string, unknown>;
};

const schema = (name: string): unknown =>
  JSON.parse(
    readFileSync(new URL(`../schemas/${name}`, import.meta.url), 'utf8'),
  );
const documentSchema = schema('document.schema.json');
const slideSchema = schema('slide.schema.json');
const page = renderFrontmatterReference(documentSchema, slideSchema, text);

describe('the generated frontmatter reference', () => {
  test('in-page links point at a row or section that exists', () => {
    const targets = [...page.matchAll(/href="#([^"]+)"/g)].map(
      (m) => m[1] ?? '',
    );
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      const isRow = /^(document|slide)-/.test(target);
      const present = isRow
        ? page.includes(`id="${target}"`)
        : page.includes(`{#${target}}`);
      expect(present, target).toBe(true);
    }
  });

  test('renders a [text](href) link, with code inside the text', () => {
    expect(page).toContain('<a href="variants.html">Variants</a>');
    expect(page).toContain('<a href="#slide-lang"><code>lang</code></a>');
  });

  test.each([
    ['document', documentSchema, text.DOCUMENT],
    ['slide', slideSchema, text.SLIDE],
  ] as const)(
    '%s: every schema key has a row, and nothing else has prose',
    (scope, sch, entries) => {
      const keys = schemaKeys(sch);
      for (const key of keys)
        expect(page, key).toContain(`<tr id="${scope}-${key}">`);
      expect(Object.keys(entries).sort()).toEqual([...keys].sort());
    },
  );
});
