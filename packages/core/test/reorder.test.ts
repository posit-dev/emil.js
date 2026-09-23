import { describe, expect, test } from 'vitest';
import { parse } from '../src/parse.js';
import { mapIndexAfterMove, moveSlide } from '../src/reorder.js';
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
