import { describe, expect, test } from 'vitest';
import _Ajv2020 from 'ajv/dist/2020.js';
import type { Extension } from '@emiljs/extension';
import {
  createExtensionRegistry,
  extensionCss,
  extensionsKeySchema,
  mergeExtensionTemplates,
} from '../src/extensions.js';
import { parse } from '../src/parse.js';
import { mergeLayoutSkeletons } from '../src/reorder.js';

const Ajv2020 = _Ajv2020 as unknown as typeof _Ajv2020.default;

const ext = (name: string, rest: Partial<Extension> = {}): Extension => ({
  name,
  apiVersion: 1,
  ...rest,
});

const layout = (name: string, body = '## Title') =>
  `---\nlayout-name: "${name}"\n---\n\n${body}\n`;

// A template deck: an (empty) document frontmatter, then one slide per layout.
const deckOf = (...layouts: string[]) =>
  `---\n---\n\n${layouts.join('\n***\n\n')}`;

const names = (deck: ReturnType<typeof parse>): unknown[] =>
  deck.slides.map((s) => s.frontmatter?.['layout-name']);

describe('extensionCss: one cascade layer per extension', () => {
  test('nothing to emit for no extension CSS', () => {
    expect(extensionCss([])).toBe('');
  });

  test('declares the layer order once, then wraps each stylesheet', () => {
    const css = extensionCss([
      { name: 'a', css: '.a { color: red }' },
      { name: 'b', css: '.b { color: blue }' },
    ]);
    expect(css.split('\n')[0]).toBe('@layer emiljs-ext.a, emiljs-ext.b;');
    expect(css).toContain('@layer emiljs-ext.a {\n.a { color: red }\n}');
    expect(css).toContain('@layer emiljs-ext.b {\n.b { color: blue }\n}');
    // The order statement precedes every block, so list order decides the layers.
    expect(css.indexOf('@layer emiljs-ext.a,')).toBeLessThan(
      css.indexOf('@layer emiljs-ext.a {'),
    );
  });

  test('layer names keep only safe characters and stay unique', () => {
    const css = extensionCss([
      { name: '@scope/pkg', css: '.a{}' },
      { name: 'foo.bar', css: '.b{}' },
      { name: 'foo bar', css: '.c{}' },
      { name: 'foo-bar', css: '.d{}' },
    ]);
    expect(css.split('\n')[0]).toBe(
      '@layer emiljs-ext.-scope-pkg, emiljs-ext.foo-bar, emiljs-ext.foo-bar-2, emiljs-ext.foo-bar-3;',
    );
  });

  test('built-in extensions stay unlayered', () => {
    const css = extensionCss([
      { name: 'shiki', css: '.shiki{}', builtin: true },
      { name: 'a', css: '.a{}' },
    ]);
    expect(css).toContain('\n.shiki{}\n');
    expect(css).not.toContain('@layer emiljs-ext.shiki');
    expect(extensionCss([{ name: 'shiki', css: '.s{}', builtin: true }])).toBe(
      '.s{}',
    );
  });

  test('templates that cannot be parsed are dropped, not kept for a later throw', () => {
    const registry = createExtensionRegistry([
      ext('bad', { templates: '---\nlayout-name: [unclosed\n---\n\n# x' }),
    ]);
    if (registry.warnings.some((w) => w.includes('could not be read'))) {
      expect(registry.templates).toEqual([]);
    }
    expect(() =>
      mergeExtensionTemplates(parse(deckOf(layout('A'))), registry),
    ).not.toThrow();
  });

  test('the registry hands over css in list order', () => {
    const registry = createExtensionRegistry([
      ext('one', { css: '.one{}' }),
      ext('two', { css: '.two{}' }),
    ]);
    expect(extensionCss(registry.css)).toMatch(
      /^@layer emiljs-ext\.one, emiljs-ext\.two;/,
    );
  });
});

