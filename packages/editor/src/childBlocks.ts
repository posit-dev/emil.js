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

/** The child's attribute-block text (the inside of its opening line's `{...}`), e.g. `.column width=60`. */
export function readChildAttrs(source: string, child: BlockAnchor): string {
  const openLine = blockText(source, child).split('\n')[0] ?? '';
  return openLine.match(ATTR_BLOCK)?.[1]?.trim() ?? '';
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
