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
