import { describe, expect, test } from 'vitest';
import { parse } from '../src/parse.js';
import { moveSlide } from '../src/reorder.js';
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

  test('assigns a uid (SPEC A15) to slides that lack one, preserving an existing uid', () => {
    const deck = parse(
      `---\n---\n\n---\nuid: ufirst\n---\n\n# One\n\n***\n\n# Two\n\n***\n\n# Three\n`,
    );
    const next = moveSlide(deck, 0, 2);

    // Every slide now has a uid.
    expect(next.slides.every((s) => typeof s.uid === 'string')).toBe(true);
    // The pre-existing uid is preserved verbatim and travels with its slide.
    const moved = next.slides.find((s) => s.source.trim() === '# One');
    expect(moved!.uid).toBe('ufirst');
  });

  test('uid survives a serialize/parse round-trip after a reorder', () => {
    const deck = parse(`# One\n\n***\n\n# Two\n`);
    const moved = moveSlide(deck, 0, 1);
    const reparsed = parse(serialize(moved));

    expect(reparsed.slides.map((s) => s.source.trim())).toEqual([
      '# Two',
      '# One',
    ]);
    const uids = moved.slides.map((s) => s.uid);
    expect(reparsed.slides.map((s) => s.uid)).toEqual(uids);
    // Positional ids reflect the new order, independent of uid.
    expect(reparsed.slides.map((s) => s.id)).toEqual(['s1', 's2']);
  });
});
