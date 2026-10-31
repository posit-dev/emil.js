/**
 * The deck context (react.md §2). `<Deck>` provides it; children read the
 * current index/step/total, drive navigation via `useEmilDeck()`, and write
 * back slide edits via `editSlide`/`editSlideConfig` (the seam the
 * direct-manipulation editor builds on, DESIGN 5.8). A body write-back
 * (`editSlide`) produces a structurally-updated `Deck` (only the edited slide
 * is a new object) so React reconciles just that slide's subtree. A
 * frontmatter write-back (`editSlideConfig`) goes through `serialize`/`parse`
 * so the cascade re-resolves exactly as a fresh parse would, and surfaces
 * either way through `<Deck onChange>`.
 */
import { createContext, useContext } from 'react';
import type {
  Deck as DeckModel,
  DocumentConfig,
  SlideConfig,
} from '@emiljs/core';
import type { StepsApi } from '@emiljs/runtime';

export interface EmilDeckContext {
  /** The current parsed deck (read-only; write back via `editSlide`/`editSlideConfig`). */
  deck: DeckModel;
  /**
   * The `.emiljs` root DOM node this `<Deck>` rendered, or `null` before the
   * first paint. A slide's `id` is only unique *within* one `<Deck>` — a page
   * with more than one `<Deck>` instance (e.g. a live canvas next to preview
   * thumbnails) can have the same `id` on multiple `<section>`s, so any
   * DOM lookup by slide `id` (or by `data-emiljs-anchor` within a slide) must
   * be scoped to this root, never a bare `document.getElementById`/
   * `document.querySelector`.
   */
  rootEl: HTMLElement | null;
  index: number;
  step: number;
  total: number;
  /** Steps on the current slide. */
  steps: number;
  /** Behaviors that run on steps: the same API as the vanilla deck's `deck.steps`. */
  stepsApi: StepsApi;
  go(index: number): void;
  /** Jump to the slide at `index`, landing with step `step` (clamped to its range). */
  goToStep(index: number, step: number): void;
  next(): void;
  prev(): void;
  nextStep(): void;
  prevStep(): void;
  /** Open the presenter view (speaker notes, next-slide preview, timer), or bring it forward. Only in `mode="deck"`. */
  openPresenter(): void;
  /**
   * Replace the Markdown body of one slide, reconciling only its subtree.
   * Successive edits passing the same `coalesceKey` within a second of each
   * other share one undo step (e.g. repeated keyboard nudges).
   */
  editSlide(
    index: number,
    source: string,
    options?: { coalesceKey?: string },
  ): void;
  /**
   * Replace the Markdown body of several slides in one commit, so the whole
   * batch is a single undo step (e.g. a deck-wide replace-all). Entries whose
   * source is unchanged or whose index is out of range are skipped.
   */
  editSlides(edits: ReadonlyArray<{ index: number; source: string }>): void;
  /**
   * Merge a patch into one slide's authored frontmatter (`class`/`variant`/
   * `background`/`style`) and re-resolve the whole deck through
   * `serialize`/`parse`. A key set to `undefined` removes it.
   */
  editSlideConfig(index: number, patch: Partial<SlideConfig>): void;
  /**
   * Merge a patch into the document's authored frontmatter (`theme`/`style`/
   * `aspect`/…) and re-resolve the whole deck through `serialize`/`parse`,
   * mirroring `editSlideConfig` but at document scope. A key set to
   * `undefined` removes it. `style` lands on `deck.frontmatter.style`, which
   * `@emiljs/core`'s emitter already reads for the container's `--emiljs-*`
   * custom properties (SPEC A3), so a committed edit live-previews with no
   * further wiring.
   */
  editDocConfig(patch: Partial<DocumentConfig>): void;
  /**
   * Move the slide at `from` to `to`, shifting the slides between them, then
   * re-resolve the whole deck through `serialize`/`parse` (@emiljs/core's
   * `moveSlide`). A no-op for equal, negative, or out-of-range indices.
   * `index` is adjusted (via
   * `mapIndexAfterMove`) so the currently displayed slide stays in view: the
   * viewer keeps looking at the same slide even when it's the one whose
   * position changed underneath the old index.
   */
  moveSlide(from: number, to: number): void;
  /**
   * Insert a new slide, given its raw per-slide `frontmatter` (or `null`) and
   * Markdown `source`, immediately after `afterIndex`, then re-resolve the
   * whole deck through `serialize`/`parse` (`@emiljs/core`'s
   * `insertSlideAfter`) — same pattern as `moveSlide`, needed because the
   * inserted slide's `id`/cascaded `config` can only be correctly computed
   * once the whole deck's resulting order is known. A narrow, #271-specific
   * slice of issue #126's fuller add/delete/duplicate-slide feature: just
   * enough for a layout-skeleton picker (SPEC A27) to drop a chosen skeleton
   * into the deck. Lands focus on the newly inserted slide. A no-op for an
   * out-of-range `afterIndex`.
   */
  insertSlideAfter(
    afterIndex: number,
    frontmatter: SlideConfig | null,
    source: string,
  ): void;
  /**
   * Duplicate the slide at `index` (issue #126), inserting the copy
   * immediately after the original (`@emiljs/core`'s `duplicateSlide`) and
   * landing focus on it. A no-op for an out-of-range `index`.
   */
  duplicateSlide(index: number): void;
  /**
   * Remove the slide at `index` (issue #126, `@emiljs/core`'s `removeSlide`).
   * A no-op for an out-of-range `index` or when it is the deck's only slide.
   * Focus stays on the same slide, or moves to the slide that took the removed
   * one's place (or the new last slide) when the current slide is removed.
   */
  removeSlide(index: number): void;
  /**
   * Move the block at `from` to `to` within the slide at `index`, splicing
   * the underlying Markdown text (`@emiljs/core`'s `moveBlock`) and
   * re-deriving `blocks` via the same `editSlide` seam a body write-back
   * already uses. Block array order is a slide's only ordering concept, so
   * this is simultaneously a reading-order and (for absolutely-positioned
   * blocks) a stacking-order change. A no-op for equal, negative, or
   * out-of-range indices.
   */
  moveBlock(index: number, from: number, to: number): void;
  /**
   * Append `markdown` as a new last block on the slide at `index` (the "add
   * element" menu, issue #133 — insertion always lands at the end), splicing
   * the underlying Markdown text (`@emiljs/core`'s `insertBlock`) and
   * re-deriving `blocks` via the same `editSlide` seam a body write-back
   * already uses. A no-op for an out-of-range `index`.
   */
  insertBlock(index: number, markdown: string): void;
  /**
   * Remove the block at `blockIndex` from the slide at `index` (issue #202 —
   * the element-list delete feature), splicing the underlying Markdown text
   * (`@emiljs/core`'s `removeBlock`) and re-deriving `blocks` via the same
   * `editSlide` seam a body write-back already uses. A no-op for an
   * out-of-range `index` or `blockIndex`.
   */
  removeBlock(index: number, blockIndex: number | readonly number[]): void;
  /**
   * Revert to the `Deck` before the most recent committed edit (issue #130).
   * A no-op when `canUndo` is false. Every `editSlide`/`editSlideConfig`/
   * `moveSlide` commit pushes the deck it's replacing onto the undo stack and
   * clears the redo stack, so this always undoes exactly one committed edit,
   * never a batch of unrelated ones.
   */
  undo(): void;
  /** Reapply the most recently undone edit. A no-op when `canRedo` is false. */
  redo(): void;
  /** Whether `undo()` would do anything. */
  canUndo: boolean;
  /** Whether `redo()` would do anything. */
  canRedo: boolean;
}

export const DeckContext = createContext<EmilDeckContext | null>(null);

/** Access the enclosing `<Deck>`'s navigation state and edit controls. */
export function useEmilDeck(): EmilDeckContext {
  const ctx = useContext(DeckContext);
  if (!ctx) {
    throw new Error('useEmilDeck must be used within a <Deck>');
  }
  return ctx;
}
