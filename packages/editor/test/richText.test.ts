/**
 * HTML -> Markdown conversion for rich in-place editing (issue #57/#129).
 * Fixtures mirror `@emiljs/core`'s actual `renderMarkdown` output shapes
 * (`MarkdownIt('commonmark', { html: true })`, no GFM extensions), so a
 * round-trip through the real renderer plus this conversion stays honest.
 */
import { describe, expect, test } from 'vitest';
import { elementToMarkdown } from '../src/richText.js';

function elFromHtml(html: string): Element {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.firstElementChild!;
}

describe('elementToMarkdown', () => {
  test('a heading with inline formatting round-trips to atx + inline markdown', () => {
    const el = elFromHtml(
      '<h1 data-emiljs-anchor="b0">Title <strong>bold</strong> <em>italic</em> <code>code</code> <a href="https://x.test">link</a></h1>',
    );
    expect(elementToMarkdown(el)).toBe(
      '# Title **bold** _italic_ `code` [link](https://x.test)',
    );
  });

  test('a plain paragraph round-trips verbatim', () => {
    const el = elFromHtml('<p data-emiljs-anchor="b1">plain text</p>');
    expect(elementToMarkdown(el)).toBe('plain text');
  });

  test('a nested unordered list round-trips with the configured "-" marker', () => {
    const el = elFromHtml(
      '<ul data-emiljs-anchor="b0"><li>a</li><li>b<ul><li>nested</li></ul></li></ul>',
    );
    expect(elementToMarkdown(el)).toBe('-   a\n-   b\n    -   nested');
  });

  test('an ordered list round-trips with numeric markers', () => {
    const el = elFromHtml(
      '<ol data-emiljs-anchor="b0"><li>one</li><li>two</li></ol>',
    );
    expect(elementToMarkdown(el)).toBe('1.  one\n2.  two');
  });

  test('a blockquote round-trips with "> " prefix', () => {
    const el = elFromHtml(
      '<blockquote data-emiljs-anchor="b0"><p>quote text</p></blockquote>',
    );
    expect(elementToMarkdown(el)).toBe('> quote text');
  });
});
