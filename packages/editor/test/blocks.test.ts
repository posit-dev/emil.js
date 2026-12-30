import { blockAnchors, renderMarkdown } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  blockText,
  isBlockLocked,
  isFencedWrapper,
  isSlideHidden,
  isSlideLocked,
  offsetPositionAttrs,
  readCropAttr,
  readFlipAttr,
  readHiddenAttr,
  readLockedAttr,
  readOpacityAttr,
  replaceBlockText,
  readTableSizing,
  resetPositionAttrs,
  setTableSizing,
  setCropAttr,
  setFlipAttr,
  setHiddenAttr,
  setLockedAttr,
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

describe('offsetPositionAttrs', () => {
  test('shifts left/top of a positioned wrapper, keeping the rest', () => {
    const text = '::: {.card left=10 top=20 width=30 height=15}\nHi\n:::';
    expect(offsetPositionAttrs(text, 3, 4)).toBe(
      '::: {.card width=30 height=15 left=13 top=24}\nHi\n:::',
    );
  });

  test('leaves an in-flow block unchanged', () => {
    expect(offsetPositionAttrs('Just text', 3, 4)).toBe('Just text');
    expect(offsetPositionAttrs('::: {.card}\nHi\n:::', 3, 4)).toBe(
      '::: {.card}\nHi\n:::',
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

  test('keeps a table wrapper that still carries col-widths/row-heights (SPEC A48)', () => {
    const table = '| A | B |\n|---|---|\n| 1 | 2 |';
    const source = `::: {left=10 top=5 width=40 height=20 col-widths="70 30" row-heights="40 60"}\n${table}\n:::\n`;
    const [block] = blockAnchors(source);
    expect(resetPositionAttrs(source, block!)).toBe(
      `::: {col-widths="70 30" row-heights="40 60"}\n${table}\n:::\n`,
    );
  });

  test('a drag on a sized table wrapper rewrites position and keeps the sizing (SPEC A48)', () => {
    const table = '| A | B |\n|---|---|\n| 1 | 2 |';
    const wrapped = `::: {col-widths="70 30"}\n${table}\n:::`;
    const moved = setPositionAttrs(wrapped, {
      x: 12,
      y: 8,
      w: 50,
      h: 30,
      r: 0,
    });
    expect(moved.split('\n')[0]).toContain('col-widths="70 30"');
    expect(moved.split('\n')[0]).toContain('left=12');
    expect(moved.split('\n')[0]).toContain('height=30');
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

describe('readLockedAttr / setLockedAttr', () => {
  test('a plain block is unlocked', () => {
    const source = '# Title\n';
    const [block] = blockAnchors(source);
    expect(readLockedAttr(source, block!)).toBe(false);
  });

  test('locking a heading tags its own line, without wrapping it', () => {
    const source = '# Title\n';
    const [block] = blockAnchors(source);
    const locked = setLockedAttr(source, block!, true);
    expect(locked).toBe('# Title {locked=true}\n');
    const [again] = blockAnchors(locked);
    expect(readLockedAttr(locked, again!)).toBe(true);
    expect(setLockedAttr(locked, again!, false)).toBe(source);
  });

  test('locking a multi-line paragraph tags its last line and keeps other attrs', () => {
    const source = 'line one\nline two {.big}\n\nafter\n';
    const [block] = blockAnchors(source);
    const locked = setLockedAttr(source, block!, true);
    expect(locked).toBe('line one\nline two {.big locked=true}\n\nafter\n');
    const [again] = blockAnchors(locked);
    expect(readLockedAttr(locked, again!)).toBe(true);
    expect(setLockedAttr(locked, again!, false)).toBe(source);
  });

  test('locking an image wraps it in a fenced div instead', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    const locked = setLockedAttr(source, block!, true);
    expect(locked).toBe('::: {locked=true}\n![alt](cat.jpg)\n:::\n');
    const [wrapper] = blockAnchors(locked);
    expect(readLockedAttr(locked, wrapper!)).toBe(true);
    expect(setLockedAttr(locked, wrapper!, false)).toBe(source);
  });

  test('locking a list or table wraps it in a fenced div', () => {
    for (const source of ['- a\n- b\n', '| a | b |\n| - | - |\n| 1 | 2 |\n']) {
      const [block] = blockAnchors(source);
      expect(setLockedAttr(source, block!, true)).toBe(
        `::: {locked=true}\n${source}:::\n`,
      );
    }
  });

  test('locking keeps the position tokens on an existing wrapper', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setLockedAttr(source, block!, true)).toBe(
      '::: {left=10 top=5 width=40 height=20 locked=true}\ntext\n:::\n',
    );
  });

  test('unlocking a lock-only wrapper unwraps it entirely', () => {
    const source = '::: {locked=true}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(setLockedAttr(source, block!, false)).toBe('text one\n');
  });

  test('unlocking keeps the rest of the wrapper', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 locked=true}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setLockedAttr(source, block!, false)).toBe(
      '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n',
    );
  });

  test('unlocking a plain block is a no-op', () => {
    const source = '# Title\n';
    const [block] = blockAnchors(source);
    expect(setLockedAttr(source, block!, false)).toBe(source);
  });

  test('a later drag keeps the lock token', () => {
    const source = '::: {locked=true}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    const text = blockText(source, block!);
    expect(setPositionAttrs(text, { x: 1, y: 2, w: 3, h: 4, r: 0 })).toContain(
      'locked=true',
    );
  });
});

describe('readHiddenAttr / setHiddenAttr', () => {
  test('hiding a heading tags its own line, without wrapping it', () => {
    const source = '# Title\n';
    const [block] = blockAnchors(source);
    expect(readHiddenAttr(source, block!)).toBe(false);
    const hidden = setHiddenAttr(source, block!, true);
    expect(hidden).toBe('# Title {hidden=true}\n');
    const [again] = blockAnchors(hidden);
    expect(readHiddenAttr(hidden, again!)).toBe(true);
    expect(setHiddenAttr(hidden, again!, false)).toBe(source);
  });

  test('hiding an image wraps it in a fenced div, and showing it unwraps', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    const hidden = setHiddenAttr(source, block!, true);
    expect(hidden).toBe('::: {hidden=true}\n![alt](cat.jpg)\n:::\n');
    const [wrapper] = blockAnchors(hidden);
    expect(setHiddenAttr(hidden, wrapper!, false)).toBe(source);
  });

  test('hidden and locked are independent on the same block', () => {
    const source = '::: {locked=true}\n![alt](cat.jpg)\n:::\n';
    const [block] = blockAnchors(source);
    const both = setHiddenAttr(source, block!, true);
    expect(both).toBe('::: {locked=true hidden=true}\n![alt](cat.jpg)\n:::\n');
    const [again] = blockAnchors(both);
    expect(readLockedAttr(both, again!)).toBe(true);
    expect(setHiddenAttr(both, again!, false)).toBe(source);
  });

  test('hiding keeps the position tokens on an existing wrapper', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setHiddenAttr(source, block!, true)).toBe(
      '::: {left=10 top=5 width=40 height=20 hidden=true}\ntext\n:::\n',
    );
  });

  test('isSlideHidden reads hidden: true from the slide frontmatter only', () => {
    expect(isSlideHidden({ frontmatter: { hidden: true } })).toBe(true);
    expect(isSlideHidden({ frontmatter: { hidden: false } })).toBe(false);
    expect(isSlideHidden({ frontmatter: null })).toBe(false);
  });
});

