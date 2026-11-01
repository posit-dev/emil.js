import { loadFixtures } from '@emiljs/contract/fixtures';
import { describe, expect, test } from 'vitest';
import { parse } from '../src/parse.js';
import { FrontmatterYamlError } from '../src/preparse.js';
import { serialize } from '../src/serialize.js';

describe('parse', () => {
  test('assigns positional ids and resolves per-slide config', () => {
    const deck = parse(
      `# One\n\n***\n\n---\nclass: center, bold\nvariant: inverse\n---\n\n# Two\n`,
    );
    expect(deck.slides.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(deck.slides[1]!.config.class).toEqual(['center', 'bold']);
    expect(deck.slides[1]!.config.variant).toEqual(['inverse']);
  });

  test('normalizes a variant list and a comma/space string, deduping', () => {
    const deck = parse(
      `# Intro\n\n***\n\n---\nvariant: [focus, wide]\n---\n\n# One\n\n***\n\n---\nvariant: "focus focus"\n---\n\n# Two\n`,
    );
    expect(deck.slides[1]!.config.variant).toEqual(['focus', 'wide']);
    expect(deck.slides[2]!.config.variant).toEqual(['focus']);
  });

  test('leaves variant an empty list when unset', () => {
    const deck = parse(`# One\n`);
    expect(deck.slides[0]!.config.variant).toEqual([]);
  });

  test('attaches block anchors (SPEC A12) scoped to each slide', () => {
    const deck = parse(`# One\n\ntext\n\n***\n\n# Two\n`);
    expect(deck.slides[0]!.blocks.map((b) => b.anchor)).toEqual(['b0', 'b1']);
    // Numbering resets per slide, not deck-wide.
    expect(deck.slides[1]!.blocks.map((b) => b.anchor)).toEqual(['b0']);
  });

  test('applies the document defaults cascade', () => {
    const deck = parse(
      `---\ndefaults:\n  class: base\n  variant: light\n---\n\n# One\n\n***\n\n---\nvariant: focus\n---\n\n# Two\n`,
    );
    expect(deck.slides[0]!.config.class).toEqual(['base']);
    expect(deck.slides[0]!.config.variant).toEqual(['light']);
    // variant merges like class: defaults + per-slide, deduped (not override).
    expect(deck.slides[1]!.config.variant).toEqual(['light', 'focus']);
  });

  test('merges style tokens, per-slide winning per key', () => {
    const deck = parse(
      `---\ndefaults:\n  style:\n    accent: red\n    fg: black\n---\n\n---\nstyle:\n  fg: white\n---\n\n# One\n`,
    );
    // accent comes from defaults; fg is overridden per-slide; both keys present.
    expect(deck.slides[0]!.config.style).toEqual({
      accent: 'red',
      fg: 'white',
    });
  });

  test('applies the writing-mode cascade, per-slide overriding defaults (issue #81)', () => {
    const deck = parse(
      `---\ndefaults:\n  writing-mode: vertical-rl\n---\n\n# One\n\n***\n\n---\nwriting-mode: horizontal-tb\n---\n\n# Two\n`,
    );
    expect(deck.slides[0]!.config.writingMode).toBe('vertical-rl');
    expect(deck.slides[1]!.config.writingMode).toBe('horizontal-tb');
  });

  test('parses document-level aspect and style', () => {
    const deck = parse(
      `---\naspect: 1.3333\nstyle:\n  accent: "#3b82f6"\n---\n\n# One\n`,
    );
    expect(deck.frontmatter.aspect).toBe(1.3333);
    expect(deck.frontmatter.style).toEqual({ accent: '#3b82f6' });
  });

  test('rejects invalid frontmatter', () => {
    expect(() => parse(`---\ndir: sideways\n---\n\n# x\n`)).toThrow(
      /document frontmatter/,
    );
    expect(() => parse(`---\nwriting-mode: sideways-rl\n---\n\n# x\n`)).toThrow(
      /document frontmatter/,
    );
    expect(() => parse(`---\naspect: -1\n---\n\n# x\n`)).toThrow(
      /document frontmatter/,
    );
    expect(() => parse(`# a\n\n***\n\n---\ncolour: red\n---\n\n# b\n`)).toThrow(
      /slide 2/,
    );
  });

  test('a removed shiki key says where it moved', () => {
    expect(() => parse(`---\nshiki: true\n---\n\n# x\n`)).toThrow(
      /unknown key "shiki" \(it moved: .*extensions: \[\{ name: shiki, enabled: false \}\]/,
    );
    expect(() => parse(`---\nshiki-style: github-dark\n---\n\n# x\n`)).toThrow(
      /unknown key "shiki-style" \(it moved: use `extensions: \[\{ name: shiki, options: \{ style: \.\.\. \} \}\]`\)/,
    );
    expect(() => parse(`---\nshiki-langs: [a.json]\n---\n\n# x\n`)).toThrow(
      /options: \{ langs:/,
    );
    expect(() => parse(`---\nshiki-aliases: {a: b}\n---\n\n# x\n`)).toThrow(
      /options: \{ aliases:/,
    );
  });

  test('names an unknown key and suggests the nearest known one', () => {
    expect(() => parse(`---\ntitel: Hi\n---\n\n# x\n`)).toThrow(
      /unknown key "titel" \(did you mean "title"\?\)/,
    );
    expect(() =>
      parse(`# a\n\n***\n\n---\nvariat: title\n---\n\n# b\n`),
    ).toThrow(
      /slide 2: \/ has unknown key "variat" \(did you mean "variant"\?\)/,
    );
    // Nothing close: still names the key, with no suggestion.
    expect(() => parse(`---\nzzzzzzzz: 1\n---\n\n# x\n`)).toThrow(
      /unknown key "zzzzzzzz"$/,
    );
  });

  test('reports YAML syntax errors with deck-relative positions', () => {
    const doc = () => parse(`---\ntitle: ok\ntheme: [a\n---\n\n# x\n`);
    expect(doc).toThrow(FrontmatterYamlError);
    expect(doc).toThrow(/line 3, column/);
    // A slide's frontmatter: the bad line is line 8 of the deck.
    expect(() =>
      parse(`# a\n\n***\n\n\n---\nlayout: title\nfoo: "bar\n---\n\n# b\n`),
    ).toThrow(/line 8, column/);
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

  test('slide 1 frontmatter is not swallowed as document frontmatter on re-serialize', () => {
    // Authored with an explicit empty document fence ahead of slide 1's own
    // fence, so the parser attributes each fence correctly.
    const deck = parse(`---\n---\n\n---\nclass: draft\n---\n\n# One\n`);
    expect(deck.frontmatter).toEqual({});
    expect(deck.slides[0]!.config.class).toEqual(['draft']);

    // Without an explicit empty document fence on re-emit, slide 1's leading
    // `---` fence would sit at position zero in the text, which `parse` would
    // then read as document frontmatter instead (the two are otherwise
    // positionally indistinguishable) and reject (`class` is not a valid
    // document key).
    const text = serialize(deck);
    const reparsed = parse(text);
    expect(reparsed.frontmatter).toEqual({});
    expect(reparsed.slides[0]!.config.class).toEqual(['draft']);
    expect(serialize(reparsed)).toBe(text);
  });

  test('an invalid at throws through parse(), not just renderMarkdown (issue #82)', () => {
    expect(() => parse('- First {.step at=abc}\n')).toThrow(
      /non-negative integer/,
    );
  });

  test('attribute syntax round-trips losslessly (issue #82): source is untouched', () => {
    const text =
      '# Header {.style-me #toc-1}\n\nSome text {.caption}\n\n- First {.step at=2}\n';
    const deck = parse(text);
    expect(serialize(deck)).toBe(text);
    expect(serialize(parse(serialize(deck)))).toBe(serialize(deck));
  });
});
