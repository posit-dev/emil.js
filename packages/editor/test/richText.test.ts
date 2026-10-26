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

  test.each(['del', 's', 'strike'])(
    'a <%s>-tagged strikethrough round-trips to "~~text~~"',
    (tag) => {
      const el = elFromHtml(`<p>before <${tag}>gone</${tag}> after</p>`);
      expect(elementToMarkdown(el)).toBe('before ~~gone~~ after');
    },
  );

  test('a <sub> round-trips to "~text~" instead of being silently dropped (issue #261)', () => {
    const el = elFromHtml('<p>Water is H<sub>2</sub>O</p>');
    expect(elementToMarkdown(el)).toBe('Water is H~2~O');
  });

  test('a <sup> round-trips to "^text^" instead of being silently dropped (issue #261)', () => {
    const el = elFromHtml('<p>E = mc<sup>2</sup></p>');
    expect(elementToMarkdown(el)).toBe('E = mc^2^');
  });

  test('a styled <span> round-trips to a bracketed span (SPEC A43, issue #214)', () => {
    const el = elFromHtml(
      '<p>a <span style="color: red;">red</span> and <span style="background-color: yellow">marked</span> word</p>',
    );
    expect(elementToMarkdown(el)).toBe(
      'a [red]{style="color: red;"} and [marked]{style="background-color: yellow"} word',
    );
  });

  test('a <u> (Cmd+U in a contentEditable) becomes an underline style span', () => {
    const el = elFromHtml('<p>an <u>underlined</u> word</p>');
    expect(elementToMarkdown(el)).toBe(
      'an [underlined]{style="text-decoration: underline"} word',
    );
  });

  test('a span keeps its id and classes, and inline markup inside it', () => {
    const el = elFromHtml(
      '<p><span id="a" class="b c" style="color: blue"><strong>x</strong></span></p>',
    );
    expect(elementToMarkdown(el)).toBe('[**x**]{#a .b .c style="color: blue"}');
  });

  test('double quotes in a style value are written as single quotes', () => {
    const el = elFromHtml(
      `<p><span style='font-family: "Fira Code"'>x</span></p>`,
    );
    expect(elementToMarkdown(el)).toBe(`[x]{style="font-family: 'Fira Code'"}`);
  });

  test('a <span> with no attributes, or no content, adds no markup', () => {
    expect(elementToMarkdown(elFromHtml('<p>a <span>b</span></p>'))).toBe(
      'a b',
    );
    expect(
      elementToMarkdown(
        elFromHtml('<p>a<span style="color: red"></span>b</p>'),
      ),
    ).toBe('ab');
  });

  test('a paragraph with an inline text-align style gets a trailing markdown-it-attrs marker (contextual toolbar alignment)', () => {
    const el = elFromHtml('<p style="text-align: center;">centered text</p>');
    expect(elementToMarkdown(el)).toBe(
      'centered text {style="text-align: center"}',
    );
  });

  test('a heading with an inline text-align style merges into its own line, not a separate one', () => {
    const el = elFromHtml('<h2 style="text-align: right;">Title</h2>');
    expect(elementToMarkdown(el)).toBe('## Title {style="text-align: right"}');
  });

  test('an existing trailing {...}-shaped text is merged with, not duplicated by, a new text-align marker', () => {
    const el = elFromHtml('<p style="text-align: left;">note {.existing}</p>');
    expect(elementToMarkdown(el)).toBe(
      'note {.existing style="text-align: left"}',
    );
  });

  test('a font-size from the scale gets a trailing marker, merged with text-align in one style attribute', () => {
    expect(
      elementToMarkdown(elFromHtml('<p style="font-size: 1.4em;">big</p>')),
    ).toBe('big {style="font-size: 1.4em"}');
    expect(
      elementToMarkdown(
        elFromHtml('<h2 style="text-align: center; font-size: 2em;">T</h2>'),
      ),
    ).toBe('## T {style="text-align: center; font-size: 2em"}');
  });

  test('any single-digit em font-size is carried across; absolute units are not', () => {
    expect(
      elementToMarkdown(elFromHtml('<p style="font-size: 1.25em;">x</p>')),
    ).toBe('x {style="font-size: 1.25em"}');
    expect(
      elementToMarkdown(elFromHtml('<p style="font-size: 40px;">x</p>')),
    ).toBe('x');
  });

  test('a list does not get an alignment marker (not in the alignable-tag allow-list)', () => {
    const el = elFromHtml('<ul style="text-align: center;"><li>item</li></ul>');
    expect(elementToMarkdown(el)).not.toContain('text-align');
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
