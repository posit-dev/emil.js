/**
 * Block-text splicing (M7.c, ROADMAP Stage 7) built on the contract SPEC A12
 * anchor scheme: `BlockAnchor.startLine`/`endLine` are a line range within a
 * slide's `source`, computed by `@emiljs/core.blockAnchors` from the same
 * markdown-it tokenization `parse` uses. So editing a block is exactly:
 * splice its line range in `source` and hand the result to `editSlide`
 * (M4.c's existing body write-back) -- no new write-back path is needed below
 * the whole-slide body.
 */
import type { BlockAnchor } from '@emiljs/core';

/** The block's current raw source text (its line range, joined). */
export function blockText(source: string, block: BlockAnchor): string {
  return source.split('\n').slice(block.startLine, block.endLine).join('\n');
}

/** Replace a block's line range in `source` with `text`, preserving the rest verbatim. */
export function replaceBlockText(
  source: string,
  block: BlockAnchor,
  text: string,
): string {
  const lines = source.split('\n');
  const before = lines.slice(0, block.startLine);
  const after = lines.slice(block.endLine);
  return [...before, ...text.split('\n'), ...after].join('\n');
}
