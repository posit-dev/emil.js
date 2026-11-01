import _Ajv2020 from 'ajv/dist/2020.js';
import { describe, expect, test } from 'vitest';

// ajv ships a CJS default export; under NodeNext this is the documented
// interop shape.
const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;
import {
  documentSchema,
  slideSchema,
  themeAwareSchema,
} from '../src/schemas.js';

function makeAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  ajv.addSchema(slideSchema);
  return ajv;
}

describe('schemas compile', () => {
  test.each([
    ['document', documentSchema],
    ['slide', slideSchema],
    ['theme-aware', themeAwareSchema],
  ])('%s schema is a valid JSON Schema', (_name, schema) => {
    const ajv = makeAjv();
    expect(() => ajv.compile(schema)).not.toThrow();
  });
});

describe('document schema', () => {
  const validate = makeAjv().compile(documentSchema);

  test('accepts a valid document block', () => {
    const ok = validate({
      title: 'My deck',
      theme: 'default',
      lang: 'en',
      dir: 'ltr',
      'writing-mode': 'vertical-rl',
      autoplay: 5,
      'self-contained': true,
      aspect: 1.7778,
      style: { accent: '#3b82f6' },
      defaults: { class: ['center'], variant: 'inverse' },
      vocabulary: false,
    });
    expect(ok).toBe(true);
  });

  test('rejects an unknown top-level key', () => {
    expect(validate({ titel: 'typo' })).toBe(false);
  });

  test('rejects the removed top-level shiki keys (they moved into the shiki extension entry)', () => {
    expect(validate({ shiki: true })).toBe(false);
    expect(validate({ 'shiki-style': 'github-dark' })).toBe(false);
    expect(validate({ 'shiki-langs': ['grammars/a.json'] })).toBe(false);
    expect(validate({ 'shiki-aliases': { rmd: 'markdown' } })).toBe(false);
    expect(validate({ highlight: 'shiki' })).toBe(false);
    expect(validate({ 'highlight-style': 'github-dark' })).toBe(false);
  });

  test('accepts the shiki extension entry with its options', () => {
    expect(
      validate({
        extensions: [
          {
            name: 'shiki',
            enabled: true,
            options: {
              style: 'github-dark',
              langs: [
                'grammars/a.tmLanguage.json',
                { path: 'grammars/b.json', name: 'b', aliases: ['bee'] },
              ],
              aliases: { rmd: 'markdown' },
            },
          },
        ],
      }),
    ).toBe(true);
  });

  test('accepts the extensions list in every entry form (A47)', () => {
    expect(
      validate({
        extensions: [
          'graphviz',
          './ext/callouts.js',
          { name: 'charts', options: { palette: 'muted' } },
          { src: './ext/local', options: {} },
          { name: 'shiki', enabled: false },
        ],
      }),
    ).toBe(true);
  });

  test('rejects malformed extensions entries (A47)', () => {
    expect(validate({ extensions: 'graphviz' })).toBe(false);
    expect(validate({ extensions: [''] })).toBe(false);
    expect(validate({ extensions: [{}] })).toBe(false);
    expect(validate({ extensions: [{ options: {} }] })).toBe(false);
    // Flat option keys next to `name` are rejected: options live under `options`.
    expect(validate({ extensions: [{ name: 'charts', palette: 'x' }] })).toBe(
      false,
    );
    // `name` and `src` are alternatives.
    expect(validate({ extensions: [{ name: 'a', src: './a.js' }] })).toBe(
      false,
    );
    expect(validate({ extensions: [{ name: 'a', options: 'x' }] })).toBe(false);
  });

  test('rejects a bad dir enum', () => {
    expect(validate({ dir: 'sideways' })).toBe(false);
  });

  test('rejects a bad writing-mode enum', () => {
    expect(validate({ 'writing-mode': 'sideways-rl' })).toBe(false);
  });

  test('accepts fonts: declarations (single src, src list, variable weight)', () => {
    expect(
      validate({
        fonts: [
          { family: 'A', src: 'fonts/a.woff2' },
          {
            family: 'B',
            src: ['b.woff2', 'theme:b2.woff2'],
            weight: '400 900',
            style: 'italic',
            display: 'swap',
          },
          { family: 'C', src: 'c.woff2', weight: 700 },
        ],
      }),
    ).toBe(true);
  });

  test('accepts provider fonts, and rejects mixing provider with src or an unknown provider', () => {
    expect(
      validate({
        fonts: [
          { family: 'Inter', provider: 'google' },
          { family: 'Lora', provider: 'google', weights: [400, 700] },
        ],
      }),
    ).toBe(true);
    expect(
      validate({
        fonts: [{ family: 'Inter', provider: 'google', src: 'a.woff2' }],
      }),
    ).toBe(false);
    expect(validate({ fonts: [{ family: 'Inter', provider: 'adobe' }] })).toBe(
      false,
    );
    expect(
      validate({
        fonts: [{ family: 'Inter', provider: 'google', weights: ['bold'] }],
      }),
    ).toBe(false);
  });

  test('leaves the woff2 check to a build warning, not schema validation (SPEC A31)', () => {
    expect(validate({ fonts: [{ family: 'A', src: 'a.ttf' }] })).toBe(true);
  });

  test('rejects a missing family/src and unknown font keys', () => {
    expect(validate({ fonts: [{ src: 'a.woff2' }] })).toBe(false);
    expect(validate({ fonts: [{ family: 'A' }] })).toBe(false);
    expect(
      validate({
        fonts: [{ family: 'A', src: 'a.woff2', provider: 'google' }],
      }),
    ).toBe(false);
  });

  test('rejects a non-positive autoplay interval', () => {
    expect(validate({ autoplay: 0 })).toBe(false);
  });

  test('rejects a non-positive aspect', () => {
    expect(validate({ aspect: 0 })).toBe(false);
  });

  test('rejects a non-numeric aspect', () => {
    expect(validate({ aspect: '16:9' })).toBe(false);
  });

  test('rejects a non-object style', () => {
    expect(validate({ style: 'accent: red' })).toBe(false);
  });

  test('rejects a non-boolean vocabulary', () => {
    expect(validate({ vocabulary: 'off' })).toBe(false);
  });
});

describe('slide schema', () => {
  const validate = makeAjv().compile(slideSchema);

  test('accepts class as a string', () => {
    expect(validate({ class: 'bold, center' })).toBe(true);
  });

  test('accepts class as a list', () => {
    expect(validate({ class: ['bold', 'center'], variant: 'inverse' })).toBe(
      true,
    );
  });

  test('rejects a numeric variant', () => {
    expect(validate({ variant: 3 })).toBe(false);
  });

  test('accepts a style token map', () => {
    expect(validate({ style: { 'header-color': '#e11d48' } })).toBe(true);
  });

  test('rejects a non-object style', () => {
    expect(validate({ style: 'header-color: red' })).toBe(false);
  });

  test('rejects an unknown key', () => {
    expect(validate({ colour: 'red' })).toBe(false);
  });

  test('accepts a per-slide lang/dir override', () => {
    expect(validate({ lang: 'ja', dir: 'ltr' })).toBe(true);
  });

  test('rejects a bad dir enum', () => {
    expect(validate({ dir: 'sideways' })).toBe(false);
  });

  test('accepts a per-slide writing-mode override', () => {
    expect(validate({ 'writing-mode': 'vertical-lr' })).toBe(true);
  });

  test('rejects a bad writing-mode enum', () => {
    expect(validate({ 'writing-mode': 'sideways-rl' })).toBe(false);
  });
});
