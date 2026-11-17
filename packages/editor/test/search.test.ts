import { blockAnchors } from '@emiljs/core';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FIND_OPTIONS,
  compileQuery,
  findInDeck,
  replaceMatches,
  type FindOptions,
} from '../src/search.js';

function slide(source: string) {
  return { source, blocks: blockAnchors(source) };
}

const opts = (over: Partial<FindOptions> = {}): FindOptions => ({
  ...DEFAULT_FIND_OPTIONS,
  ...over,
});

describe('findInDeck', () => {
  const slides = [
    slide('# Hello world\n\nThe world is big.'),
    slide('::: {.panes}\n\nworld peace\n\n:::'),
  ];

  it('finds matches across slides with their block anchors', () => {
    const found = findInDeck(slides, 'world', opts());
    expect(found.map((m) => [m.slide, m.anchor, m.line, m.start])).toEqual([
      [0, 'b0', 0, 8],
      [0, 'b1', 2, 4],
      [1, expect.any(String), expect.any(Number), 0],
    ]);
  });

  it('is case-insensitive unless asked', () => {
    expect(findInDeck(slides, 'WORLD', opts())).toHaveLength(3);
    expect(findInDeck(slides, 'WORLD', opts({ caseSensitive: true }))).toEqual(
      [],
    );
  });

  it('matches whole words only', () => {
    const s = [slide('cat concatenate cat.')];
    expect(findInDeck(s, 'cat', opts({ wholeWord: true }))).toHaveLength(2);
    expect(findInDeck(s, 'cat', opts())).toHaveLength(3);
  });

  it('treats the query literally unless regex is on', () => {
    const s = [slide('a.b axb')];
    expect(findInDeck(s, 'a.b', opts())).toHaveLength(1);
    expect(findInDeck(s, 'a.b', opts({ regex: true }))).toHaveLength(2);
  });

  it('returns nothing for an empty or invalid query', () => {
    expect(findInDeck(slides, '', opts())).toEqual([]);
    expect(findInDeck(slides, '(', opts({ regex: true }))).toEqual([]);
    expect(compileQuery('(', opts({ regex: true }))).toBeNull();
  });

  it('skips fence lines and trailing attribute blocks', () => {
    const s = [slide('::: {.panes}\n\nsee left\n\n:::\n\nbox {left=10}')];
    expect(findInDeck(s, 'panes', opts())).toEqual([]);
    expect(findInDeck(s, 'left', opts())).toHaveLength(1);
  });

  it('skips inline attribute blocks, such as a bracketed span', () => {
    const s = [slide('a [red]{style="color: red"} word')];
    expect(findInDeck(s, ']{', opts())).toEqual([]);
    expect(findInDeck(s, 'color', opts())).toEqual([]);
    expect(findInDeck(s, 'red', opts()).map((m) => m.start)).toEqual([3]);
    expect(findInDeck(s, 'word', opts()).map((m) => m.start)).toEqual([28]);
  });

  it('skips link, image and span syntax but keeps their text', () => {
    const s = [
      slide('a [site](http://x.io) and [red]{.c} and ![pic](p.png) [1]'),
    ];
    expect(findInDeck(s, ']', opts()).map((m) => m.start)).toEqual([56]);
    expect(findInDeck(s, '[', opts()).map((m) => m.start)).toEqual([54]);
    expect(findInDeck(s, 'http', opts())).toEqual([]);
    expect(findInDeck(s, 'pic', opts())).toEqual([]);
    expect(findInDeck(s, 'site', opts())).toHaveLength(1);
    expect(findInDeck(s, 'red', opts())).toHaveLength(1);
  });

  it('skips heading, quote and list markers', () => {
    const s = [slide('# Title\n\n- item\n\n> quote')];
    expect(findInDeck(s, '#', opts())).toEqual([]);
    expect(findInDeck(s, '-', opts())).toEqual([]);
    expect(findInDeck(s, '>', opts())).toEqual([]);
    expect(findInDeck(s, 'item', opts())).toHaveLength(1);
  });

  it('searches code blocks literally, braces included', () => {
    const s = [slide('```js\nconst o = {a: 1};\n```')];
    expect(findInDeck(s, '{a', opts())).toHaveLength(1);
    expect(findInDeck(s, '```', opts())).toEqual([]);
  });

  it('ignores zero-width regex matches', () => {
    expect(findInDeck([slide('abc')], 'x*', opts({ regex: true }))).toEqual([]);
  });
});

describe('replaceMatches', () => {
  it('replaces every match in a slide without touching the rest', () => {
    const s = slide('# foo bar foo\n\nfoo {left=1}');
    const found = findInDeck([s], 'foo', opts());
    expect(replaceMatches(s.source, found, 'baz', opts())).toBe(
      '# baz bar baz\n\nbaz {left=1}',
    );
  });

  it('replaces a single match', () => {
    const s = slide('foo foo');
    const found = findInDeck([s], 'foo', opts());
    expect(replaceMatches(s.source, [found[1]!], 'x', opts())).toBe('foo x');
  });

  it('expands capture groups in regex mode only', () => {
    const s = slide('john smith');
    const regex = opts({ regex: true });
    const found = findInDeck([s], '(\\w+) (\\w+)', regex);
    expect(replaceMatches(s.source, found, '$2, $1', regex)).toBe(
      'smith, john',
    );
    const literal = findInDeck([s], 'john', opts());
    expect(replaceMatches(s.source, literal, '$1', opts())).toBe('$1 smith');
  });
});

describe('locked elements (issue #556)', () => {
  it('marks matches in a locked block, but still finds them', () => {
    const s = slide('foo {locked=true}\n\nfoo');
    const found = findInDeck([s], 'foo', opts());
    expect(found.map((m) => m.locked)).toEqual([true, false]);
  });

  it('replaceMatches leaves matches in locked blocks alone', () => {
    const s = slide('# foo {locked=true}\n\nfoo');
    const found = findInDeck([s], 'foo', opts());
    expect(replaceMatches(s.source, found, 'bar', opts())).toBe(
      '# foo {locked=true}\n\nbar',
    );
  });

  it('a block inside a fenced wrapper lock is skipped too', () => {
    const s = slide('::: {locked=true}\nfoo\n:::\n\nfoo');
    const found = findInDeck([s], 'foo', opts());
    expect(replaceMatches(s.source, found, 'bar', opts())).toBe(
      '::: {locked=true}\nfoo\n:::\n\nbar',
    );
  });

  it('a locked slide is never rewritten', () => {
    const s = { ...slide('foo\n\nfoo'), frontmatter: { locked: true } };
    const found = findInDeck([s], 'foo', opts());
    expect(found.every((m) => m.locked)).toBe(true);
    expect(replaceMatches(s.source, found, 'bar', opts())).toBe(s.source);
  });
});
