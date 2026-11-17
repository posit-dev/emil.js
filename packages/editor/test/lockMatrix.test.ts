/**
 * The lock matrix (issue #556): every kind of top-level element, locked and
 * hidden through the editor's own source helpers, then re-read through core.
 * Locking must never change how the slide parses (same block count, the locked
 * block still one block), must never leak into the rendered HTML, and unlocking
 * must give back the original bytes.
 */
import { blockAnchors, renderMarkdown } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  readHiddenAttr,
  readLockedAttr,
  setHiddenAttr,
  setLockedAttr,
} from '../src/blocks.js';

const FENCE = '```';

/** One sample per element kind. `text` is exactly one top-level block. */
const SAMPLES: Record<string, string> = {
  'ATX heading': '## A heading',
  'one-line paragraph': 'A plain paragraph.',
  'multi-line paragraph': 'line one\nline two\nline three',
  'paragraph with inline math': 'Inline $x^2$ and more text',
  'paragraph ending in inline math': 'The answer is $x^2$',
  'paragraph with emphasis and link':
    'Some *emphasis*, `code` and [a link](https://example.com)',
  'paragraph starting with a digit': '2024 was a good year',
  'paragraph with a bracketed span': '[small text]{.small} and more',
  'image paragraph': '![alt text](cat.jpg)',
  'figure with caption': '![alt text](cat.jpg)\n\nA caption {.caption}',
  'bullet list': '- one\n- two\n- three',
  'nested list': '- one\n  - nested\n- two',
  'ordered list': '1. one\n2. two',
  'task list': '- [ ] todo\n- [x] done',
  'definition list': 'Term\n: Definition',
  table: '| a | b |\n| - | - |\n| 1 | 2 |',
  blockquote: '> a quote\n> over two lines',
  'code fence': `${FENCE}\nplain code\n${FENCE}`,
  'code fence with language': `${FENCE}js\nconst a = 1;\n${FENCE}`,
  'html fence': '```{=html}\n<p>raw</p>\n\n<p>more</p>\n```',
  'raw html block': '<div class="custom">raw</div>',
  'video html': '<video src="clip.mp4" controls></video>',
  'thematic break': '___',
  'display math, multi-line': '$$\nx = \\frac{-b}{2a}\n$$',
  'display math, one line': '$$x^2$$',
  'display math with label': '$$\nx^2\n$$ {#eq-x}',
  'fenced div': '::: {.aside}\nA side note\n:::',
  'fenced div with position':
    '::: {left=10 top=5 width=40 height=20}\nplaced\n:::',
  columns:
    ':::: {.columns}\n::: {.column}\nleft\n:::\n::: {.column}\nright\n:::\n::::',
  callout: '::: {.callout-note}\nA note\n:::',
  tabset: '::: {.panel-tabset}\n### One\nfirst\n\n### Two\nsecond\n:::',
  'speaker notes': '::: notes\nsay this\n:::',
};

/** A hook that stands in for KaTeX: enough to exercise the hooked render path. */
const hooks = {
  renderMath: (tex: string) => `<math-stub>${tex.trim()}</math-stub>`,
};

/**
 * Neighbours that follow the sample. A `$$` block followed by another `$$`
 * block is the case that exposed #556: a broken closing `$$` pairs with the
 * next block's opening `$$`.
 */
const AFTER: Record<string, string> = {
  paragraph: 'After paragraph',
  'display math': '$$\n\\sum_{k=1}^{n} k\n$$',
};

function slideWith(sample: string, after: string): string {
  return `# Before\n\n${sample}\n\n${after}\n`;
}

/** The visible text of rendered HTML: tags gone, whitespace collapsed. */
function visibleText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CASES = Object.keys(SAMPLES).flatMap((name) =>
  Object.keys(AFTER).map((after) => [name, after] as const),
);

describe.each(CASES)('lock matrix: %s, before %s', (name, afterName) => {
  const sample = SAMPLES[name]!;
  const source = slideWith(sample, AFTER[afterName]!);
  const index = 1;

  test('the sample is exactly one block between its neighbours', () => {
    expect(blockAnchors(source)).toHaveLength(3);
  });

  test('locking keeps the block count and marks only that block', () => {
    const block = blockAnchors(source)[index]!;
    const locked = setLockedAttr(source, block, true);
    const blocks = blockAnchors(locked);
    expect(blocks).toHaveLength(3);
    expect(blocks.map((b) => readLockedAttr(locked, b))).toEqual([
      false,
      true,
      false,
    ]);
  });

  test('the lock never reaches the rendered HTML', () => {
    const block = blockAnchors(source)[index]!;
    const locked = setLockedAttr(source, block, true);
    for (const h of [undefined, hooks]) {
      const html = renderMarkdown(locked, false, null, h);
      expect(html).not.toMatch(/locked/);
      expect((html.match(/data-emiljs-anchor/g) ?? []).length).toBe(3);
    }
  });

  test('locking does not change what the slide shows', () => {
    const block = blockAnchors(source)[index]!;
    const locked = setLockedAttr(source, block, true);
    for (const h of [undefined, hooks]) {
      expect(visibleText(renderMarkdown(locked, false, null, h))).toBe(
        visibleText(renderMarkdown(source, false, null, h)),
      );
    }
  });

  test('unlocking restores the original source', () => {
    const block = blockAnchors(source)[index]!;
    const locked = setLockedAttr(source, block, true);
    const again = blockAnchors(locked)[index]!;
    expect(setLockedAttr(locked, again, false)).toBe(source);
  });

  test('locking twice is the same as locking once', () => {
    const block = blockAnchors(source)[index]!;
    const once = setLockedAttr(source, block, true);
    const twice = setLockedAttr(once, blockAnchors(once)[index]!, true);
    expect(twice).toBe(once);
  });

  test('lock and hidden are independent and both survive', () => {
    const block = blockAnchors(source)[index]!;
    const locked = setLockedAttr(source, block, true);
    const both = setHiddenAttr(locked, blockAnchors(locked)[index]!, true);
    const blocks = blockAnchors(both);
    expect(blocks).toHaveLength(3);
    expect(readLockedAttr(both, blocks[index]!)).toBe(true);
    expect(readHiddenAttr(both, blocks[index]!)).toBe(true);
    const shown = setHiddenAttr(both, blocks[index]!, false);
    expect(shown).toBe(locked);
  });
});
