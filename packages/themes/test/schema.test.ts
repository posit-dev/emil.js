import _Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';
import {
  generateThemeSchema,
  mergeExtensionVocabulary,
} from '../src/schema.js';
import { CLASSES, LAYOUT_VARIANTS, TOKENS } from '../src/tokens.js';

// ajv ships a CJS default export; under NodeNext this is the documented interop.
const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

const validate = new Ajv2020({ strict: false }).compile(generateThemeSchema());

describe('generated theme-aware schema', () => {
  test('accepts a slide using every bundled class and style token', () => {
    const ok = validate({
      class: [...CLASSES],
      style: Object.fromEntries(TOKENS.map((t) => [t, 'inherit'])),
    });
    expect(ok).toBe(true);
  });

  test('rejects a style key that is not a theme token', () => {
    expect(validate({ style: { 'not-a-token': 'red' } })).toBe(false);
  });

  test('a theme-private custom property is not a style key and not in the schema', () => {
    expect(validate({ style: { 'seam-private': 'red' } })).toBe(false);
    expect(JSON.stringify(generateThemeSchema())).not.toContain('seam-private');
  });

  test('accepts an element-scoped token and rejects an unregistered one', () => {
    expect(
      validate({ style: { 'header-color': 'blue', 'h2-color': 'red' } }),
    ).toBe(true);
    expect(validate({ style: { 'h9-color': 'red' } })).toBe(false);
  });

  test('accepts one per-element token from each family (issue #19) and rejects a misspelling', () => {
    expect(
      validate({
        style: {
          'h2-font-size': '3rem',
          'h4-weight': '800',
          'link-hover': 'red',
          'pre-bg': '#eee',
          'blockquote-border': 'red',
          'list-marker-color': 'red',
          'strong-color': 'red',
        },
      }),
    ).toBe(true);
    expect(validate({ style: { 'h2-fontsize': '3rem' } })).toBe(false);
  });

  test('rejects a class not in the vocabulary', () => {
    expect(validate({ class: ['not-a-class'] })).toBe(false);
  });

  test('by default, restricts variant to the bundled LAYOUT_VARIANTS starter set', () => {
    expect(validate({ variant: 'statement' })).toBe(true);
    expect(validate({ variant: [...LAYOUT_VARIANTS] })).toBe(true);
    expect(validate({ variant: 'focus' })).toBe(false);
    expect(validate({ variant: ['statement', 'focus'] })).toBe(false);
  });

  test('rejects a removed layout key as an unknown property', () => {
    expect(validate({ layout: 'two-column' })).toBe(false);
  });

  test('an explicit empty variants list leaves variant open (string or list)', () => {
    const v = new Ajv2020({ strict: false }).compile(
      generateThemeSchema({ variants: [] }),
    );
    expect(v({ variant: 'focus' })).toBe(true);
    expect(v({ variant: ['focus', 'wide'] })).toBe(true);
  });

  test('a supplied variant enum restricts variant values (scalar and list)', () => {
    const v = new Ajv2020({ strict: false }).compile(
      generateThemeSchema({ variants: ['focus'] }),
    );
    expect(v({ variant: 'focus' })).toBe(true);
    expect(v({ variant: ['focus'] })).toBe(true);
    expect(v({ variant: 'nope' })).toBe(false);
    expect(v({ variant: ['focus', 'nope'] })).toBe(false);
  });
});

describe('mergeExtensionVocabulary', () => {
  test('adds the extensions classes and variants to the bundled ones', () => {
    const merged = mergeExtensionVocabulary(
      {},
      { classes: ['callout'], variants: ['wide'], layouts: ['Note'] },
    );
    expect(merged.classes).toEqual([...CLASSES, 'callout']);
    expect(merged.variants).toEqual([...LAYOUT_VARIANTS, 'wide']);
    const schema = generateThemeSchema(merged) as {
      $defs: { classes: { enum: string[] }; variants: { enum: string[] } };
    };
    expect(schema.$defs.classes.enum).toContain('callout');
    expect(schema.$defs.variants.enum).toContain('wide');
  });

  test('keeps a custom theme vocabulary and does not duplicate a name', () => {
    const merged = mergeExtensionVocabulary(
      { classes: ['a', 'b'], variants: ['x'] },
      { classes: ['b', 'c'], variants: ['x'] },
    );
    expect(merged.classes).toEqual(['a', 'b', 'c']);
    expect(merged.variants).toEqual(['x']);
  });

  test('an explicitly open variant list stays open', () => {
    const merged = mergeExtensionVocabulary(
      { variants: [] },
      { variants: ['wide'] },
    );
    expect(merged.variants).toEqual([]);
  });

  test('a deck with the extension class validates, and without it does not', () => {
    const validate = new Ajv2020({ strict: false }).compile(
      generateThemeSchema(
        mergeExtensionVocabulary({}, { classes: ['callout'] }),
      ),
    );
    expect(validate({ class: ['callout'] })).toBe(true);
    const plain = new Ajv2020({ strict: false }).compile(generateThemeSchema());
    expect(plain({ class: ['callout'] })).toBe(false);
  });
});
