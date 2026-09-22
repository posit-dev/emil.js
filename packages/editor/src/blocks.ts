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
import type { Box } from './geometry.js';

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

/** A trailing `{...}` Markdown attribute block on a line, captured without the braces. */
const ATTR_BLOCK = /\{([^{}]*)\}\s*$/;

/** A fenced-div (issue #117) opening line: three or more colons. */
const CONTAINER_FENCE_OPEN = /^\s*:{3,}/;

/** The reserved position attribute keys (SPEC A13). */
const POSITION_KEYS = ['left', 'top', 'width', 'height'] as const;

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function positionTokens(box: Box): string[] {
  return [
    `left=${round(box.x)}`,
    `top=${round(box.y)}`,
    `width=${round(box.w)}`,
    `height=${round(box.h)}`,
  ];
}

/**
 * Set a block's position attributes (SPEC A13) by patching its trailing
 * `{...}` Markdown attribute block, on the block's own last line -- the same
 * write-back surface `class`/`id`/`.fragment` already use, rather than a
 * separate `positions:` frontmatter map. Merges with whatever attributes are
 * already there (preserving `.class`/`#id`/others), replacing only the
 * `left`/`top`/`width`/`height` tokens; appends a new `{...}` block if the
 * line doesn't have one yet. A drag/resize gesture always establishes the
 * full box, so all four axes are always written together.
 *
 * Exception: a fenced div's (issue #117) attribute string lives on its
 * *opening* fence line, not its last line -- its last line is the closing
 * `:::`, and `markdown-it-container` only recognizes a closing fence when the
 * line's tail (after the colons) is spaces-only, so appending `{...}` there
 * would stop it from closing the fence at all (it would silently auto-close
 * at the end of the slide instead, corrupting the wrapper).
 */
export function setPositionAttrs(text: string, box: Box): string {
  const lines = text.split('\n');
  const targetIndex = CONTAINER_FENCE_OPEN.test(lines[0]!)
    ? 0
    : lines.length - 1;
  const target = lines[targetIndex]!;
  const tokens = positionTokens(box);
  const match = target.match(ATTR_BLOCK);
  if (match) {
    const kept = match[1]!
      .split(/\s+/)
      .filter(
        (token) =>
          token && !POSITION_KEYS.some((key) => token.startsWith(`${key}=`)),
      );
    lines[targetIndex] =
      target.slice(0, match.index) + `{${[...kept, ...tokens].join(' ')}}`;
  } else {
    lines[targetIndex] = `${target} {${tokens.join(' ')}}`;
  }
  return lines.join('\n');
}
