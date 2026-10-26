/**
 * Bracketed spans, `[text]{style="..."}` (SPEC A43, issue #214): inline text
 * styling (underline, color, highlight) written as Pandoc's attribute span.
 */
import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/render.js';

describe('bracketed spans', () => {
  test('a span with a style attribute renders as <span style>', () => {
    const html = renderMarkdown('a [red]{style="color: red"} word\n', false);
    expect(html).toContain('<span style="color: red">red</span>');
  });

  test('classes and ids go on the span too', () => {
    const html = renderMarkdown('[x]{#a .b .c}\n', false);
    expect(html).toContain('<span id="a" class="b c">x</span>');
  });

  test('inline markup inside the brackets is parsed', () => {
    const html = renderMarkdown(
      '[**bold** and *em*]{style="text-decoration: underline"}\n',
      false,
    );
    expect(html).toContain(
      '<span style="text-decoration: underline"><strong>bold</strong> and <em>em</em></span>',
    );
  });

  test('spans nest', () => {
    const html = renderMarkdown(
      '[a [b]{style="color: blue"} c]{style="color: red"}\n',
      false,
    );
    expect(html).toContain(
      '<span style="color: red">a <span style="color: blue">b</span> c</span>',
    );
  });

  test('plain brackets, links and references are unchanged', () => {
    expect(renderMarkdown('[text]\n', false)).toContain('>[text]</p>');
    expect(renderMarkdown('[a](https://x.test)\n', false)).toContain(
      '<a href="https://x.test">a</a>',
    );
    expect(renderMarkdown('[a]{ b\n', false)).toContain('>[a]{ b</p>');
    expect(renderMarkdown('[a]{=html}\n', false)).not.toContain('<span');
  });

  test('a span keeps working inside a link and a list item', () => {
    expect(
      renderMarkdown('[[x]{style="color: red"}](https://x.test)\n', false),
    ).toContain(
      '<a href="https://x.test"><span style="color: red">x</span></a>',
    );
    expect(renderMarkdown('- [x]{.hl}\n', false)).toContain(
      '<li><span class="hl">x</span></li>',
    );
  });

  test('every style property survives sanitizing, on a span only', () => {
    const style =
      'color: red; background-color: #ff0; text-decoration: underline; letter-spacing: 2px; --my-var: 1';
    const html = renderMarkdown(`[x]{style="${style}"}\n`, true);
    expect(html).toContain(`<span style="${style}">x</span>`);
    // Not a general escape hatch for other elements.
    expect(renderMarkdown('*x*{style="color: red"}\n', true)).not.toContain(
      'color',
    );
  });

  test('the sanitizing path matches the trusted path for a styled span', () => {
    const src = '[x]{.a style="color: red"}\n';
    expect(renderMarkdown(src, true)).toContain('class="a"');
    expect(renderMarkdown(src, true)).toContain('style="color: red"');
  });

  test('literal text cannot forge the style restore', () => {
    const html = renderMarkdown(
      '`<span data-emiljs-span-style="x">` and &lt;span data-emiljs-span-style="x"&gt;\n',
      true,
    );
    expect(html).not.toMatch(/<span[^>]* style=/);
  });
});