describe('isSlideLocked / isBlockLocked', () => {
  test('a slide is locked only by locked: true in its own frontmatter', () => {
    expect(isSlideLocked({ frontmatter: { locked: true } })).toBe(true);
    expect(isSlideLocked({ frontmatter: { locked: false } })).toBe(false);
    expect(isSlideLocked({ frontmatter: null })).toBe(false);
  });

  test('a block is locked by its own lock or by its slide', () => {
    const source = '# Title {locked=true}\n\nbody\n';
    const [heading, body] = blockAnchors(source);
    const slide = { source, frontmatter: null };
    expect(isBlockLocked(slide, heading!)).toBe(true);
    expect(isBlockLocked(slide, body!)).toBe(false);
    expect(
      isBlockLocked({ source, frontmatter: { locked: true } }, body!),
    ).toBe(true);
  });
});

describe('readCropAttr', () => {
  test('is null for a plain (non-fenced) block', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(readCropAttr(source, block!)).toBeNull();
  });

  test('is null for a fenced wrapper with no crop token', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(readCropAttr(source, block!)).toBeNull();
  });

  test('reads a crop token off the wrapper', () => {
    const source = '::: {crop=10,20,30,40}\n![alt](cat.jpg)\n:::\n';
    const [block] = blockAnchors(source);
    expect(readCropAttr(source, block!)).toEqual({
      l: 10,
      t: 20,
      r: 30,
      b: 40,
    });
  });

  test.each(['"25,0,25,0"', '"25, 0, 25, 0"'])(
    'reads crop=%s like core (#607)',
    (value) => {
      const source = `::: {left=10 crop=${value} top=5}\n![alt](cat.jpg)\n:::\n`;
      const [block] = blockAnchors(source);
      expect(renderMarkdown(source, false)).toBe(
        renderMarkdown(source.replace(value, '25,0,25,0'), false),
      );
      expect(readCropAttr(source, block!)).toEqual({
        l: 25,
        t: 0,
        r: 25,
        b: 0,
      });
    },
  );

  test('ignores crop text inside a neighboring attribute', () => {
    const source =
      '::: {title="a crop=1,2,3,4 example" crop="25,0,25,0"}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(readCropAttr(source, block!)).toEqual({ l: 25, t: 0, r: 25, b: 0 });
  });

  test.each([
    "'25,0,25,0'",
    '"25,0,25,0',
    '25,0,25,0"',
    '"25,0,25,0"x',
    '"25,0,bad,0"',
    '"25,,25,0"',
    '"-1,0,25,0"',
    '"50,0,50,0"',
    '"0,60,0,40"',
  ])('rejects malformed crop=%s', (value) => {
    const source = `::: {crop=${value}}\ntext\n:::\n`;
    const block = { anchor: 'b0', startLine: 0, endLine: 2 };
    expect(readCropAttr(source, block)).toBeNull();
  });

  test('is null for a malformed crop token', () => {
    // Built directly (bypassing `blockAnchors`, which validates `crop` itself
    // and would throw on this malformed token) to exercise `readCropAttr`'s
    // own defensive parse -- reachable in practice for a hand-edited or
    // externally generated source that core hasn't validated yet.
    const source = '::: {crop=10,20,30}\n![alt](cat.jpg)\n:::\n';
    const block = { anchor: 'b0', startLine: 0, endLine: 2 };
    expect(readCropAttr(source, block)).toBeNull();
  });
});