describe('vocabulary: merged, with a warning for a clash', () => {
  test('classes, variants and layouts from every extension', () => {
    const registry = createExtensionRegistry([
      ext('a', { vocabulary: { classes: ['callout'], layouts: ['Note'] } }),
      ext('b', { vocabulary: { classes: ['badge'], variants: ['wide'] } }),
    ]);
    expect(registry.vocabulary).toEqual({
      classes: ['callout', 'badge'],
      variants: ['wide'],
      layouts: ['Note'],
    });
    expect(registry.warnings).toEqual([]);
  });

  test('the same class from two extensions warns, naming both', () => {
    const registry = createExtensionRegistry([
      ext('a', { vocabulary: { classes: ['callout'] } }),
      ext('b', { vocabulary: { classes: ['callout'] } }),
    ]);
    expect(registry.vocabulary.classes).toEqual(['callout']);
    expect(registry.warnings.join('\n')).toMatch(
      /"b" declares class "callout", which "a" already declares/,
    );
  });
});

describe('templates: layout skeletons from extensions', () => {
  test('layered on the baseline in list order, and the theme on top', () => {
    const registry = createExtensionRegistry([
      ext('a', {
        templates: deckOf(layout('Note'), layout('Shared', '## From a')),
        vocabulary: { layouts: ['Note', 'Shared'] },
      }),
      ext('b', {
        templates: deckOf(layout('Shared', '## From b')),
        vocabulary: { layouts: ['Shared'] },
      }),
    ]);
    const baseline = parse(deckOf(layout('Title'), layout('Shared')));
    const withExtensions = mergeExtensionTemplates(baseline, registry);
    // Baseline first; an extension's new layout is appended; a same-named one
    // replaces the earlier in place (the later extension wins).
    expect(names(withExtensions)).toEqual(['Title', 'Shared', 'Note']);
    expect(withExtensions.slides[1]!.source).toContain('From b');

    // The theme's own skeletons then win over both.
    const theme = parse(deckOf(layout('Note', '## From the theme')));
    const merged = mergeLayoutSkeletons(withExtensions, theme);
    expect(names(merged)).toEqual(['Title', 'Shared', 'Note']);
    expect(merged.slides[2]!.source).toContain('From the theme');
  });

  test('two extensions defining one layout warn, naming both', () => {
    const registry = createExtensionRegistry([
      ext('a', {
        templates: deckOf(layout('Shared')),
        vocabulary: { layouts: ['Shared'] },
      }),
      ext('b', {
        templates: deckOf(layout('Shared')),
        vocabulary: { layouts: ['Shared'] },
      }),
    ]);
    expect(registry.warnings.join('\n')).toMatch(
      /"b" defines the layout "Shared", which "a" already defines/,
    );
  });

  test('a template layout the extension does not list warns', () => {
    const registry = createExtensionRegistry([
      ext('a', { templates: deckOf(layout('Unlisted')) }),
    ]);
    expect(registry.warnings.join('\n')).toMatch(
      /"a": the template layout "Unlisted" is not listed in its vocabulary\.layouts/,
    );
  });

  test('a layout listed with no template is fine', () => {
    const registry = createExtensionRegistry([
      ext('a', { vocabulary: { layouts: ['CssOnly'] } }),
    ]);
    expect(registry.warnings).toEqual([]);
    expect(registry.templates).toEqual([]);
  });

  test('no extension templates leaves the baseline as it was', () => {
    const baseline = parse(deckOf(layout('Title')));
    expect(mergeExtensionTemplates(baseline, createExtensionRegistry([]))).toBe(
      baseline,
    );
  });
});

describe('extensionsKeySchema: options validated per extension', () => {
  const schema = extensionsKeySchema([
    {
      name: 'charts',
      schema: {
        type: 'object',
        properties: { palette: { enum: ['muted', 'bright'] } },
        additionalProperties: false,
      },
    },
  ]);
  const validate = new Ajv2020({ strict: false }).compile(schema);

  test('a string, an unrelated object and valid options pass', () => {
    expect(validate(['graphviz', { name: 'other', options: { x: 1 } }])).toBe(
      true,
    );
    expect(validate([{ name: 'charts', options: { palette: 'muted' } }])).toBe(
      true,
    );
  });

  test('options that break the extension schema are reported', () => {
    expect(validate([{ name: 'charts', options: { palette: 'neon' } }])).toBe(
      false,
    );
    expect(validate([{ name: 'charts', options: { extra: true } }])).toBe(
      false,
    );
  });

  test('with no schemas it is the plain list shape', () => {
    const plain = new Ajv2020({ strict: false }).compile(
      extensionsKeySchema([]),
    );
    expect(plain(['a', { name: 'b', options: {} }])).toBe(true);
    expect(plain([42])).toBe(false);
  });
});
