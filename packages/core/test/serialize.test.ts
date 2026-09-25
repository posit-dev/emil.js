import { describe, expect, test } from 'vitest';
import { parse } from '../src/parse.js';
import { getSlideSourceOffsets, serialize } from '../src/serialize.js';

describe('getSlideSourceOffsets', () => {
  test('each offset points at the start of that slide in serialize(deck)', () => {
    const deck = parse(`# One\n\ntext\n\n***\n\n# Two\n\n***\n\n# Three\n`);
    const text = serialize(deck);
    const offsets = getSlideSourceOffsets(deck);

    expect(offsets).toHaveLength(3);
    expect(text.slice(offsets[0])).toMatch(/^# One/);
    expect(text.slice(offsets[1])).toMatch(/^# Two/);
    expect(text.slice(offsets[2])).toMatch(/^# Three/);
  });

  test('accounts for document frontmatter shifting slide 1', () => {
    const deck = parse(`---\ntitle: Deck\n---\n\n# One\n\n***\n\n# Two\n`);
    const text = serialize(deck);
    const offsets = getSlideSourceOffsets(deck);

    expect(text.slice(offsets[0])).toMatch(/^# One/);
    expect(text.slice(offsets[1])).toMatch(/^# Two/);
  });

  test('accounts for slide 1 frontmatter needing a disambiguating empty fence', () => {
    const deck = parse(
      `---\n---\n\n---\nclass: draft\n---\n\n# One\n\n***\n\n# Two\n`,
    );
    const text = serialize(deck);
    const offsets = getSlideSourceOffsets(deck);

    expect(text.slice(offsets[0])).toMatch(/^---\nclass: draft\n---/);
    expect(text.slice(offsets[1])).toMatch(/^# Two/);
  });
});