describe('setCropAttr', () => {
  test('wraps a plain block in a fenced div carrying just crop', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, { l: 10, t: 0, r: 10, b: 0 })).toBe(
      '::: {crop=10,0,10,0}\n![alt](cat.jpg)\n:::\n',
    );
  });

  test('is a no-op setting null on a plain block', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, null)).toBe(source);
  });

  test('is a no-op setting an all-zero crop box on a plain block', () => {
    const source = '![alt](cat.jpg)\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, { l: 0, t: 0, r: 0, b: 0 })).toBe(
      source,
    );
  });

  test('adds a crop token to an existing wrapper without touching other tokens', () => {
    const source = '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, { l: 5, t: 5, r: 5, b: 5 })).toBe(
      '::: {left=10 top=5 width=40 height=20 crop=5,5,5,5}\ntext\n:::\n',
    );
  });

  test.each(['25,0,25,0"', '"25,0,25,0', '""', 'unknown'])(
    'rejects crop=%s without losing adjacent attributes on clear or replace',
    (value) => {
      const source = `::: {crop=${value} top=5 title="x"}\ntext\n:::\n`;
      const block = { anchor: 'b0', startLine: 0, endLine: 2 };
      expect(readCropAttr(source, block)).toBeNull();
      expect(setCropAttr(source, block, null)).toBe(
        '::: {top=5 title="x"}\ntext\n:::\n',
      );
      const next = setCropAttr(source, block, { l: 1, t: 2, r: 3, b: 4 });
      expect(next).toBe('::: {top=5 title="x" crop=1,2,3,4}\ntext\n:::\n');
      expect(renderMarkdown(next, false)).toContain('--emiljs-pos-crop-sx');
    },
  );

  test.each([
    'title="a crop=1,2,3,4 example',
    'crop=1,2,3,4 title="x',
    'crop="25, 0, 25, 0 top=5 title="x"',
    'crop=25, 0, 25, 0" top=5 title="x"',
    'crop="25,0,25,0 top=5 title=" x"',
  ])('leaves ambiguous attribute boundaries alone: %s', (attrs) => {
    const source = `::: {${attrs}}\ntext\n:::\n`;
    const [block] = blockAnchors(source);
    expect(readCropAttr(source, block!)).toBeNull();
    expect(setCropAttr(source, block!, null)).toBe(source);
    expect(setCropAttr(source, block!, { l: 5, t: 0, r: 5, b: 0 })).toBe(
      source,
    );
  });

  test('finds a bare crop after a tab beside a quoted title', () => {
    const source = '::: {\tcrop=25,0,25,0 title="x"}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(renderMarkdown(source, false)).toContain('--emiljs-pos-crop-sx: 2');
    expect(readCropAttr(source, block!)).toEqual({ l: 25, t: 0, r: 25, b: 0 });
    expect(setCropAttr(source, block!, null)).toBe(
      '::: {title="x"}\ntext\n:::\n',
    );
    expect(setCropAttr(source, block!, { l: 1, t: 2, r: 3, b: 4 })).toBe(
      '::: {title="x" crop=1,2,3,4}\ntext\n:::\n',
    );
  });

  test.each(['hidden=true', 'top=bad', 'crop=1,2,3,4'])(
    'preserves a tab before %s inside a bare title on replace and clear',
    (suffix) => {
      const attrs = `title=x\t${suffix}   .photo`;
      const bare = `::: {${attrs}}  \n![x](a.png)\n:::\n`;
      const source = `::: {crop="25,0,25,0" ${attrs}}  \n![x](a.png)\n:::\n`;
      const [block] = blockAnchors(source);
      expect(readCropAttr(bare, blockAnchors(bare)[0]!)).toBeNull();
      const clear = setCropAttr(source, block!, null);
      expect(clear).toBe(bare);
      expect(renderMarkdown(clear, false)).toBe(renderMarkdown(bare, false));
      const next = setCropAttr(source, block!, { l: 5, t: 0, r: 5, b: 0 });
      expect(next).toContain(attrs);
      expect(renderMarkdown(next, false)).toBe(
        renderMarkdown(source.replace('25,0,25,0', '5,0,5,0'), false),
      );
    },
  );

  test('keeps extra precision only on the axis that would round shut', () => {
    const source = '::: {crop=49.999,1.234,50,2.346}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    const next = setCropAttr(source, block!, readCropAttr(source, block!));
    expect(next).toBe('::: {crop=49.999,1.23,50,2.35}\ntext\n:::\n');
    expect(blockAnchors(next)).toHaveLength(1);
  });

  test('keeps a tab-separated neighbor when clearing a bare crop', () => {
    const source = '::: {crop=25,0,25,0\ttop=5}\ntext\n:::\n';
    const block = { anchor: 'b0', startLine: 0, endLine: 2 };
    expect(readCropAttr(source, block)).toEqual({ l: 25, t: 0, r: 25, b: 0 });
    expect(setCropAttr(source, block, null)).toBe('::: {top=5}\ntext\n:::\n');
  });

  test('replaces or removes a spaced quoted crop as one token', () => {
    const source = '::: {left=10 crop="25, 0, 25, 0" top=5}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, { l: 5, t: 0, r: 5, b: 0 })).toBe(
      '::: {left=10 top=5 crop=5,0,5,0}\ntext\n:::\n',
    );
    expect(setCropAttr(source, block!, null)).toBe(
      '::: {left=10 top=5}\ntext\n:::\n',
    );
  });

  test('replaces an existing crop token rather than duplicating it', () => {
    const source = '::: {crop=10,10,10,10}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, { l: 20, t: 0, r: 0, b: 0 })).toBe(
      '::: {crop=20,0,0,0}\ntext\n:::\n',
    );
  });

  test('setting null removes the token, keeping the rest of the wrapper', () => {
    const source =
      '::: {left=10 top=5 width=40 height=20 crop=10,10,10,10}\ntext\n:::\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, null)).toBe(
      '::: {left=10 top=5 width=40 height=20}\ntext\n:::\n',
    );
  });

  test('setting null on a crop-only wrapper unwraps it entirely', () => {
    const source = '::: {crop=10,10,10,10}\ntext one\n:::\n';
    const [block] = blockAnchors(source);
    expect(setCropAttr(source, block!, null)).toBe('text one\n');
  });

  test('preserves surrounding blocks in the source', () => {
    const source = '# Title\n\n![alt](cat.jpg)\n\nfooter\n';
    const [, block] = blockAnchors(source);
    expect(setCropAttr(source, block!, { l: 10, t: 0, r: 0, b: 0 })).toBe(
      '# Title\n\n::: {crop=10,0,0,0}\n![alt](cat.jpg)\n:::\n\nfooter\n',
    );
  });
});

