import { describe, expect, test } from 'vitest';
import { parse } from '../src/parse.js';
import {
  duplicateSlide,
  insertBlock,
  insertSlideAfter,
  mapIndexAfterMove,
  mergeLayoutSkeletons,
  moveBlock,
  moveSlide,
  removeBlock,
  removeSlide,
} from '../src/reorder.js';
import { serialize } from '../src/serialize.js';

describe('moveSlide', () => {
  test('moves a slide forward, reordering everything in between', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n\n***\n\n# Three\n`);
    const next = moveSlide(deck, 0, 2);
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# Two',
      '# Three',
      '# One',
    ]);
  });

  test('moves a slide backward', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n\n***\n\n# Three\n`);
    const next = moveSlide(deck, 2, 0);
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# Three',
      '# One',
      '# Two',
    ]);
  });

  test('is a no-op for equal, negative, or out-of-range indices', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    expect(moveSlide(deck, 0, 0)).toBe(deck);
    expect(moveSlide(deck, -1, 1)).toBe(deck);
    expect(moveSlide(deck, 0, 5)).toBe(deck);
  });

  test('a reorder does not write any frontmatter into slides that had none', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n\n***\n\n# Three\n`);
    const next = moveSlide(deck, 0, 2);
    expect(next.slides.every((s) => s.frontmatter === null)).toBe(true);

    const reparsed = parse(serialize(next));
    expect(serialize(reparsed)).toBe(serialize(next));
  });
});

describe('insertSlideAfter (issue #271)', () => {
  test('inserts a new slide immediately after the given index', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    const next = insertSlideAfter(
      deck,
      0,
      { 'layout-name': 'Content' },
      '## New\n',
    );
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '## New',
      '# Two',
    ]);
  });

  test('inserting at the last index appends at the end', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    const next = insertSlideAfter(deck, 1, null, '# Three\n');
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '# Two',
      '# Three',
    ]);
  });

  test('is a no-op for negative or out-of-range indices', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    expect(insertSlideAfter(deck, -1, null, '# X\n')).toBe(deck);
    expect(insertSlideAfter(deck, 2, null, '# X\n')).toBe(deck);
  });

  test('round-trips through serialize/parse into a fully valid deck (fresh ids, cascaded config)', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    const draft = insertSlideAfter(deck, 0, { variant: 'section' }, '# New\n');
    const next = parse(serialize(draft));
    expect(next.slides.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(next.slides[1]!.config.variant).toEqual(['section']);
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '# New',
      '# Two',
    ]);
  });
});

describe('removeSlide (issue #126)', () => {
  test('removes the slide at the index', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n\n***\n\n# Three\n`);
    const next = removeSlide(deck, 1);
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '# Three',
    ]);
  });

  test('is a no-op for out-of-range indices and for the only slide', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    expect(removeSlide(deck, -1)).toBe(deck);
    expect(removeSlide(deck, 2)).toBe(deck);
    const single = parse(`# One\n`);
    expect(removeSlide(single, 0)).toBe(single);
  });

  test('yields a clean source diff: only the removed block disappears', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n\n***\n\n# Three\n`);
    expect(serialize(removeSlide(deck, 1))).toBe(`# One\n\n***\n\n# Three\n`);
  });
});

describe('duplicateSlide (issue #126)', () => {
  test('inserts a copy immediately after the original, keeping frontmatter', () => {
    const deck = parse(
      `# One\n\n***\n\n---\nvariant: section\n---\n\n# Two\n\n***\n\n# Three\n`,
    );
    const draft = duplicateSlide(deck, 1);
    expect(draft.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '# Two',
      '# Two',
      '# Three',
    ]);
    const next = parse(serialize(draft));
    expect(next.slides.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(next.slides[2]!.config.variant).toEqual(['section']);
  });

  test('does not share the frontmatter object with the original', () => {
    const deck = parse(
      `# Zero\n\n***\n\n---\nvariant: section\n---\n\n# One\n`,
    );
    const next = duplicateSlide(deck, 1);
    expect(next.slides[2]!.frontmatter).toEqual(next.slides[1]!.frontmatter);
    expect(next.slides[2]!.frontmatter).not.toBe(next.slides[1]!.frontmatter);
  });

  test('is a no-op for out-of-range indices', () => {
    const deck = parse(`# One\n`);
    expect(duplicateSlide(deck, -1)).toBe(deck);
    expect(duplicateSlide(deck, 1)).toBe(deck);
  });
});

