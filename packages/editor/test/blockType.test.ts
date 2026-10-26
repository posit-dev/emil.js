import { describe, expect, it } from 'vitest';
import { blockTypeOfTag, convertBlockType } from '../src/blockType.js';

describe('blockTypeOfTag', () => {
  it('maps convertible tags and rejects the rest', () => {
    expect(blockTypeOfTag('P')).toBe('paragraph');
    expect(blockTypeOfTag('H3')).toBe('h3');
    expect(blockTypeOfTag('BLOCKQUOTE')).toBe('blockquote');
    expect(blockTypeOfTag('UL')).toBeNull();
    expect(blockTypeOfTag('PRE')).toBeNull();
  });
});

describe('convertBlockType', () => {
  it('turns a paragraph into a heading', () => {
    expect(convertBlockType('Hello **world**', 'h2')).toBe(
      '## Hello **world**',
    );
  });

  it('changes a heading level and back to a paragraph', () => {
    expect(convertBlockType('# Title', 'h3')).toBe('### Title');
    expect(convertBlockType('### Title', 'paragraph')).toBe('Title');
  });

  it('turns a paragraph into a blockquote and back', () => {
    expect(convertBlockType('Wise words', 'blockquote')).toBe('> Wise words');
    expect(convertBlockType('> Wise words', 'paragraph')).toBe('Wise words');
  });

  it('carries the trailing attribute block over', () => {
    expect(
      convertBlockType('# Title {style="text-align: center"}', 'paragraph'),
    ).toBe('Title {style="text-align: center"}');
    expect(convertBlockType('Hi {.big}', 'h1')).toBe('# Hi {.big}');
    expect(convertBlockType('Hi {.big}', 'blockquote')).toBe('> Hi {.big}');
  });

  it('splits a multi-line block into one heading per line, each keeping the attributes', () => {
    expect(convertBlockType('one  \ntwo {.x}', 'h2')).toBe(
      '## one {.x}\n\n## two {.x}',
    );
    expect(convertBlockType('> a\n>\n> b', 'h1')).toBe('# a\n\n# b');
  });

  it('keeps the lines of a multi-line block as one paragraph or quote', () => {
    expect(convertBlockType('one  \ntwo', 'blockquote')).toBe('> one  \n> two');
    expect(convertBlockType('> one\n> two', 'paragraph')).toBe('one\ntwo');
  });

  it('leaves lists, code fences and tables untouched', () => {
    for (const md of [
      '- a\n- b',
      '1. a\n2. b',
      '```\ncode\n```',
      '| a |\n| - |',
    ]) {
      expect(convertBlockType(md, 'h1')).toBe(md);
    }
  });
});
