import { blockAnchors } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  blockText,
  replaceBlockText,
  setPositionAttrs,
} from '../src/blocks.js';

describe('blockText', () => {
  test('extracts a single-line block', () => {
    const source = '# Title\n\ntext one\n';
    const [heading] = blockAnchors(source);
    expect(blockText(source, heading!)).toBe('# Title');
  });

  test('extracts a multi-line block verbatim', () => {
    const source = '- a\n- b\n';
    const [list] = blockAnchors(source);
    expect(blockText(source, list!)).toBe('- a\n- b');
  });
});

describe('replaceBlockText', () => {
  test('replaces one block, leaving the rest of the source untouched', () => {
    const source = '# Title\n\ntext one\n';
    const [heading, paragraph] = blockAnchors(source);
    const next = replaceBlockText(source, paragraph!, 'edited text');
    expect(next).toBe('# Title\n\nedited text\n');
    // The other block's text is unaffected.
    expect(blockText(next, heading!)).toBe('# Title');
  });

  test('a replacement with a different line count still splices correctly', () => {
    const source = '# Title\n\ntext one\n\ntext two\n';
    const [, first] = blockAnchors(source);
    const next = replaceBlockText(source, first!, 'line one\nline two');
    expect(next).toBe('# Title\n\nline one\nline two\n\ntext two\n');
    // A block after the edited one shifts position; re-deriving anchors from
    // the new source (as parse/editSlide's consumers do) finds it correctly.
    const [, , thirdAfter] = blockAnchors(next);
    expect(blockText(next, thirdAfter!)).toBe('text two');
  });
});

describe('setPositionAttrs', () => {
  const box = { x: 10, y: 5, w: 40, h: 20 };

  test('appends a new {...} block to a single-line block', () => {
    expect(setPositionAttrs('# Title', box)).toBe(
      '# Title {left=10 top=5 width=40 height=20}',
    );
  });

  test('merges into an existing {...} block, keeping other attrs', () => {
    expect(setPositionAttrs('# Title {.style-me}', box)).toBe(
      '# Title {.style-me left=10 top=5 width=40 height=20}',
    );
  });

  test('replaces stale position tokens rather than duplicating them', () => {
    const text = '# Title {left=1 top=2 width=3 height=4 .kept}';
    expect(setPositionAttrs(text, box)).toBe(
      '# Title {.kept left=10 top=5 width=40 height=20}',
    );
  });

  test('a fenced div (issue #117) gets its attrs on the opening fence line, not the closing one', () => {
    const text = '::: {.panes}\ntext\n:::';
    expect(setPositionAttrs(text, box)).toBe(
      '::: {.panes left=10 top=5 width=40 height=20}\ntext\n:::',
    );
  });

  test('a bare fenced div with no existing attribute block still gets attrs on the opening line', () => {
    const text = ':::\ntext\n:::';
    const expected = ':::' + ' {left=10 top=5 width=40 height=20}\ntext\n:::';
    expect(setPositionAttrs(text, box)).toBe(expected);
  });

  test('the closing fence line is left untouched, so the div still closes', () => {
    const text = '::: {.panes}\ntext\n:::';
    const next = setPositionAttrs(text, box);
    expect(next.split('\n').at(-1)).toBe(':::');
  });
});
