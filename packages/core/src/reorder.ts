/**
 * Structural, UI-independent deck edits (DESIGN 5.8, 5.11): pure functions
 * over the parsed `Deck` that a caller re-serializes to write back to source.
 * No React/editor dependency, so an MCP tool, the CLI, or a test can call the
 * same primitive the editor's write-back layer uses.
 */
import { blockAnchors } from './render.js';
import type { BlockAnchor } from './render.js';
import type { Deck, Slide } from './types.js';

/**
 * Moves the slide at `from` to `to`, shifting the slides between them.
 * Out-of-range or no-op indices return `deck` unchanged.
 */
export function moveSlide(deck: Deck, from: number, to: number): Deck {
  const { slides } = deck;
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= slides.length ||
    to >= slides.length
  ) {
    return deck;
  }

  const next = slides.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);

  return { ...deck, slides: next };
}

/**
 * Inserts a new slide (given raw per-slide `frontmatter` + Markdown `source`,
 * the same two pieces `serialize`'s `buildSlideBlocks` reads) immediately
 * after `afterIndex` (a narrow, #271-specific slice of issue #126's full
 * add/delete/duplicate feature: just enough for a layout-skeleton picker to
 * drop a chosen skeleton into the deck). `id`/`config`/`blocks` on the
 * inserted slide are placeholders a caller re-derives by round-tripping the
 * result through `serialize`/`parse` (the same pattern `moveSlide` callers
 * already use) — this function doesn't recompute them itself since it has no
 * way to assign correct positional ids without seeing the whole deck's
 * resulting order, which a serialize/parse pass already does for free.
 * Out-of-range `afterIndex` returns `deck` unchanged.
 */
export function insertSlideAfter(
  deck: Deck,
  afterIndex: number,
  frontmatter: Record<string, unknown> | null,
  source: string,
): Deck {
  const { slides } = deck;
  if (afterIndex < 0 || afterIndex >= slides.length) return deck;

  const inserted: Slide = {
    id: '',
    config: { class: [], variant: [] },
    source,
    frontmatter,
    blocks: blockAnchors(source),
  };
  const next = slides.slice();
  next.splice(afterIndex + 1, 0, inserted);
  return { ...deck, slides: next };
}

/**
 * Removes the slide at `index` (issue #126). A deck always keeps at least one
 * slide, so removing the only slide, like an out-of-range `index`, returns
 * `deck` unchanged. Callers re-derive positional `id`s by round-tripping the
 * result through `serialize`/`parse`, same as `moveSlide`.
 */
export function removeSlide(deck: Deck, index: number): Deck {
  const { slides } = deck;
  if (index < 0 || index >= slides.length || slides.length <= 1) return deck;
  return { ...deck, slides: slides.filter((_, i) => i !== index) };
}

/**
 * Duplicates the slide at `index` (issue #126), inserting the copy
 * immediately after the original: same raw `frontmatter` and `source`, so the
 * serialized diff is just the cloned block. `id`/`config` on the copy are
 * placeholders re-derived by a `serialize`/`parse` round-trip, as with
 * `insertSlideAfter`. Out-of-range `index` returns `deck` unchanged.
 */
export function duplicateSlide(deck: Deck, index: number): Deck {
  const original = deck.slides[index];
  if (!original) return deck;
  return insertSlideAfter(
    deck,
    index,
    original.frontmatter ? { ...original.frontmatter } : null,
    original.source,
  );
}

/**
 * Where index `p` in the pre-move slide order ends up after a
 * `moveSlide(deck, from, to)` call with the same `from`/`to`. Lets a caller
 * that's tracking a slide by position (e.g. the currently displayed index)
 * follow the same slide across the move instead of landing on whatever slide
 * now occupies its old position.
 */
export function mapIndexAfterMove(p: number, from: number, to: number): number {
  if (from === to) return p;
  if (p === from) return to;
  if (from < to) return p > from && p <= to ? p - 1 : p;
  return p >= to && p < from ? p + 1 : p;
}

