/**
 * Block-level content anchors (contract SPEC A12). The DOM (via
 * `renderMarkdown`'s `data-emiljs-anchor`) and the parsed model (via
 * `blockAnchors`) must agree on the same positional ids, since that agreement
 * is the entire point: mapping a rendered element back to its source node.
 */
import { describe, expect, test } from 'vitest';
import { blockAnchors, renderMarkdown } from '../src/render.js';

describe('blockAnchors', () => {
  test('anchors each top-level block in source order, scoped per call', () => {
    const src = '# Title\n\ntext one\n\n- a\n- b\n';
    const blocks = blockAnchors(src);
    expect(blocks.map((b) => b.anchor)).toEqual(['b0', 'b1', 'b2']);
    // Heading, paragraph, and the whole list (not its items) are top-level.
    expect(blocks[0]!.startLine).toBe(0);
    expect(blocks[2]!.startLine).toBe(4);
  });

  test('nested content (list items, blockquote children) is not anchored', () => {
    const blocks = blockAnchors('- one\n- two\n');
    expect(blocks).toHaveLength(1); // just the <ul>, not each <li>
  });

  test('raw HTML blocks are not anchored (DESIGN §5.7 trust boundary)', () => {
    const blocks = blockAnchors('# Title\n\n<div>raw</div>\n');
    expect(blocks.map((b) => b.anchor)).toEqual(['b0']);
  });
});

describe('renderMarkdown anchor attributes', () => {
  test('matches the ids blockAnchors reports for the same source', () => {
    const src = '# Title\n\ntext\n';
    const html = renderMarkdown(src, false);
    expect(html).toContain('data-emiljs-anchor="b0"');
    expect(html).toContain('data-emiljs-anchor="b1"');
    expect(blockAnchors(src).map((b) => b.anchor)).toEqual(['b0', 'b1']);
  });

  test('a raw HTML block renders verbatim, with no anchor attribute', () => {
    const html = renderMarkdown('<div>raw</div>\n', false);
    expect(html).not.toContain('data-emiljs-anchor');
  });

  test('the anchor attribute survives sanitizing mode', () => {
    const html = renderMarkdown('# Title\n', true);
    expect(html).toContain('data-emiljs-anchor="b0"');
  });
});

describe('renderMarkdown positions (contract SPEC A13)', () => {
  const src = '# Title\n\ntext\n';

  test('an anchor named in positions gets the marker + custom properties', () => {
    const html = renderMarkdown(src, false, { b0: { x: 10, y: 5, w: 40 } });
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain(
      'style="--emiljs-pos-x: 10%; --emiljs-pos-y: 5%; --emiljs-pos-w: 40%"',
    );
    // b1 (the paragraph) isn't in the map, so it's unaffected.
    const [, paragraphHtml] = html.split('</h1>');
    expect(paragraphHtml).not.toContain('data-emiljs-positioned');
  });

  test('omits axes the author did not set', () => {
    const html = renderMarkdown(src, false, { b0: { h: 20 } });
    expect(html).toContain('style="--emiljs-pos-h: 20%"');
    expect(html).not.toContain('--emiljs-pos-x');
  });

  test('no positions argument leaves blocks unaffected (backward compatible)', () => {
    const html = renderMarkdown(src, false);
    expect(html).not.toContain('data-emiljs-positioned');
    expect(html).not.toContain('--emiljs-pos-');
  });

  test('an anchor not present in positions is unaffected', () => {
    const html = renderMarkdown(src, false, { b5: { x: 1 } });
    expect(html).not.toContain('data-emiljs-positioned');
  });

  test('the position style survives sanitizing mode', () => {
    const html = renderMarkdown(src, true, { b0: { x: 10 } });
    expect(html).toContain('data-emiljs-positioned="true"');
    // sanitize-html re-serializes the style attribute without the space after ':'.
    expect(html).toContain('--emiljs-pos-x:10%');
  });
});
