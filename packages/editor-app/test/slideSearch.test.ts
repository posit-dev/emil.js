import { describe, expect, test } from 'vitest';
import {
  highlightParts,
  searchSlides,
  slideTitle,
  trimSnippet,
} from '../src/slideSearch.js';

const slides = [
  { source: '# Welcome\n\nHello **world**' },
  { source: '## Pricing {.big}\n\n- Free tier\n- Team plan' },
  { source: 'Just a line\n\nmore text about pricing' },
  { source: '::: columns\n:::\n' },
];

describe('slideTitle', () => {
  test('uses the first heading, stripped of markers and attributes', () => {
    expect(slideTitle(slides[1]!.source)).toBe('Pricing');
  });
  test('falls back to the first line of text, then Untitled', () => {
    expect(slideTitle(slides[2]!.source)).toBe('Just a line');
    expect(slideTitle(slides[3]!.source)).toBe('Untitled');
  });
});

describe('searchSlides', () => {
  test('an empty query lists every slide in order', () => {
    expect(searchSlides(slides, '').map((h) => h.index)).toEqual([0, 1, 2, 3]);
  });
  test('a number matches the slide number', () => {
    expect(searchSlides(slides, '2')[0]!.index).toBe(1);
  });
  test('title matches rank above body-only matches', () => {
    const hits = searchSlides(slides, 'pricing');
    expect(hits.map((h) => h.index)).toEqual([1, 2]);
    expect(hits[1]!.snippet).toBe('more text about pricing');
  });
  test('every term must match, in any order', () => {
    expect(searchSlides(slides, 'tier free').map((h) => h.index)).toEqual([1]);
    expect(searchSlides(slides, 'tier nothing')).toEqual([]);
  });
  test('is case-insensitive', () => {
    expect(searchSlides(slides, 'WELCOME')[0]!.index).toBe(0);
  });
});

describe('highlightParts', () => {
  test('splits around every term occurrence', () => {
    expect(highlightParts('Free tier', ['tier'])).toEqual([
      ['Free ', false],
      ['tier', true],
    ]);
  });
  test('no terms is one plain part', () => {
    expect(highlightParts('abc', [])).toEqual([['abc', false]]);
  });
});

describe('trimSnippet', () => {
  test('windows a long line around the match', () => {
    const text = `${'a'.repeat(50)} needle ${'b'.repeat(50)}`;
    const out = trimSnippet(text, ['needle']);
    expect(out).toContain('needle');
    expect(out.startsWith('…')).toBe(true);
    expect(out.endsWith('…')).toBe(true);
  });
});