/**
 * Moves the block at `from` to `to` within a slide's `blocks` (SPEC A12,
 * source order), splicing the corresponding text in `source`. Array order is
 * the only ordering concept a block has: it's simultaneously document/
 * reading order and, for absolutely-positioned blocks, paint/stacking order,
 * so this one primitive serves both "swap two elements" and "change layering"
 * (the element-list drag-reorder feature this backs).
 *
 * Each block's own lines (`startLine`..`endLine`, no separator attached) are
 * extracted, reordered by splicing (mirroring `moveSlide`'s array splice),
 * and rejoined with a single canonical blank line between every pair —
 * never reusing whichever original gap happened to sit next to a block, since
 * only non-first blocks originally had one to reuse: naively carrying a
 * "leading gap" along with each block breaks the moment the *original* first
 * block (which never had one) lands somewhere other than first. A fixed
 * separator at every seam, old or newly created by the move, sidesteps that
 * asymmetry entirely, the same way `moveSlide` doesn't preserve the original
 * slide separator at its own seam, instead imposing its own on write-back.
 * Content before the first block or after the last (rare — e.g. stray
 * leading/trailing blank lines) is kept verbatim, outside the reordered
 * sequence. Out-of-range or no-op indices return `source` unchanged.
 *
 * A fenced-div wrapper (issue #117; e.g. `::: {.aside}`) is a block whose
 * `endLine` — by the same convention `@emiljs/editor`'s `blocks.ts` documents
 * for `replaceBlockText`/`resetPositionAttrs` — covers only its *opening*
 * fence line, not its inner content or matching closing `:::`; those sit in
 * what looks like ordinary "gap" territory between it and the next block.
 * Since this function discards all inter-block gaps (replacing every seam
 * with a canonical blank line, above), naively trusting `endLine` here would
 * silently drop a moved wrapper's inner content and closing fence. `footer`
 * below detects that case (the opening line matches the fence pattern) and
 * extends the block's own span by one line to also claim its closing fence,
 * so the whole wrapper — not just its opening line — travels with the move.
 */
const CONTAINER_FENCE_OPEN = /^\s*:{3,}/;

/** One past a block's true last line: `endLine`, or `endLine + 1` if the block opens with a fenced-div fence (see `moveBlock`'s doc comment) — the assumption `@emiljs/editor`'s `resetPositionAttrs` also makes, that the matching closing fence sits at exactly `lines[endLine]`. */
function blockFooter(lines: string[], block: BlockAnchor): number {
  return CONTAINER_FENCE_OPEN.test(lines[block.startLine] ?? '')
    ? block.endLine + 1
    : block.endLine;
}

export function moveBlock(
  source: string,
  blocks: BlockAnchor[],
  from: number,
  to: number,
): string {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= blocks.length ||
    to >= blocks.length
  ) {
    return source;
  }

  const lines = source.split('\n');
  const preamble = lines.slice(0, blocks[0]!.startLine);
  const trailing = lines.slice(blockFooter(lines, blocks[blocks.length - 1]!));
  const blockLines = blocks.map((block) =>
    lines.slice(block.startLine, blockFooter(lines, block)),
  );

  const nextBlockLines = blockLines.slice();
  const [moved] = nextBlockLines.splice(from, 1);
  nextBlockLines.splice(to, 0, moved!);

  const body = nextBlockLines.flatMap((chunk, i) =>
    i === 0 ? chunk : ['', ...chunk],
  );

  return [...preamble, ...body, ...trailing].join('\n');
}

