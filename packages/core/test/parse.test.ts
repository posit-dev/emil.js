import { loadFixtures } from '@emiljs/contract/fixtures';
import { describe, expect, test } from 'vitest';
import { parse } from '../src/parse.js';
import { serialize } from '../src/serialize.js';

describe('parse', () => {
  test('assigns positional ids and resolves per-slide config', () => {
    const deck = parse(
      `# One\n\n***\n\n---\nclass: center, bold\nvariant: inverse\n---\n\n# Two\n`,
    );
    expect(deck.slides.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(deck.slides[1]!.config.class).toEqual(['center', 'bold']);
    expect(deck.slides[1]!.config.variant).toBe('inverse');
  });

  test('applies the document defaults cascade', () => {
    const deck = parse(
      `---\ndefaults:\n  class: base\n  variant: light\n---\n\n# One\n\n***\n\n---\nvariant: inverse\n---\n\n# Two\n`,
    );
    expect(deck.slides[0]!.config.class).toEqual(['base']);
    expect(deck.slides[0]!.config.variant).toBe('light');
    expect(deck.slides[1]!.config.variant).toBe('inverse'); // overridden
  });

  test('rejects invalid frontmatter', () => {
    expect(() => parse(`---\ndir: sideways\n---\n\n# x\n`)).toThrow(
      /document frontmatter/,
    );
    expect(() => parse(`# a\n\n***\n\n---\ncolour: red\n---\n\n# b\n`)).toThrow(
      /slide 2/,
    );
  });
});

describe('serialize round-trips', () => {
  test.each(loadFixtures())(
    '$name: serialize(parse(x)) is idempotent',
    (fx) => {
      const once = serialize(parse(fx.input));
      const twice = serialize(parse(once));
      expect(twice).toBe(once);
    },
  );
});