describe('inserting a blank slide', () => {
  test('an empty-source slide survives a serialize/parse round-trip', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    const next = parse(serialize(insertSlideAfter(deck, 0, null, '')));
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '',
      '# Two',
    ]);
  });
});

describe('mergeLayoutSkeletons (issue #279)', () => {
  const base = parse(
    `---\n---\n\n---\nlayout-name: "Title"\n---\n\n# Base title\n\n***\n\n---\nlayout-name: "Content"\n---\n\n## Base content\n`,
  );

  test('keeps every base skeleton when overrides defines none of the same names', () => {
    const overrides = parse(`---\n---\n\n---\nlayout-name: "Blank"\n---\n\n`);
    const merged = mergeLayoutSkeletons(base, overrides);
    expect(merged.slides.map((s) => s.frontmatter?.['layout-name'])).toEqual([
      'Title',
      'Content',
      'Blank',
    ]);
  });

  test('a same-named override replaces the base skeleton in place', () => {
    const overrides = parse(
      `---\n---\n\n---\nlayout-name: "Content"\n---\n\n## Themed content\n`,
    );
    const merged = mergeLayoutSkeletons(base, overrides);
    expect(merged.slides.map((s) => s.frontmatter?.['layout-name'])).toEqual([
      'Title',
      'Content',
    ]);
    expect(merged.slides[1]!.source.trim()).toBe('## Themed content');
  });

  test('drops slides with no layout-name from either deck', () => {
    const overrides = parse(`# Ordinary, unexceptional content\n`);
    const merged = mergeLayoutSkeletons(base, overrides);
    expect(merged.slides).toHaveLength(2);
  });
});

describe('moveBlock', () => {
  const SRC = `# Heading\n\nfirst paragraph\n\nsecond paragraph\n`;

  test('moves a block forward, reordering everything in between', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = moveBlock(slide.source, slide.blocks, 0, 2);
    const reparsed = parse(next).slides[0]!;
    expect(
      reparsed.blocks.map((b) =>
        reparsed.source
          .split('\n')
          .slice(b.startLine, b.endLine)
          .join('\n')
          .trim(),
      ),
    ).toEqual(['first paragraph', 'second paragraph', '# Heading']);
  });

  test('moves a block backward', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = moveBlock(slide.source, slide.blocks, 2, 0);
    const reparsed = parse(next).slides[0]!;
    expect(
      reparsed.blocks.map((b) =>
        reparsed.source
          .split('\n')
          .slice(b.startLine, b.endLine)
          .join('\n')
          .trim(),
      ),
    ).toEqual(['second paragraph', '# Heading', 'first paragraph']);
  });

  test('swaps two adjacent blocks', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = moveBlock(slide.source, slide.blocks, 0, 1);
    const reparsed = parse(next).slides[0]!;
    expect(
      reparsed.blocks.map((b) =>
        reparsed.source
          .split('\n')
          .slice(b.startLine, b.endLine)
          .join('\n')
          .trim(),
      ),
    ).toEqual(['first paragraph', '# Heading', 'second paragraph']);
  });

  test('regression: moving the originally-first block elsewhere still separates it with a blank line', () => {
    // The first block's chunk never carried a leading separator (nothing
    // precedes it originally), so a naive "carry each block's leading gap"
    // splice landed it with none at its new seam. With two plain paragraphs
    // (not headings, which interrupt a paragraph regardless of blank lines)
    // a missing blank line at that seam causes CommonMark lazy continuation
    // to merge it into the preceding paragraph instead of staying separate.
    const threeParas = parse(
      `first paragraph\n\nsecond paragraph\n\nthird paragraph\n`,
    ).slides[0]!;
    const next = moveBlock(threeParas.source, threeParas.blocks, 0, 2);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(3);
    expect(next).toContain(
      'second paragraph\n\nthird paragraph\n\nfirst paragraph',
    );
  });

  test('regression: moving a fenced-div wrapper keeps its inner content and closing fence', () => {
    // A fenced-div block's `endLine` (SPEC A12) covers only its opening
    // fence line -- @emiljs/editor's blocks.ts documents this same
    // convention for replaceBlockText/resetPositionAttrs. Naively slicing
    // `startLine`..`endLine` for the move would leave the wrapper's inner
    // content and matching closing `:::` behind in what looks like ordinary
    // gap territory, and this function discards all inter-block gaps.
    const withAside = parse(
      `## Heading\n\n::: {.aside}\nAn aside paragraph.\n:::\n\nAnother paragraph.\n`,
    ).slides[0]!;
    const next = moveBlock(withAside.source, withAside.blocks, 1, 2);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(3);
    expect(next).toContain(
      'Another paragraph.\n\n::: {.aside}\nAn aside paragraph.\n:::',
    );
  });

  test('regression: moving a block past a fenced div leaves the fence intact', () => {
    const withAside = parse(
      `## Heading\n\n::: {.aside}\nAn aside paragraph.\n:::\n\nAnother paragraph.\n`,
    ).slides[0]!;
    const next = moveBlock(withAside.source, withAside.blocks, 2, 0);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(3);
    expect(next).toContain('::: {.aside}\nAn aside paragraph.\n:::');
  });

  test('is a no-op for equal, negative, or out-of-range indices', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    expect(moveBlock(slide.source, slide.blocks, 0, 0)).toBe(slide.source);
    expect(moveBlock(slide.source, slide.blocks, -1, 1)).toBe(slide.source);
    expect(moveBlock(slide.source, slide.blocks, 0, 5)).toBe(slide.source);
  });

  test('a reparse recomputes fresh, correct anchors and line ranges', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = moveBlock(slide.source, slide.blocks, 0, 2);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks.map((b) => b.anchor)).toEqual(['b0', 'b1', 'b2']);
    // Round-tripping the reparsed result through serialize should be stable.
    const reparsedAgain = parse(serialize(parse(next)));
    expect(serialize(reparsedAgain)).toBe(serialize(parse(next)));
  });
});

