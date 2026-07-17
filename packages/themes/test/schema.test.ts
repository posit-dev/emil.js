import _Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';
import { generateThemeSchema } from '../src/schema.js';
import { CLASSES, TOKENS } from '../src/tokens.js';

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

  test('accepts a dotted element-scoped token and rejects an unregistered one', () => {
    expect(
      validate({ style: { 'header.color': 'blue', 'h2.color': 'red' } }),
    ).toBe(true);
    expect(validate({ style: { 'h9.color': 'red' } })).toBe(false);
  });

  test('rejects a class not in the vocabulary', () => {
    expect(validate({ class: ['not-a-class'] })).toBe(false);
  });

  test('leaves variant/layout open until Stage 2b defines them', () => {
    expect(validate({ variant: 'inverse' })).toBe(true);
    expect(validate({ layout: 'two-column' })).toBe(true);
  });

  test('a supplied variant enum restricts variant values', () => {
    const v = new Ajv2020({ strict: false }).compile(
      generateThemeSchema({ variants: ['inverse'] }),
    );
    expect(v({ variant: 'inverse' })).toBe(true);
    expect(v({ variant: 'nope' })).toBe(false);
  });
});
