import { blockAnchors } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  blockText,
  isFencedWrapper,
  readFlipAttr,
  readOpacityAttr,
  replaceBlockText,
  resetPositionAttrs,
  setFlipAttr,
  setOpacityAttr,
  setPositionAttrs,
  wrapBlockText,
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

describe('isFencedWrapper / wrapBlockText', () => {
  test('a plain block is not a fenced wrapper', () => {
    const source = '# Title\n\ntext one\n';
    const [heading] = blockAnchors(source);
    expect(isFencedWrapper(source, heading!)).toBe(false);
  });

  test('a position wrapper (#129/SPEC A13) is a fenced wrapper', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(isFencedWrapper(source, block!)).toBe(true);
  });

  test('an author-written fenced div (issue #120) is a fenced wrapper', () => {
    const source = '::: {.panes}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(isFencedWrapper(source, block!)).toBe(true);
  });

  test("wrapBlockText restores the wrapper's opening fence line around edited inner text", () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    const next = replaceBlockText(
      source,
      block!,
      wrapBlockText(source, block!, 'edited text'),
    );
    expect(next).toBe(
      '::: {left=10 top=5 width=40 height=20}\nedited text\n:::\n',
    );
  });

  test('wrapBlockText supports multi-line inner text', () => {
    const source = '::: {.panes}\nold\n:::\n';
    const [block] = blockAnchors(source);
    const next = replaceBlockText(
      source,
      block!,
      wrapBlockText(source, block!, 'line one\nline two'),
    );
    expect(next).toBe('::: {.panes}\nline one\nline two\n:::\n');
  });
});

describe('setPositionAttrs', () => {
  const box = { x: 10, y: 5, w: 40, h: 20, r: 0 };

  test('wraps a single-line block in a fenced div carrying the position, leaving the content untouched', () => {
    expect(setPositionAttrs('# Title', box)).toBe(
      '::: {left=10 top=5 width=40 height=20}\n# Title\n:::',
    );
  });

  test('wraps a multi-line block, leaving its own attribute block untouched', () => {
    const text = '- a\n- b {.kept}';
    expect(setPositionAttrs(text, box)).toBe(
      '::: {left=10 top=5 width=40 height=20}\n- a\n- b {.kept}\n:::',
    );
  });

  test('strips stale position tokens from a legacy directly-positioned block, so it is not positioned twice', () => {
    const text = '# Title {left=1 top=2 width=3 height=4 .kept}';
    expect(setPositionAttrs(text, box)).toBe(
      '::: {left=10 top=5 width=40 height=20}\n# Title {.kept}\n:::',
    );
  });

  test('drops an emptied attribute block entirely, rather than leaving stray braces', () => {
    const text = '# Title {left=1 top=2 width=3 height=4}';
    expect(setPositionAttrs(text, box)).toBe(
      '::: {left=10 top=5 width=40 height=20}\n# Title\n:::',
    );
  });

  test('an already-fenced div (issue #117) is not re-wrapped: its opening line is patched in place', () => {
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

  test('re-dragging an already-positioned fenced div replaces its tokens rather than duplicating them', () => {
    const text = '::: {left=1 top=2 width=3 height=4}\ntext\n:::';
    expect(setPositionAttrs(text, box)).toBe(
      '::: {left=10 top=5 width=40 height=20}\ntext\n:::',
    );
  });

  test("an already-fenced div's closing line is left untouched, so the div still closes", () => {
    const text = '::: {.panes}\ntext\n:::';
    const next = setPositionAttrs(text, box);
    expect(next.split('\n').at(-1)).toBe(':::');
  });

  test('a rotated box (issue #207) also gets a rotate token', () => {
    const rotated = { ...box, r: 45 };
    expect(setPositionAttrs('# Title', rotated)).toBe(
      '::: {left=10 top=5 width=40 height=20 rotate=45}\n# Title\n:::',
    );
  });

  test('an un-rotated box (r: 0) gets no rotate token at all', () => {
    expect(setPositionAttrs('# Title', box)).toBe(
      '::: {left=10 top=5 width=40 height=20}\n# Title\n:::',
    );
  });
});

describe('resetPositionAttrs', () => {
  test('unwraps a position-only wrapper back to the plain block', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(resetPositionAttrs(source, block!)).toBe('text one\n');
  });

  test('strips position tokens but keeps the wrapper when other attrs remain', () => {
    const source = '::: {.panes left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(resetPositionAttrs(source, block!)).toBe(
      '::: {.panes}\ntext\n:::\n',
    );
  });

  test('is a no-op on a plain (non-fenced) block', () => {
    const source = '# Title\n\ntext one\n';
    const [heading] = blockAnchors(source);
    expect(resetPositionAttrs(source, heading!)).toBe(source);
  });

  test('is a no-op on a fenced div with no position tokens', () => {
    const source = '::: {.panes}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(resetPositionAttrs(source, block!)).toBe(source);
  });

  test('preserves surrounding blocks in the source', () => {
    const source =
      '# Title\n\n::: {left=10 top=5 width=40 height=20}\ntext\n:::\n\nfooter\n';
    const [, block] = blockAnchors(source);
    expect(resetPositionAttrs(source, block!)).toBe(
      '# Title\n\ntext\n\nfooter\n',
    );
  });

  test('strips a rotate token along with the rest (issue #207)', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 rotate=45}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(resetPositionAttrs(source, block!)).toBe('text one\n');
  });
});