describe('insertBlock', () => {
  test('appends to an empty slide, becoming the whole source', () => {
    expect(insertBlock('', [], '## Heading')).toBe('## Heading');
    expect(insertBlock('   \n', [], '## Heading')).toBe('## Heading');
  });

  test('appends after non-block content on an otherwise empty slide', () => {
    const next = insertBlock('<!-- a comment -->\n', [], '## Heading');
    expect(next).toBe('<!-- a comment -->\n\n## Heading');
  });

  test('appends a new last block after a single existing block', () => {
    const slide = parse('# Heading\n').slides[0]!;
    const next = insertBlock(slide.source, slide.blocks, '- Item 1\n- Item 2');
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(2);
    expect(next).toContain('# Heading\n\n- Item 1\n- Item 2');
  });

  test('appends after multiple existing blocks, leaving them untouched', () => {
    const slide = parse(`# Heading\n\nfirst paragraph\n\nsecond paragraph\n`)
      .slides[0]!;
    const next = insertBlock(
      slide.source,
      slide.blocks,
      '| A | B |\n| - | - |',
    );
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(4);
    expect(next).toContain(
      '# Heading\n\nfirst paragraph\n\nsecond paragraph\n\n| A | B |\n| - | - |',
    );
  });

  test('appends past a fenced-div wrapper that is the last block, not inside it', () => {
    const withAside = parse(
      `## Heading\n\n::: {.aside}\nAn aside paragraph.\n:::\n`,
    ).slides[0]!;
    const next = insertBlock(
      withAside.source,
      withAside.blocks,
      '```\ncode\n```',
    );
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(3);
    expect(next).toContain('An aside paragraph.\n:::\n\n```\ncode\n```');
  });

  test('preserves trailing content after the last block', () => {
    const slide = parse('# Heading\n').slides[0]!;
    const withTrailing = `${slide.source.replace(/\n$/, '')}\n\n<!-- trailing -->\n`;
    const next = insertBlock(withTrailing, slide.blocks, 'New paragraph.');
    expect(next).toContain('# Heading\n\nNew paragraph.\n\n<!-- trailing -->');
  });

  test('a reparse recomputes fresh, correct anchors', () => {
    const slide = parse('# Heading\n').slides[0]!;
    const next = insertBlock(slide.source, slide.blocks, 'New paragraph.');
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks.map((b) => b.anchor)).toEqual(['b0', 'b1']);
    const reparsedAgain = parse(serialize(parse(next)));
    expect(serialize(reparsedAgain)).toBe(serialize(parse(next)));
  });
});

