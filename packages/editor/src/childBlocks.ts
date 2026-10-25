/**
 * Selecting and editing an individual `.column`/`.row` child (issue #248).
 *
 * SPEC A12/A14 give only a fenced div's top-level block a
 * `data-emiljs-anchor`; the `.column`/`.row` divs inside a `.columns`/`.rows`
 * wrapper are deliberately not anchored. This is the editor-only addressing
 * scheme the issue proposes instead of a contract change: a child is
 * `(parent anchor, child index)`, where the index is the child's position
 * among the wrapper's direct children. `nestedTextRegions` (re-parsing the
 * wrapper's own source) gives each child's own line range in source order,
 * and the rendered DOM's `wrapperEl.children` is the same order (the same
 * positional match `BlockTextEditor`'s `resolveEditTarget` already relies on).
 *
 * Only a wrapper whose own fence carries a recognized structural class
 * (`.columns`/`.rows`) exposes children this way: not a blanket
 * anchor-everything change, which A12 deliberately avoids for arbitrary
 * nested content.
 *
 * Write-back reuses `replaceBlockText` (blocks.ts) on the child's own opening
 * fence line, so it goes through `editSlide` exactly like every other
 * block-level edit.
 */
import { nestedTextRegions, type BlockAnchor } from '@emiljs/core';
import { blockText, replaceBlockText } from './blocks.js';

/** A wrapper class that makes its direct children individually selectable, and the class each of those children is expected to carry. */
const STRUCTURAL_CHILD_CLASS: Record<string, string> = {
  columns: 'column',
  rows: 'row',
};

const ATTR_BLOCK = /\{([^{}]*)\}\s*$/;
const FENCE_OPEN = /^(\s*:{3,})/;

/** The class tokens (without the dot) in a fence line's trailing `{...}`. */
function classesOf(line: string): string[] {
  const match = line.match(ATTR_BLOCK);
  if (!match) return [];
  return match[1]!
    .split(/\s+/)
    .filter((t) => t.startsWith('.'))
    .map((t) => t.slice(1));
}

/**
 * The class a child of `block` must keep (`column` for a `.columns`
 * wrapper, `row` for `.rows`), or `null` when `block` isn't a structural
 * wrapper at all.
 */
export function structuralChildClass(
  source: string,
  block: BlockAnchor,
): string | null {
  const openLine = source.split('\n')[block.startLine] ?? '';
  if (!FENCE_OPEN.test(openLine)) return null;
  for (const cls of classesOf(openLine)) {
    const child = STRUCTURAL_CHILD_CLASS[cls];
    if (child) return child;
  }
  return null;
}

/**
 * Each direct fenced-div child of a `.columns`/`.rows` wrapper, as its own
 * line range (opening fence line through its last content line, same shape
 * as a `BlockAnchor`'s), in source order. Empty when `block` isn't a
 * structural wrapper. Non-div children (a stray paragraph between columns)
 * are skipped, so an index into this list is *not* an index into
 * `wrapperEl.children` unless every child is a fenced div; use
 * `structuralChildEls` for the DOM side.
 */
export function structuralChildren(
  source: string,
  block: BlockAnchor,
): BlockAnchor[] {
  if (!structuralChildClass(source, block)) return [];
  const lines = source.split('\n');
  return nestedTextRegions(source, block)
    .filter((r) => FENCE_OPEN.test(lines[r.startLine] ?? ''))
    .map((r) => ({ anchor: block.anchor, ...r }));
}

/** The wrapper's direct DOM children that correspond to `structuralChildren`'s entries, in the same order. */
export function structuralChildEls(
  source: string,
  block: BlockAnchor,
  wrapperEl: Element,
): Element[] {
  const cls = structuralChildClass(source, block);
  if (!cls) return [];
  const els = Array.from(wrapperEl.children).filter((el) =>
    el.classList.contains(cls),
  );
  return els.length === structuralChildren(source, block).length ? els : [];
}

/** The longest run of colons that opens or closes a fence in `markdown` (0 when it has none). */
function maxFenceLength(markdown: string): number {
  let max = 0;
  for (const line of markdown.split('\n')) {
    const m = line.match(/^\s*(:{3,})/);
    if (m) max = Math.max(max, m[1]!.length);
  }
  return max;
}

/** The index of the line that closes the fence opened at `open` (the first later line of only colons, at least as long as the opener), or -1. */
function closingFenceLine(lines: string[], open: number): number {
  const len = lines[open]!.match(FENCE_OPEN)![1]!.trim().length;
  for (let i = open + 1; i < lines.length; i++) {
    const m = lines[i]!.match(/^\s*(:{3,})\s*$/);
    if (m && m[1]!.length >= len) return i;
  }
  return -1;
}

