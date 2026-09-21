import { blockAnchors } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { blockText, replaceBlockText } from '../src/blocks.js';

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
