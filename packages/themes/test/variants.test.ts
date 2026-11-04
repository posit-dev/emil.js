import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import _Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';
import { generateThemeSchema } from '../src/schema.js';
import { LAYOUT_VARIANTS } from '../src/tokens.js';
import { scanVariants, themeVocabulary } from '../src/variants.js';

const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

describe('scanVariants', () => {
  test('finds the variants a theme styles, in first-seen order, once each', () => {
    const css = `
      .emiljs .slide[data-variant~="dusk"] { --emiljs-bg: #431407; }
      .emiljs .slide[data-variant~='ember'] h1 { color: red; }
      .emiljs .slide[data-variant~="dusk"] h2 { color: blue; }`;
    expect(scanVariants(css)).toEqual(['dusk', 'ember']);
  });

  test('reads the bare, exact and flagged forms', () => {
    expect(
      scanVariants(
        '[data-variant~=bare] {} [data-variant="exact"] {} [data-variant~="Cased" i] {} [ data-variant ~= "spaced" ] {}',
      ),
    ).toEqual(['bare', 'exact', 'Cased', 'spaced']);
  });

  test('finds variants inside :is(), @media and nesting', () => {
    const css = `
      .slide:is([data-variant~='a'], [data-variant~='b']) { color: red; }
      @media print { .slide[data-variant~="c"] { color: red; } }
      .emiljs { & .slide[data-variant~="d"] { color: red; } }`;
    expect(scanVariants(css)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('ignores comments, :not() and values that name no single variant', () => {
    const css = `
      /* a slide with [data-variant~="in-a-comment"] */
      .slide:not([data-variant~="negated"]) { color: red; }
      .slide:not(:is([data-variant~="deep"], .x)) { color: red; }
      .slide[data-variant="two words"] { color: red; }
      .slide[data-variant] { color: red; }
      .slide[data-variant^="pre"] { color: red; }
      .slide[data-variant~="kept"] { color: red; }`;
    expect(scanVariants(css)).toEqual(['kept']);
  });

  test('finds nothing in CSS with no variants', () => {
    expect(scanVariants('.emiljs { --emiljs-bg: #fff; }')).toEqual([]);
    expect(scanVariants('')).toEqual([]);
  });
});

describe('the bundled CSS', () => {
  const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const files = [
    join(src, 'vocabulary.css'),
    join(src, 'base', 'rules.css'),
    ...readdirSync(join(src, 'themes'))
      .filter((f) => f.endsWith('.css'))
      .map((f) => join(src, 'themes', f)),
  ];
  const scanned = files.flatMap((f) => scanVariants(readFileSync(f, 'utf8')));

  // The noise check: scanning the bundled CSS finds exactly the starter
  // variants the shared rules style, and no selector that is not a variant.
  // `content` is named but needs no rule, so it is the one the scan cannot see.
  test('styles exactly the starter variants the rules define', () => {
    expect([...new Set(scanned)].sort()).toEqual(
      LAYOUT_VARIANTS.filter((v) => v !== 'content').sort(),
    );
  });

  test('styles no author-defined variant such as `focus`', () => {
    expect(scanned).not.toContain('focus');
  });
});

describe('themeVocabulary', () => {
  test('is the bundled starter set, then the theme’s own, without duplicates', () => {
    const css =
      '.slide[data-variant~="dusk"] {} .slide[data-variant~="title"] {} .slide[data-variant~="ember"] {}';
    const { variants } = themeVocabulary(css);
    expect(variants.slice(0, LAYOUT_VARIANTS.length)).toEqual([
      ...LAYOUT_VARIANTS,
    ]);
    expect(variants.slice(LAYOUT_VARIANTS.length)).toEqual(['dusk', 'ember']);
  });

  test('is just the bundled set for a theme that adds none, and takes layers', () => {
    expect(themeVocabulary('.emiljs { --emiljs-bg: #fff; }').variants).toEqual([
      ...LAYOUT_VARIANTS,
    ]);
    expect(
      themeVocabulary(['.a[data-variant~="x"] {}', '.b[data-variant~="y"] {}'])
        .variants,
    ).toEqual([...LAYOUT_VARIANTS, 'x', 'y']);
  });

  // The point of reading them: the schema offers a third-party theme's variants
  // and still catches a typo, instead of only knowing the bundled five.
  test('feeds the schema, which accepts the theme’s variants and rejects a typo', () => {
    const css =
      '.emiljs .slide[data-variant~="dusk"] { --emiljs-bg: #431407; }';
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(
      generateThemeSchema(themeVocabulary(css)),
    );
    expect(validate({ variant: 'dusk' })).toBe(true);
    expect(validate({ variant: ['title', 'dusk'] })).toBe(true);
    expect(validate({ variant: 'dsk' })).toBe(false);
    // Without the scan, the same schema only knows the bundled set.
    const bundledOnly = new Ajv2020({ strict: false }).compile(
      generateThemeSchema(),
    );
    expect(bundledOnly({ variant: 'dusk' })).toBe(false);
  });
});
