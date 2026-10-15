import _Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';
import { generateThemeSchema } from '../src/schema.js';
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
