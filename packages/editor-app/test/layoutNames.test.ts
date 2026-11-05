import { describe, expect, test } from 'vitest';
import { parse } from '@emiljs/core';
import {
  layoutNameOf,
  layoutNameProblem,
  layoutNames,
  uniqueLayoutName,
} from '../src/layoutNames.js';

describe('layoutNameProblem', () => {
  test('rejects an empty or blank name', () => {
    expect(layoutNameProblem('', [])).toBe('empty');
    expect(layoutNameProblem('   ', ['A'])).toBe('empty');
  });

  test('rejects a name another layout has, ignoring case and padding', () => {
    expect(layoutNameProblem('two content', ['Two Content'])).toBe('duplicate');
    expect(layoutNameProblem(' Title ', ['Title'])).toBe('duplicate');
  });

  test('accepts a free name', () => {
    expect(layoutNameProblem('Agenda', ['Title', 'Quote'])).toBeNull();
  });
});

describe('uniqueLayoutName', () => {
  test('keeps a free name and numbers a taken one', () => {
    expect(uniqueLayoutName('Title', ['Quote'])).toBe('Title');
    expect(uniqueLayoutName('Title', ['Title'])).toBe('Title 2');
    expect(uniqueLayoutName('Title', ['Title', 'Title 2'])).toBe('Title 3');
  });

  test('falls back to "Layout" for an empty base', () => {
    expect(uniqueLayoutName('  ', [])).toBe('Layout');
  });
});

describe('layoutNames / layoutNameOf', () => {
  test('reads names from slide frontmatter and skips unnamed slides', () => {
    const deck = parse(
      '---\n---\n\n---\nlayout-name: "A"\n---\n\n# a\n\n***\n\n# unnamed\n\n***\n\n---\nlayout-name: "B"\n---\n\n# b\n',
    );
    expect(layoutNames(deck.slides)).toEqual(['A', 'B']);
    expect(layoutNameOf(deck.slides[1]!)).toBeUndefined();
  });
});
