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

  test('a GFM table round-trips with per-column alignment (#table-editing)', () => {
    // Mirrors `@emiljs/core`'s actual render output shape for
    // `| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |` (see
    // `packages/core/test/markdown-constructs.test.ts`): `<thead>`/`<tbody>`,
    // alignment as a `text-align` style on every `<th>`/`<td>`, not raw
    // `:---`/`---:` syntax.
    const el = elFromHtml(
      '<table data-emiljs-anchor="b0">' +
        '<thead><tr>' +
        '<th style="text-align:left">a</th>' +
        '<th style="text-align:center">b</th>' +
        '<th style="text-align:right">c</th>' +
        '</tr></thead>' +
        '<tbody><tr>' +
        '<td style="text-align:left">1</td>' +
        '<td style="text-align:center">2</td>' +
        '<td style="text-align:right">3</td>' +
        '</tr></tbody>' +
        '</table>',
    );
    expect(elementToMarkdown(el)).toBe(
      '| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |',
    );
  });

  test('a table cell with inline formatting round-trips its inline markdown', () => {
    const el = elFromHtml(
      '<table data-emiljs-anchor="b0">' +
        '<thead><tr><th style="text-align:left">Name</th></tr></thead>' +
        '<tbody><tr><td style="text-align:left"><strong>bold</strong> cell</td></tr></tbody>' +
        '</table>',
    );
    expect(elementToMarkdown(el)).toBe('| Name |\n| :--- |\n| **bold** cell |');
  });

  test('a literal "|" inside a table cell is escaped', () => {
    const el = elFromHtml(
      '<table data-emiljs-anchor="b0">' +
        '<thead><tr><th style="text-align:left">Name</th></tr></thead>' +
        '<tbody><tr><td style="text-align:left">a | b</td></tr></tbody>' +
        '</table>',
    );
    expect(elementToMarkdown(el)).toBe('| Name |\n| :--- |\n| a \\| b |');
  });

  test('a table with no explicit alignment style defaults every column to left', () => {
    const el = elFromHtml(
      '<table data-emiljs-anchor="b0">' +
        '<thead><tr><th>a</th><th>b</th></tr></thead>' +
        '<tbody><tr><td>1</td><td>2</td></tr></tbody>' +
        '</table>',
    );
    expect(elementToMarkdown(el)).toBe('| a | b |\n| :--- | :--- |\n| 1 | 2 |');
  });
});