describe('readOpacityAttr', () => {
  test('is 1 for a plain (non-fenced) block', () => {
    const source = '# Title\n\ntext one\n';
    const [heading] = blockAnchors(source);
    expect(readOpacityAttr(source, heading!)).toBe(1);
  });

  test('is 1 for a fenced wrapper with no opacity token', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(readOpacityAttr(source, block!)).toBe(1);
  });

  test('reads an opacity token off the wrapper', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 opacity=0.5}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(readOpacityAttr(source, block!)).toBe(0.5);
  });
});

describe('setOpacityAttr', () => {
  test('wraps a plain block in a fenced div carrying just opacity', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(setOpacityAttr(source, block!, 0.5)).toBe(
      '::: {opacity=0.5}\n![alt](cat.jpg)\n:::\n',
    );
  });

  test('is a no-op setting full opacity (1) on a plain block', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(setOpacityAttr(source, block!, 1)).toBe(source);
  });

  test('adds an opacity token to an existing wrapper without touching other tokens', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setOpacityAttr(source, block!, 0.5)).toBe(
      '::: {left=10 top=5 width=40 height=20 opacity=0.5}\ntext\n:::\n',
    );
  });

  test('replaces an existing opacity token rather than duplicating it', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 opacity=0.5}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setOpacityAttr(source, block!, 0.2)).toBe(
      '::: {left=10 top=5 width=40 height=20 opacity=0.2}\ntext\n:::\n',
    );
  });

  test('setting full opacity (1) removes the token, keeping the rest of the wrapper', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 opacity=0.5}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setOpacityAttr(source, block!, 1)).toBe(
      '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n',
    );
  });

  test('setting full opacity (1) on an opacity-only wrapper unwraps it entirely', () => {
    const source = '::: {opacity=0.5}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(setOpacityAttr(source, block!, 1)).toBe('text one\n');
  });

  test('preserves surrounding blocks in the source', () => {
    const source = '# Title\n\n![alt](cat.jpg)\n\nfooter\n';
    const [, block] = blockAnchors(source);
    expect(setOpacityAttr(source, block!, 0.5)).toBe(
      '# Title\n\n::: {opacity=0.5}\n![alt](cat.jpg)\n:::\n\nfooter\n',
    );
  });
});

describe('readFlipAttr', () => {
  test("is 'none' for a plain (non-fenced) block", () => {
    const source = '# Title\n\ntext one\n';
    const [heading] = blockAnchors(source);
    expect(readFlipAttr(source, heading!)).toBe('none');
  });

  test("is 'none' for a fenced wrapper with no flip token", () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(readFlipAttr(source, block!)).toBe('none');
  });

  test('reads a flip token off the wrapper', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 flip=both}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(readFlipAttr(source, block!)).toBe('both');
  });
});

describe('setFlipAttr', () => {
  test('wraps a plain block in a fenced div carrying just flip', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(setFlipAttr(source, block!, 'horizontal')).toBe(
      '::: {flip=horizontal}\n![alt](cat.jpg)\n:::\n',
    );
  });

  test("is a no-op setting 'none' on a plain block", () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(setFlipAttr(source, block!, 'none')).toBe(source);
  });

  test('adds a flip token to an existing wrapper without touching other tokens', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setFlipAttr(source, block!, 'vertical')).toBe(
      '::: {left=10 top=5 width=40 height=20 flip=vertical}\ntext\n:::\n',
    );
  });

  test('replaces an existing flip token rather than duplicating it', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 flip=horizontal}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setFlipAttr(source, block!, 'both')).toBe(
      '::: {left=10 top=5 width=40 height=20 flip=both}\ntext\n:::\n',
    );
  });

  test("setting 'none' removes the token, keeping the rest of the wrapper", () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 flip=horizontal}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setFlipAttr(source, block!, 'none')).toBe(
      '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n',
    );
  });

  test("setting 'none' on a flip-only wrapper unwraps it entirely", () => {
    const source = '::: {flip=horizontal}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(setFlipAttr(source, block!, 'none')).toBe('text one\n');
  });

  test('preserves surrounding blocks in the source', () => {
    const source = '# Title\n\n![alt](cat.jpg)\n\nfooter\n';
    const [, block] = blockAnchors(source);
    expect(setFlipAttr(source, block!, 'horizontal')).toBe(
      '# Title\n\n::: {flip=horizontal}\n![alt](cat.jpg)\n:::\n\nfooter\n',
    );
  });
});
