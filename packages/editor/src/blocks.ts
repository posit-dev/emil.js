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
 * Merge `tokens` into `line`'s trailing `{...}` attribute block, replacing
 * only the position tokens among whatever is already there (preserving
 * `.class`/`#id`/others); appends a new `{...}` block if the line doesn't
 * have one yet.
 */
function mergePositionTokens(line: string, tokens: string[]): string {
  const match = line.match(ATTR_BLOCK);
  if (!match) return `${line} {${tokens.join(' ')}}`;
  const kept = match[1]!
    .split(/\s+/)
    .filter(
      (token) =>
        token && !POSITION_KEYS.some((key) => token.startsWith(`${key}=`)),
    );
  return line.slice(0, match.index) + `{${[...kept, ...tokens].join(' ')}}`;
}

/**
 * Strip any position tokens from `line`'s trailing `{...}` attribute block,
 * leaving other attributes (`.class`/`#id`) untouched; drops the block
 * entirely once it's emptied out. A no-op when the line has no `{...}` or no
 * position tokens in it.
 */
function stripPositionTokens(line: string): string {
  const match = line.match(ATTR_BLOCK);
  if (!match) return line;
  const kept = match[1]!
    .split(/\s+/)
    .filter(
      (token) =>
        token && !POSITION_KEYS.some((key) => token.startsWith(`${key}=`)),
    );
  const before = line.slice(0, match.index);
  return kept.length ? `${before}{${kept.join(' ')}}` : before.trimEnd();
}

/**
 * Set a block's position attributes (SPEC A13) by wrapping it in a fenced
 * div (issue #117) carrying `left`/`top`/`width`/`height` on the div's own
 * opening fence line, rather than appending `{...}` onto the block's own
 * last line: that would plant positioning metadata inside the author's
 * content line, and for a multi-line block it would land on an arbitrary
 * line that has nothing to do with the position. Wrapping keeps the
 * content untouched and puts the position where it conceptually belongs --
 * on the box, not the text. A drag/resize gesture always establishes the
 * full box, so all four axes are always written together. Any position
 * tokens already on the block's own last line (from a legacy directly-
 * positioned block, before this wrapping behavior existed) are stripped so
 * the block doesn't end up positioned twice, once by itself and once by its
 * new wrapper.
 *
 * A block that's already a fenced div (whether from a previous drag/resize
 * or authored directly) is not re-wrapped: its existing wrapper's opening
 * line is patched in place instead, the same as any other repeat drag.
 */
export function setPositionAttrs(text: string, box: Box): string {
  const lines = text.split('\n');
  const tokens = positionTokens(box);

  if (CONTAINER_FENCE_OPEN.test(lines[0]!)) {
    lines[0] = mergePositionTokens(lines[0]!, tokens);
    return lines.join('\n');
  }

  const lastIndex = lines.length - 1;
  lines[lastIndex] = stripPositionTokens(lines[lastIndex]!);
  return `::: {${tokens.join(' ')}}\n${lines.join('\n')}\n:::`;
}