describe('readTableSizing / setTableSizing (SPEC A48)', () => {
  test('reads both lists off a fence line', () => {
    expect(
      readTableSizing(
        '::: {left=1 col-widths="49 35 16" row-heights="[15, 42, 43]"}',
      ),
    ).toEqual({ cols: [49, 35, 16], rows: [15, 42, 43] });
  });

  test('ignores auto, false and malformed values', () => {
    expect(readTableSizing('::: {col-widths="auto"}')).toEqual({});
    expect(readTableSizing('::: {col-widths="a b"}')).toEqual({});
    expect(readTableSizing('::: {.panes}')).toEqual({});
  });

  test('rewrites a list in place and keeps every other token', () => {
    expect(
      setTableSizing('::: {left=1 col-widths="50 50" top=2}', {
        cols: [40, 20, 40],
      }),
    ).toBe('::: {left=1 col-widths="40 20 40" top=2}');
  });

  test('replaces a list written with brackets and commas, as the space form', () => {
    expect(setTableSizing('::: {col-widths="[50, 50]"}', { cols: [100] })).toBe(
      '::: {col-widths="100"}',
    );
  });

  test('leaves an undefined list exactly as authored', () => {
    const line = '::: {col-widths="50 50" row-heights="1 2"}';
    expect(setTableSizing(line, { rows: [1, 1, 1] })).toBe(
      '::: {col-widths="50 50" row-heights="1 1 1"}',
    );
    expect(setTableSizing(line, {})).toBe(line);
  });
});
