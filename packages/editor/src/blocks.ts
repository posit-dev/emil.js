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
import type { Box, CropBox } from './geometry.js';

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
const POSITION_KEYS = ['left', 'top', 'width', 'height', 'rotate'] as const;

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * `left`/`top`/`width`/`height` are always written together (a drag/resize
 * gesture always establishes the full box). `rotate` (issue #207) is left out
 * when the box carries no rotation (`box.r === 0`) rather than written as an
 * explicit `rotate=0`: unlike the other four axes, which have no "unset"
 * state once a block is positioned at all, un-rotated is indistinguishable
 * from never-rotated, so there's nothing gained by cluttering the fence with
 * a token that just means "normal".
 */
function positionTokens(box: Box): string[] {
  const tokens = [
    `left=${round(box.x)}`,
    `top=${round(box.y)}`,
    `width=${round(box.w)}`,
    `height=${round(box.h)}`,
  ];
  if (box.r !== 0) tokens.push(`rotate=${round(box.r)}`);
  return tokens;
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
 * div (issue #117) carrying `left`/`top`/`width`/`height` (and `rotate`,
 * issue #207, when the box is rotated) on the div's own opening fence line,
 * rather than appending `{...}` onto the block's own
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

/**
 * Shift a positioned block's `left`/`top` (percent of the slide, SPEC A13) by
 * `dx`/`dy`, so a pasted copy (issue #140) doesn't land exactly on top of the
 * original. Only a fenced-div wrapper carrying both tokens is positioned;
 * anything else is in flow, where the copy already lands after the original,
 * and is returned unchanged.
 */
export function offsetPositionAttrs(
  text: string,
  dx: number,
  dy: number,
): string {
  const lines = text.split('\n');
  if (!CONTAINER_FENCE_OPEN.test(lines[0]!)) return text;
  const match = lines[0]!.match(ATTR_BLOCK);
  if (!match) return text;
  const tokens = match[1]!.split(/\s+/).filter(Boolean);
  const read = (key: string): number | null => {
    const token = tokens.find((t) => t.startsWith(`${key}=`));
    const n = token ? Number.parseFloat(token.slice(key.length + 1)) : NaN;
    return Number.isFinite(n) ? n : null;
  };
  const left = read('left');
  const top = read('top');
  if (left === null || top === null) return text;
  lines[0] = setAttrToken(lines[0]!, 'left', String(round(left + dx)));
  lines[0] = setAttrToken(lines[0]!, 'top', String(round(top + dy)));
  return lines.join('\n');
}

/** A fenced-div opening line stripped down to just the fence marker, no attrs left. */
const BARE_FENCE = /^\s*:{3,}\s*$/;

/** Locate only crop tokens so edits can splice the original fence (#607). */
function cropTokens(attrs: string): RegExpExecArray[] | null {
  const crops: RegExpExecArray[] = [];
  // markdown-it-attrs separates attributes with literal spaces. A tab in
  // title=x\thidden=true is title text. Keep the editor's existing support
  // for tabs before a key and after a bare crop.
  const pattern = /([^\s="]+)="(?:[^"\\]|\\.)*"(?=\s|$)[^ ]*|crop=\S*|\S[^ ]*/g;
  for (const match of attrs.matchAll(pattern)) {
    const [token, quotedKey] = match;
    // A closing quote may actually open the next attribute. Never remove
    // that attribute, or mistake text inside an unfinished title for crop.
    if (quotedKey === 'crop' && token.includes('=', 'crop='.length))
      return null;
    if (!quotedKey && token.replace(/\\./g, '').includes('"')) {
      // A one-sided quote is safe to clear only around a whole, single-token
      // list. Keep the quote so readCropAttr still rejects the value.
      if (!/^crop="?(?:[^",=]+,){3}[^",=]+"?$/.test(token)) return null;
    }
    if (token.startsWith('crop=')) crops.push(match);
  }
  return crops;
}

/**
 * Set (or, when `value` is `null`, remove) a single `key=value` token in
 * `line`'s trailing `{...}` attribute block, leaving every other token
 * (`.class`/`#id`/other attrs) untouched -- unlike `mergePositionTokens`/
 * `stripPositionTokens` above, which operate on the whole `POSITION_KEYS`
 * family at once (a drag/resize gesture always sets all four axes together).
 * Opacity (issue #208) has no such gesture -- it's set one attribute at a
 * time from a toolbar control -- so it gets its own narrower helper rather
 * than being folded into `POSITION_KEYS` and inheriting that
 * reset-everything-at-once shape.
 */
function setAttrToken(line: string, key: string, value: string | null): string {
  const match = line.match(ATTR_BLOCK);
  if (key === 'crop' && match) {
    let attrs = match[1]!;
    const crops = cropTokens(attrs);
    if (!crops) return line;
    // Remove each crop and one separator, keeping all other text verbatim.
    // Work backwards so earlier offsets stay valid.
    for (const crop of crops.reverse()) {
      const before = attrs.slice(0, crop.index);
      // A bare crop stops at any whitespace, but core only separates
      // attributes at a space. Remove trailing tabs/NBSP with the crop,
      // leaving a tab-separated neighbor (e.g. top=5) intact.
      const tail = attrs.slice(crop.index + crop[0].length);
      const suffix = tail.split(' ', 1)[0]!;
      const after = suffix.trim() ? tail : tail.slice(suffix.length);
      attrs = before.trim()
        ? before.slice(0, -1) + after
        : after.replace(/^\s/, '');
    }
    if (value != null) attrs += (attrs ? ' ' : '') + `crop=${value}`;
    if (!attrs.trim()) return line.slice(0, match.index).trimEnd();
    const start = match.index! + 1;
    return line.slice(0, start) + attrs + line.slice(start + match[1]!.length);
  }
  const kept = (match ? match[1]!.split(/\s+/).filter(Boolean) : []).filter(
    (token) => !token.startsWith(`${key}=`),
  );
  if (value != null) kept.push(`${key}=${value}`);
  if (!kept.length) {
    return match ? line.slice(0, match.index).trimEnd() : line;
  }
  const before = match ? line.slice(0, match.index) : `${line} `;
  return `${before}{${kept.join(' ')}}`;
}

/**
 * Read a block's `opacity` attribute (SPEC A13), or `1` (fully opaque, the
 * in-flow default) when it's unset or the block isn't a fenced-div wrapper at
 * all.
 */
export function readOpacityAttr(source: string, block: BlockAnchor): number {
  const openLine = source.split('\n')[block.startLine]!;
  if (!CONTAINER_FENCE_OPEN.test(openLine)) return 1;
  const match = openLine.match(ATTR_BLOCK);
  const token = match?.[1]!.split(/\s+/).find((t) => t.startsWith('opacity='));
  if (!token) return 1;
  const n = Number(token.slice('opacity='.length));
  return Number.isFinite(n) ? n : 1;
}

/**
 * Set a block's `opacity` attribute (SPEC A13, issue #208) to `opacity`,
 * wrapping the block in a fenced div (issue #117) the same way
 * `setPositionAttrs` does when it isn't one already. `opacity === 1` (fully
 * opaque, the in-flow default) removes the token instead of writing an
 * explicit `opacity=1`, the same "normal is left unsaid" rule `rotate=0`
 * follows; when that leaves an existing wrapper with no attributes left, the
 * wrapper itself is removed (mirroring `resetPositionAttrs`). Any other
 * position/rotate tokens already on an existing wrapper are left untouched.
 */
export function setOpacityAttr(
  source: string,
  block: BlockAnchor,
  opacity: number,
): string {
  const value = opacity === 1 ? null : String(round(opacity));
  const lines = source.split('\n');
  const openLine = lines[block.startLine]!;

  if (CONTAINER_FENCE_OPEN.test(openLine)) {
    const nextOpenLine = setAttrToken(openLine, 'opacity', value);
    if (BARE_FENCE.test(nextOpenLine)) {
      const before = lines.slice(0, block.startLine);
      const inner = lines.slice(block.startLine + 1, block.endLine);
      const after = lines.slice(block.endLine);
      return [...before, ...inner, ...after.slice(1)].join('\n');
    }
    lines[block.startLine] = nextOpenLine;
    return lines.join('\n');
  }

  if (value == null) return source;
  const before = lines.slice(0, block.startLine);
  const inner = lines.slice(block.startLine, block.endLine);
  const after = lines.slice(block.endLine);
  return [...before, `::: {opacity=${value}}`, ...inner, ':::', ...after].join(
    '\n',
  );
}

/** Whether `line`'s trailing `{...}` attribute block carries `name=true`. */
function lineHasFlag(line: string, name: string): boolean {
  const match = line.match(ATTR_BLOCK);
  return !!match?.[1]!.split(/\s+/).includes(`${name}=true`);
}

/**
 * Whether a trailing `{name=true}` on the block's own last line is a safe
 * home for a boolean flag: a heading or a plain paragraph, where
 * `markdown-it-attrs` attaches the attribute to the block itself. This is an
 * allow-list: only an ATX heading, or a paragraph whose every line opens with
 * a letter or digit (at most three spaces of indent), qualifies. Everything
 * else falls back to a fenced-div wrapper, so a construct this function has
 * never heard of (display math, a footnote, a line block) is wrapped, never
 * corrupted. A `|` anywhere (a table without edge pipes), a numbered-list
 * marker and a line holding a `$$` (a display-math delimiter) also fall back.
 */
function canFlagInline(lines: string[]): boolean {
  if (CONTAINER_FENCE_OPEN.test(lines[0]!)) return false;
  if (lines.length === 1 && /^#{1,6}\s/.test(lines[0]!)) return true;
  return lines.every(
    (line) =>
      /^ {0,3}[\p{L}\p{N}]/u.test(line) &&
      !/^ {0,3}\d+[.)](\s|$)/.test(line) &&
      !line.includes('|') &&
      !line.includes('$$'),
  );
}

/**
 * Whether a block carries the boolean flag `name` (`locked`, `hidden`):
 * `name=true` on its fenced-div wrapper's opening line, or, for a plain
 * heading/paragraph, in the trailing `{...}` of its own last line (see
 * `canFlagInline`). It lives in the source, like the position attributes, so
 * it survives reorders and round-trips.
 */
function readFlagAttr(
  source: string,
  block: BlockAnchor,
  name: string,
): boolean {
  const lines = source.split('\n');
  if (CONTAINER_FENCE_OPEN.test(lines[block.startLine]!)) {
    return lineHasFlag(lines[block.startLine]!, name);
  }
  return lineHasFlag(lines[block.endLine - 1] ?? '', name);
}

/**
 * Set or clear the boolean flag `name` on a block. A plain heading/paragraph
 * carries the token on its own last line, so flagging never changes how it
 * renders (a fenced-div wrapper would: it changes the block's layout
 * context); any other block is wrapped in a fenced div (issue #117) the same
 * way `setOpacityAttr` does. Clearing (the default) removes the token rather
 * than writing `name=false`, and removes a wrapper left with no attributes at
 * all.
 */
function setFlagAttr(
  source: string,
  block: BlockAnchor,
  name: string,
  on: boolean,
): string {
  const value = on ? 'true' : null;
  const lines = source.split('\n');
  const openLine = lines[block.startLine]!;

  if (CONTAINER_FENCE_OPEN.test(openLine)) {
    const nextOpenLine = setAttrToken(openLine, name, value);
    if (BARE_FENCE.test(nextOpenLine)) {
      const before = lines.slice(0, block.startLine);
      const inner = lines.slice(block.startLine + 1, block.endLine);
      const after = lines.slice(block.endLine);
      return [...before, ...inner, ...after.slice(1)].join('\n');
    }
    lines[block.startLine] = nextOpenLine;
    return lines.join('\n');
  }

  const inner = lines.slice(block.startLine, block.endLine);
  if (canFlagInline(inner)) {
    const last = block.endLine - 1;
    lines[last] = setAttrToken(lines[last]!, name, value);
    return lines.join('\n');
  }

  if (value == null) return source;
  const before = lines.slice(0, block.startLine);
  const after = lines.slice(block.endLine);
  return [...before, `::: {${name}=true}`, ...inner, ':::', ...after].join(
    '\n',
  );
}

/**
 * Whether a block is locked (issue #172): `locked=true` on its wrapper or
 * trailing `{...}`. An editor-only authoring hint: `@emiljs/core` strips it,
 * so it never reaches the output HTML.
 */
export function readLockedAttr(source: string, block: BlockAnchor): boolean {
  return readFlagAttr(source, block, 'locked');
}

/** Lock or unlock a block (issue #172); see `setFlagAttr` for where the token goes. */
export function setLockedAttr(
  source: string,
  block: BlockAnchor,
  locked: boolean,
): string {
  return setFlagAttr(source, block, 'locked', locked);
}

/**
 * Whether a block is hidden (issue #173): `hidden=true` on its wrapper or
 * trailing `{...}`. Unlike `locked` it has a rendered meaning: `@emiljs/core`
 * turns it into `data-emiljs-hidden`, which the base CSS renders as
 * `visibility: hidden`, so a hidden block keeps its box and nothing shifts.
 */
export function readHiddenAttr(source: string, block: BlockAnchor): boolean {
  return readFlagAttr(source, block, 'hidden');
}

/** Hide or show a block (issue #173); see `setFlagAttr` for where the token goes. */
export function setHiddenAttr(
  source: string,
  block: BlockAnchor,
  hidden: boolean,
): string {
  return setFlagAttr(source, block, 'hidden', hidden);
}

/** The part of a slide the lock helpers read. */
interface LockableSlide {
  source: string;
  frontmatter: Record<string, unknown> | null;
}

/** Whether a slide is locked (issue #172, SPEC A32): `locked: true` in its own frontmatter. */
export function isSlideLocked(
  slide: Pick<LockableSlide, 'frontmatter'>,
): boolean {
  return slide.frontmatter?.locked === true;
}

/** Whether a slide is hidden (issue #173, SPEC A33): `hidden: true` in its own frontmatter. */
export function isSlideHidden(
  slide: Pick<LockableSlide, 'frontmatter'>,
): boolean {
  return slide.frontmatter?.hidden === true;
}

/** Whether a block can't be changed: locked itself, or on a locked slide (issue #172). */
export function isBlockLocked(
  slide: LockableSlide,
  block: BlockAnchor,
): boolean {
  return isSlideLocked(slide) || readLockedAttr(slide.source, block);
}

/** The flip values SPEC A13's `flip` attribute accepts, plus `'none'` for unset. */
export type FlipValue = 'none' | 'horizontal' | 'vertical' | 'both';

/**
 * Read a block's `flip` attribute (SPEC A13), or `'none'` (unmirrored, the
 * in-flow default) when it's unset or the block isn't a fenced-div wrapper at
 * all.
 */
export function readFlipAttr(source: string, block: BlockAnchor): FlipValue {
  const openLine = source.split('\n')[block.startLine]!;
  if (!CONTAINER_FENCE_OPEN.test(openLine)) return 'none';
  const match = openLine.match(ATTR_BLOCK);
  const token = match?.[1]!.split(/\s+/).find((t) => t.startsWith('flip='));
  if (!token) return 'none';
  const value = token.slice('flip='.length);
  return value === 'horizontal' || value === 'vertical' || value === 'both'
    ? value
    : 'none';
}

/**
 * Set a block's `flip` attribute (SPEC A13, issue #210) to `flip`, wrapping
 * the block in a fenced div (issue #117) the same way `setPositionAttrs`
 * does when it isn't one already. `flip === 'none'` (unmirrored, the in-flow
 * default) removes the token instead of writing an explicit `flip=none`, the
 * same "normal is left unsaid" rule `rotate=0`/`opacity=1` follow; when that
 * leaves an existing wrapper with no attributes left, the wrapper itself is
 * removed (mirroring `resetPositionAttrs`). Any other position/rotate/opacity
 * tokens already on an existing wrapper are left untouched -- the same
 * single-attribute shape `setOpacityAttr` already follows, since flip (like
 * opacity) has no on-canvas drag gesture to piggyback on.
 */
export function setFlipAttr(
  source: string,
  block: BlockAnchor,
  flip: FlipValue,
): string {
  const value = flip === 'none' ? null : flip;
  const lines = source.split('\n');
  const openLine = lines[block.startLine]!;

  if (CONTAINER_FENCE_OPEN.test(openLine)) {
    const nextOpenLine = setAttrToken(openLine, 'flip', value);
    if (BARE_FENCE.test(nextOpenLine)) {
      const before = lines.slice(0, block.startLine);
      const inner = lines.slice(block.startLine + 1, block.endLine);
      const after = lines.slice(block.endLine);
      return [...before, ...inner, ...after.slice(1)].join('\n');
    }
    lines[block.startLine] = nextOpenLine;
    return lines.join('\n');
  }

  if (value == null) return source;
  const before = lines.slice(0, block.startLine);
  const inner = lines.slice(block.startLine, block.endLine);
  const after = lines.slice(block.endLine);
  return [...before, `::: {flip=${value}}`, ...inner, ':::', ...after].join(
    '\n',
  );
}

/**
 * Read a block's `crop` attribute (SPEC A13, issue #209), or `null`
 * (uncropped, the whole image visible) when it's unset, malformed, or the
 * block isn't a fenced-div wrapper at all.
 */
export function readCropAttr(
  source: string,
  block: BlockAnchor,
): CropBox | null {
  const openLine = source.split('\n')[block.startLine]!;
  if (!CONTAINER_FENCE_OPEN.test(openLine)) return null;
  const attrs = openLine.match(ATTR_BLOCK)?.[1];
  if (!attrs) return null;
  const token = cropTokens(attrs)?.[0]?.[0].trimEnd();
  if (!token) return null;
  const value = token.slice('crop='.length).replace(/^"([^"]*)"$/, '$1');
  const parts = value
    .split(',')
    .map((part) => (part.trim() ? Number(part) : NaN));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }
  const [l, t, r, b] = parts as [number, number, number, number];
  if (l + r >= 100 || t + b >= 100) return null;
  return { l, t, r, b };
}

// Preserve a narrow visible strip if rounding would close it (SPEC A13).
function roundCropAxis(a: number, b: number): [number, number] {
  const x = round(a);
  const y = round(b);
  return x + y >= 100 && a + b < 100 ? [a, b] : [x, y];
}

/**
 * Set (or, when `crop` is `null`, remove) a block's `crop` attribute (SPEC
 * A13, issue #209), wrapping the block in a fenced div (issue #117) the same
 * way `setPositionAttrs` does when it isn't one already. `crop: null`
 * (uncropped, the in-flow default) removes the token instead of writing an
 * explicit `crop=0,0,0,0`, the same "normal is left unsaid" rule
 * `rotate=0`/`opacity=1`/`flip=none` follow; when that leaves an existing
 * wrapper with no attributes left, the wrapper itself is removed (mirroring
 * `resetPositionAttrs`). Any other position/rotate/opacity/flip tokens
 * already on an existing wrapper are left untouched -- the same
 * single-attribute shape `setOpacityAttr`/`setFlipAttr` follow, except crop
 * *does* have its own on-canvas gesture (`CropOverlay`, unlike
 * opacity/flip), which commits here only once, on confirm, not per
 * pointermove.
 */
export function setCropAttr(
  source: string,
  block: BlockAnchor,
  crop: CropBox | null,
): string {
  let value: string | null = null;
  if (crop && (crop.l || crop.t || crop.r || crop.b)) {
    const [l, r] = roundCropAxis(crop.l, crop.r);
    const [t, b] = roundCropAxis(crop.t, crop.b);
    value = [l, t, r, b].join(',');
  }
  const lines = source.split('\n');
  const openLine = lines[block.startLine]!;

  if (CONTAINER_FENCE_OPEN.test(openLine)) {
    const nextOpenLine = setAttrToken(openLine, 'crop', value);
    if (BARE_FENCE.test(nextOpenLine)) {
      const before = lines.slice(0, block.startLine);
      const inner = lines.slice(block.startLine + 1, block.endLine);
      const after = lines.slice(block.endLine);
      return [...before, ...inner, ...after.slice(1)].join('\n');
    }
    lines[block.startLine] = nextOpenLine;
    return lines.join('\n');
  }

  if (value == null) return source;
  const before = lines.slice(0, block.startLine);
  const inner = lines.slice(block.startLine, block.endLine);
  const after = lines.slice(block.endLine);
  return [...before, `::: {crop=${value}}`, ...inner, ':::', ...after].join(
    '\n',
  );
}

/**
 * Undo `setPositionAttrs`: strip `left`/`top`/`width`/`height`/`rotate` from a block's
 * fenced-div wrapper (the wrapper's opening line, at `block.startLine`). If
 * other attrs (`.class`/`#id`) remain on the fence, it's kept, patched in
 * place, the same as `setPositionAttrs` patches an existing wrapper. If
 * nothing but the position attrs was there, the wrapper is removed entirely
 * -- both its opening line and its matching closing `:::` line -- unwrapping
 * back to the plain block, since `replaceBlockText`'s line range never
 * reaches that closing line (see `isFencedWrapper`). A no-op, returning
 * `source` unchanged, when the block isn't a fenced wrapper or its opening
 * line carries no position tokens to strip.
 */
export function resetPositionAttrs(source: string, block: BlockAnchor): string {
  const lines = source.split('\n');
  const openLine = lines[block.startLine]!;
  if (!CONTAINER_FENCE_OPEN.test(openLine)) return source;

  const stripped = stripPositionTokens(openLine);
  if (stripped === openLine) return source;

  const before = lines.slice(0, block.startLine);
  const inner = lines.slice(block.startLine + 1, block.endLine);
  const after = lines.slice(block.endLine);

  if (BARE_FENCE.test(stripped)) {
    return [...before, ...inner, ...after.slice(1)].join('\n');
  }
  return [...before, stripped, ...inner, ...after].join('\n');
}

/**
 * True when `block`'s raw text (as `blockText` returns it) opens with a
 * fenced-div line (issue #117: `::: {...}`) -- i.e. the element the DOM
 * anchors at `block.anchor` is a wrapper `<div>` around some other content
 * (a drag/resize position wrapper, SPEC A13, or an author-written container
 * like `::: {.panes}`), not a plain content block itself. Note `blockText`'s
 * line range is the container's own opening token's `map`, which does not
 * extend to the matching closing `:::` line (that line is untouched "after"
 * content as far as `replaceBlockText` is concerned) -- only the opening
 * line is ever inspected/preserved, never a closing one.
 */
export function isFencedWrapper(source: string, block: BlockAnchor): boolean {
  const lines = blockText(source, block).split('\n');
  return lines.length >= 2 && CONTAINER_FENCE_OPEN.test(lines[0]!);
}

/** The authored table sizing lists (SPEC A48) on a table wrapper's opening fence line. */
export interface TableSizing {
  cols?: number[];
  rows?: number[];
}

const SIZING_ATTRS = {
  cols: 'col-widths',
  rows: 'row-heights',
} as const;

function sizingPattern(name: string): RegExp {
  return new RegExp(`(?<![\\w-])\\s*${name}=("[^"]*"|'[^']*'|[^\\s}]+)`);
}

/**
 * Read `col-widths`/`row-heights` (SPEC A48) off a fenced-div opening line.
 * The list is space- or comma-separated, with optional square brackets. A
 * value that is not a list of numbers (`auto`, `false`, something malformed)
 * is left out, so it is never rewritten.
 */
export function readTableSizing(openLine: string): TableSizing {
  const out: TableSizing = {};
  for (const key of ['cols', 'rows'] as const) {
    const m = openLine.match(sizingPattern(SIZING_ATTRS[key]));
    if (!m) continue;
    const body = m[1]!
      .replace(/^["']|["']$/g, '')
      .trim()
      .replace(/^\[([^\]]*)\]$/, '$1')
      .trim();
    if (!body) continue;
    const nums = body.split(/[\s,]+/).map(Number);
    if (nums.every((n) => Number.isFinite(n))) out[key] = nums;
  }
  return out;
}

/**
 * Write the given sizing lists back onto a fenced-div opening line, replacing
 * the attribute in place and leaving every other token alone. A list that is
 * `undefined` is left exactly as authored. Used when a table edit adds or
 * removes a row or column, so the lists keep matching the table (a count
 * mismatch is a build error).
 */
export function setTableSizing(openLine: string, sizing: TableSizing): string {
  let line = openLine;
  for (const key of ['cols', 'rows'] as const) {
    const list = sizing[key];
    if (!list) continue;
    const name = SIZING_ATTRS[key];
    const value = `"${list.map(round).join(' ')}"`;
    if (sizingPattern(name).test(line)) {
      line = line.replace(
        sizingPattern(name),
        (m) => `${m.match(/^\s*/)![0]}${name}=${value}`,
      );
    } else {
      line = setAttrToken(line, name, value);
    }
  }
  return line;
}

/**
 * Reconstruct a fenced-div-wrapped block's text (issue #129/#57) from
 * `innerText` -- the (possibly rich-edited) Markdown for its single content
 * child -- keeping the wrapper's own opening fence line untouched. Only
 * meaningful when `isFencedWrapper` is true; the counterpart for a plain
 * (unwrapped) block is a direct `replaceBlockText` call.
 */
export function wrapBlockText(
  source: string,
  block: BlockAnchor,
  innerText: string,
): string {
  const openLine = blockText(source, block).split('\n')[0]!;
  return [openLine, ...innerText.split('\n')].join('\n');
}