function setFenceLength(line: string, length: number): string {
  return line.replace(/^(\s*):{3,}/, `$1${':'.repeat(length)}`);
}

/**
 * Appends `markdown` as the last block inside `child`, a `.column`/`.row` of
 * `block`'s wrapper (issue #369), before the child's closing fence, separated
 * from the content above by one blank line.
 *
 * Fences must shrink with nesting depth (A14), so when `markdown` carries
 * fences of its own (a nested `.columns`) the child's fence is lengthened to
 * exceed them, and the wrapper's to exceed the child's. Sibling children keep
 * their fences: a shorter fence only has to nest inside a longer one.
 */
export function insertIntoChild(
  source: string,
  block: BlockAnchor,
  child: BlockAnchor,
  markdown: string,
): string {
  const lines = source.split('\n');
  const childClose = closingFenceLine(lines, child.startLine);
  const wrapperClose = closingFenceLine(lines, block.startLine);
  if (childClose === -1 || wrapperClose === -1) return source;

  const inserted = markdown.split('\n');
  const need = maxFenceLength(markdown) + 1;
  const childLen = lines[child.startLine]!.match(FENCE_OPEN)![1]!.trim().length;
  if (need > childLen) {
    lines[child.startLine] = setFenceLength(lines[child.startLine]!, need);
    lines[childClose] = setFenceLength(lines[childClose]!, need);
    const wrapperLen =
      lines[block.startLine]!.match(FENCE_OPEN)![1]!.trim().length;
    if (wrapperLen <= need) {
      lines[block.startLine] = setFenceLength(
        lines[block.startLine]!,
        need + 1,
      );
      lines[wrapperClose] = setFenceLength(lines[wrapperClose]!, need + 1);
    }
  }

  lines.splice(childClose, 0, '', ...inserted);
  return lines.join('\n');
}

/** The child's attribute-block text (the inside of its opening line's `{...}`), e.g. `.column width=60`. */
export function readChildAttrs(source: string, child: BlockAnchor): string {
  const openLine = blockText(source, child).split('\n')[0] ?? '';
  return openLine.match(ATTR_BLOCK)?.[1]?.trim() ?? '';
}

/** `attrs` with its `width=` token set to `width` (appended when absent). */
function withWidth(attrs: string, width: number): string {
  const token = `width=${Math.round(width * 100) / 100}`;
  const tokens = attrs.split(/\s+/).filter(Boolean);
  const at = tokens.findIndex((t) => t.startsWith('width='));
  if (at === -1) tokens.push(token);
  else tokens[at] = token;
  return tokens.join(' ');
}

/**
 * Sets the `width` ratio (A13's attribute, reused as the flex-basis share of a
 * `.column`/`.row`, issue #249) of several children of `block`'s wrapper in
 * one edit, keyed by child index. Only each child's opening fence line
 * changes, so the line count and every child range stay valid across the
 * whole batch.
 */
export function setChildWidths(
  source: string,
  block: BlockAnchor,
  widths: ReadonlyMap<number, number>,
): string {
  const cls = structuralChildClass(source, block);
  if (!cls) return source;
  const children = structuralChildren(source, block);
  let next = source;
  for (const [index, width] of widths) {
    const child = children[index];
    if (!child) continue;
    next = setChildAttrs(
      next,
      child,
      withWidth(readChildAttrs(next, child), width),
      cls,
    );
  }
  return next;
}

/**
 * Replace the child's attribute block with `attrs` (the text inside the
 * braces). The structural class (`.column`/`.row`) is always kept, prepended
 * when `attrs` dropped it, since a child without it silently stops being a
 * column/row. Everything else on the fence (the colons) and every other
 * line of the child is untouched.
 */
export function setChildAttrs(
  source: string,
  child: BlockAnchor,
  attrs: string,
  requiredClass: string,
): string {
  const lines = blockText(source, child).split('\n');
  const open = lines[0] ?? '';
  const fence = open.match(FENCE_OPEN)?.[1];
  if (!fence) return source;
  const tokens = attrs.split(/\s+/).filter(Boolean);
  if (!tokens.includes(`.${requiredClass}`)) {
    tokens.unshift(`.${requiredClass}`);
  }
  lines[0] = `${fence} {${tokens.join(' ')}}`;
  return replaceBlockText(source, child, lines.join('\n'));
}