/**
 * Appends `markdown` as a new last block in a slide's `source` (the
 * "add element" menu, issue #133 — insertion always lands at the end, never
 * at an arbitrary position). Existing blocks and the gaps between them are
 * left untouched; only the seam after the current last block is normalized
 * to a single canonical blank line before the new content, the same
 * fixed-separator convention `moveBlock` imposes at every seam it creates.
 * Trailing content after the last block (rare — stray trailing blank lines)
 * is preserved, appearing after the newly inserted block.
 *
 * Reuses `blockFooter` so appending after a fenced-div wrapper (issue #117)
 * lands past its closing `:::` fence rather than inside it.
 *
 * An empty slide (`blocks.length === 0`) has no anchor to measure a seam
 * from; `markdown` becomes the whole source, or is appended after existing
 * non-block content (e.g. stray whitespace) with a canonical blank-line
 * separator.
 */
/**
 * Removes the block at `index` from a slide's `blocks`, splicing the
 * corresponding text out of `source` (issue #202 — the element-list delete
 * feature this backs). Reuses `blockFooter` so a fenced-div wrapper (issue
 * #117) is removed whole, including its closing `:::` fence, mirroring
 * `moveBlock`'s handling of the same case. The removed block's own seam
 * (the canonical blank line `moveBlock`/`insertBlock` already impose between
 * every pair of blocks) is removed along with it, so deleting a middle block
 * leaves its neighbors separated by exactly one blank line rather than two.
 * Out-of-range indices return `source` unchanged.
 */
export function removeBlock(
  source: string,
  blocks: BlockAnchor[],
  index: number | readonly number[],
): string {
  const drop = new Set(
    (typeof index === 'number' ? [index] : index).filter(
      (i) => i >= 0 && i < blocks.length,
    ),
  );
  if (drop.size === 0) return source;

  const lines = source.split('\n');
  const preamble = lines.slice(0, blocks[0]!.startLine);
  const trailing = lines.slice(blockFooter(lines, blocks[blocks.length - 1]!));
  const blockLines = blocks.map((block) =>
    lines.slice(block.startLine, blockFooter(lines, block)),
  );

  const remaining = blockLines.filter((_, i) => !drop.has(i));
  const body = remaining.flatMap((chunk, i) =>
    i === 0 ? chunk : ['', ...chunk],
  );

  return [...preamble, ...body, ...trailing].join('\n');
}

/**
 * Layers one layout-skeleton deck's named slides (SPEC A27, `layout-name`
 * frontmatter) on top of another's, for issue #279's baseline-plus-theme
 * picker: `base` (conventionally `@emiljs/themes`'s theme-agnostic
 * `shared.template.md`) supplies every skeleton a theme doesn't define itself,
 * and any `overrides` slide sharing a `layout-name` with a `base` slide
 * replaces it in place (same position in the merged order) rather than
 * duplicating it — a theme only needs to author the skeletons it wants to
 * customize, not the full reference set. `overrides` slides with a
 * `layout-name` `base` doesn't have are appended after all of `base`'s slides,
 * in their own relative order. Slides with no `layout-name` in either deck
 * (ordinary, non-skeleton content) are dropped, matching A27's own framing of
 * `layout-name` as the only thing that makes a slide a picker entry.
 */
export function mergeLayoutSkeletons(base: Deck, overrides: Deck): Deck {
  const named = (deck: Deck): [string, Slide][] =>
    deck.slides.flatMap((slide) => {
      const name = slide.frontmatter?.['layout-name'];
      return typeof name === 'string' ? ([[name, slide]] as const) : [];
    });

  const merged = new Map(named(base));
  for (const [name, slide] of named(overrides)) merged.set(name, slide);

  return { ...base, slides: [...merged.values()] };
}

export function insertBlock(
  source: string,
  blocks: BlockAnchor[],
  markdown: string,
): string {
  if (blocks.length === 0) {
    return source.trim() === ''
      ? markdown
      : `${source.replace(/\s+$/, '')}\n\n${markdown}`;
  }

  const lines = source.split('\n');
  const footer = blockFooter(lines, blocks[blocks.length - 1]!);
  const body = lines.slice(0, footer);
  const trailing = lines.slice(footer);

  return [...body, '', ...markdown.split('\n'), ...trailing].join('\n');
}
