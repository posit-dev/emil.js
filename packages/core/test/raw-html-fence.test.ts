/**
 * The `{=html}` raw-block fence (SPEC A34): Pandoc's raw attribute on a fenced
 * block, so generated HTML with blank lines in it reaches the page verbatim.
 */
import { describe, expect, test } from 'vitest';
import { emit } from '../src/emit.js';
import { parse } from '../src/parse.js';
import { blockAnchors, renderMarkdown } from '../src/render.js';

const FENCE = '```{=html}\n<div class="w">\n\n<span>a</span>\n\n</div>\n```\n';

describe('{=html} raw fence', () => {
  test('passes the content through verbatim, blank lines included', () => {
    expect(renderMarkdown(FENCE, false)).toBe(
      '<div data-emiljs-anchor="b0">\n<div class="w">\n\n<span>a</span>\n\n</div>\n</div>\n',
    );
  });

  test('a bare html block would have ended at the first blank line', () => {
    // the reason the fence exists
    const html = renderMarkdown('<div class="w">\n\n<span>a</span>\n', false);
    expect(html).toMatch(/<p [^>]*><span>a<\/span><\/p>/);
  });

  test('works with a tilde fence and surrounding content', () => {
    const html = renderMarkdown(
      'Before\n\n~~~{=html}\n<b>raw</b>\n~~~\n\nAfter\n',
      false,
    );
    expect(html).toMatch(
      /Before<\/p>\n<div data-emiljs-anchor="b1">\n<b>raw<\/b>\n<\/div>\n<p [^>]*>After<\/p>/,
    );
  });

  test('only the exact `{=html}` info string is raw: a language or other attributes are not', () => {
    for (const info of ['html', '{=latex}', '{=html .x}', '{.html}']) {
      const html = renderMarkdown(`\`\`\`${info}\n<b>x</b>\n\`\`\`\n`, false);
      expect(html).toContain('<pre');
      expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    }
  });

  test('an empty fence emits nothing', () => {
    expect(renderMarkdown('```{=html}\n```\n', false)).toBe('');
  });

  test('is raw on the trusted path only: the sanitizer still filters it', () => {
    const src = '```{=html}\n<p>ok</p><script>alert(1)</script>\n```\n';
    expect(renderMarkdown(src, false)).toContain('<script>');
    const clean = renderMarkdown(src, true);
    expect(clean).toContain('<p>ok</p>');
    expect(clean).not.toContain('<script');
  });

  test('works inside a fenced div and a list item', () => {
    const div = renderMarkdown(
      '::: {.box}\n```{=html}\n<i>x</i>\n```\n:::\n',
      false,
    );
    expect(div).toMatch(/<div class="box"[^>]*>\n<i>x<\/i>\n<\/div>/);

    const list = renderMarkdown(
      '- item\n\n  ```{=html}\n  <i>y</i>\n  ```\n',
      false,
    );
    expect(list).toContain('<i>y</i>');
  });

  test('a top-level fence is an anchored block, so the editor can select and move it', () => {
    const src = '# T\n\n```{=html}\n<b>x</b>\n```\n\nText\n';
    const anchors = blockAnchors(src);
    expect(anchors).toHaveLength(3);
    expect(anchors[1]).toEqual({ anchor: 'b1', startLine: 2, endLine: 5 });
    expect(renderMarkdown(src, true)).toContain(
      '<div data-emiljs-anchor="b1">',
    );
  });

  test('a bare visible html block is anchored too', () => {
    const anchors = blockAnchors('# T\n\n<div>x</div>\n\nText\n');
    expect(anchors).toHaveLength(3);
  });

  test('a `***` line inside the fence does not split the slide', () => {
    const deck = parse('# One\n\n```{=html}\n<p>a</p>\n***\n<p>b</p>\n```\n');
    expect(deck.slides).toHaveLength(1);
    const { html } = emit(deck);
    expect(html).toContain('<p>a</p>\n***\n<p>b</p>');
  });
});