describe('removeBlock', () => {
  const SRC = `# Heading\n\nfirst paragraph\n\nsecond paragraph\n`;

  test('removes a middle block, leaving a single blank line between its neighbors', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = removeBlock(slide.source, slide.blocks, 1);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(2);
    expect(next).toContain('# Heading\n\nsecond paragraph');
  });

  test('removes the first block', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = removeBlock(slide.source, slide.blocks, 0);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(2);
    expect(next).toContain('first paragraph\n\nsecond paragraph');
  });

  test('removes the last block', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = removeBlock(slide.source, slide.blocks, 2);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(2);
    expect(next).toContain('# Heading\n\nfirst paragraph');
    expect(next).not.toContain('second paragraph');
  });

  test('removing the only block leaves nothing (aside from preamble/trailing)', () => {
    const slide = parse('# Heading\n').slides[0]!;
    const next = removeBlock(slide.source, slide.blocks, 0);
    expect(parse(next).slides[0]!.blocks).toHaveLength(0);
  });

  test('regression: removing a fenced-div wrapper drops its inner content and closing fence too', () => {
    const withAside = parse(
      `## Heading\n\n::: {.aside}\nAn aside paragraph.\n:::\n\nAnother paragraph.\n`,
    ).slides[0]!;
    const next = removeBlock(withAside.source, withAside.blocks, 1);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks).toHaveLength(2);
    expect(next).not.toContain('aside');
    expect(next).toContain('## Heading\n\nAnother paragraph.');
  });

  test('is a no-op for negative or out-of-range indices', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    expect(removeBlock(slide.source, slide.blocks, -1)).toBe(slide.source);
    expect(removeBlock(slide.source, slide.blocks, 5)).toBe(slide.source);
  });

  test('a reparse recomputes fresh, correct anchors', () => {
    const deck = parse(SRC);
    const slide = deck.slides[0]!;
    const next = removeBlock(slide.source, slide.blocks, 1);
    const reparsed = parse(next).slides[0]!;
    expect(reparsed.blocks.map((b) => b.anchor)).toEqual(['b0', 'b1']);
    const reparsedAgain = parse(serialize(parse(next)));
    expect(serialize(reparsedAgain)).toBe(serialize(parse(next)));
  });
});

describe('mapIndexAfterMove', () => {
  test('the moved slide lands at `to`', () => {
    expect(mapIndexAfterMove(0, 0, 3)).toBe(3);
    expect(mapIndexAfterMove(4, 4, 1)).toBe(1);
  });

  test('slides between `from` and `to` shift by one toward `from`', () => {
    // Moving forward (from < to): everything in (from, to] shifts back one.
    expect(mapIndexAfterMove(1, 0, 3)).toBe(0);
    expect(mapIndexAfterMove(2, 0, 3)).toBe(1);
    expect(mapIndexAfterMove(3, 0, 3)).toBe(2);
    // Moving backward (from > to): everything in [to, from) shifts forward one.
    expect(mapIndexAfterMove(1, 4, 1)).toBe(2);
    expect(mapIndexAfterMove(2, 4, 1)).toBe(3);
    expect(mapIndexAfterMove(3, 4, 1)).toBe(4);
  });

  test('slides outside the affected range are untouched', () => {
    expect(mapIndexAfterMove(4, 0, 2)).toBe(4);
    expect(mapIndexAfterMove(0, 2, 4)).toBe(0);
  });

  test('a no-op move (equal indices) leaves every position unchanged', () => {
    for (let p = 0; p < 5; p++) {
      expect(mapIndexAfterMove(p, 2, 2)).toBe(p);
    }
  });

  test('matches the actual slide order moveSlide produces, for every position', () => {
    const deck = parse(
      `# One\n\n***\n\n# Two\n\n***\n\n# Three\n\n***\n\n# Four\n\n***\n\n# Five\n`,
    );
    const from = 1;
    const to = 3;
    const next = moveSlide(deck, from, to);
    for (let p = 0; p < deck.slides.length; p++) {
      const expectedSource = deck.slides[p]!.source;
      const mapped = mapIndexAfterMove(p, from, to);
      expect(next.slides[mapped]!.source).toBe(expectedSource);
    }
  });
});
