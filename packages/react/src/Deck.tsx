/**
 * The official React renderer entry (react.md §2). Renders a parsed `Deck` (or
 * Markdown source parsed via `@emiljs/core.parse`) to the identical contract
 * DOM the vanilla emitter produces (DESIGN 5.5): one `.emiljs` container
 * carrying `data-mode`/`lang`/`dir`/`tabindex`, a first-child visually-hidden
 * live region, then one `<section>` per slide (SPEC A1/A2/A7).
 *
 * In `mode="deck"` a controller (`useDeckController`) upgrades the container to
 * deck mode and drives navigation with the *same* logic `@emiljs/runtime` uses;
 * scroll/print stay the static artifact.
 *
 * Live edits (M4.c): the deck is held as state seeded from `source` and re-seeded
 * only when the `source` prop identity changes. `editSlide` applies a *structural*
 * update (a new `slides` array in which only the edited slide is a new object),
 * so the memoized `Slide`s keep referential identity and React reconciles just
 * the edited slide's subtree rather than remounting. `onChange` surfaces the new
 * `Deck`, which round-trips through `@emiljs/core.serialize` (DESIGN 5.8).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Deck as DeckModel, Mode, SlideConfig } from '@emiljs/core';
import {
  blockAnchors,
  containerStyleEntries,
  insertBlock as insertBlockInSource,
  mapIndexAfterMove,
  moveBlock as moveBlockInSource,
  moveSlide as moveSlideInDeck,
  parse,
  serialize,
} from '@emiljs/core';
import { CONTROL_CLASS, type RuntimeOptions } from '@emiljs/runtime';
import { DeckContext, type EmilDeckContext } from './context.js';
import { Slide } from './Slide.js';
import { styleObject } from './style.js';
import { useDeckController } from './useDeckController.js';

export interface DeckProps {
  /** Markdown source (parsed via `@emiljs/core.parse`) or a pre-parsed `Deck`. */
  source: string | DeckModel;
  /** Render mode; defaults to `scroll` (the static baseline). */
  mode?: Mode;
  /** Deck-mode runtime options (nav window, transition, autoplay, loop). */
  options?: RuntimeOptions;
  /** Trusted (false, default) passes raw HTML; sanitizing applies an allowlist. */
  sanitize?: boolean;
  /** Called with the updated `Deck` after a live edit (feeds the editor). */
  onChange?: (deck: DeckModel) => void;
  /**
   * Optional descendants (e.g. editor UI) rendered *outside* the `.emiljs`
   * contract container but *inside* the deck context, so they can consume
   * `useEmilDeck()`. Kept out of the container to preserve the minimal DOM.
   */
  children?: ReactNode;
}

const resolve = (source: string | DeckModel): DeckModel =>
  typeof source === 'string' ? parse(source) : source;

export function Deck({
  source,
  mode = 'scroll',
  options = {},
  sanitize = false,
  onChange,
  children,
}: DeckProps): React.JSX.Element {
  const [deck, setDeck] = useState<DeckModel>(() => resolve(source));

  // Re-seed from the prop only when its identity actually changes (an external
  // replacement), so in-component edits are not clobbered on every render.
  const sourceRef = useRef(source);
  useEffect(() => {
    if (sourceRef.current !== source) {
      sourceRef.current = source;
      setDeck(resolve(source));
    }
  }, [source]);

  const editSlide = useCallback(
    (index: number, nextSource: string) => {
      const slide = deck.slides[index];
      if (!slide || slide.source === nextSource) return;
      const slides = deck.slides.slice();
      // `blocks` (SPEC A12) is a line-range map into `source`: it must be
      // recomputed for the new source, or a second edit to this slide (a
      // repeat drag, or an in-place text edit after one) would splice
      // against stale line ranges from before this edit.
      slides[index] = {
        ...slide,
        source: nextSource,
        blocks: blockAnchors(nextSource),
      };
      const next: DeckModel = { ...deck, slides };
      setDeck(next);
      // Fired outside the state updater so StrictMode's double-invoke of the
      // updater cannot emit a duplicate onChange.
      onChange?.(next);
    },
    [deck, onChange],
  );

  const editSlideConfig = useCallback(
    (index: number, patch: Partial<SlideConfig>) => {
      const slide = deck.slides[index];
      if (!slide) return;
      const merged: Record<string, unknown> = {
        ...slide.frontmatter,
        ...patch,
      };
      for (const [key, value] of Object.entries(merged)) {
        if (value === undefined) delete merged[key];
      }
      const nextFrontmatter = Object.keys(merged).length > 0 ? merged : null;
      const slides = deck.slides.slice();
      slides[index] = { ...slide, frontmatter: nextFrontmatter };
      const draft: DeckModel = { ...deck, slides };
      // Round-trip through serialize/parse so the cascade re-resolves
      // (class/variant normalization, `defaults` merge) exactly as a fresh
      // parse would, rather than duplicating that logic here.
      const next = parse(serialize(draft));
      setDeck(next);
      onChange?.(next);
    },
    [deck, onChange],
  );

  const moveBlock = useCallback(
    (index: number, from: number, to: number) => {
      const slide = deck.slides[index];
      if (!slide) return;
      // `moveBlockInSource` is a pure line-splice; `editSlide` recomputes
      // `blocks` for the new source and handles the no-op/onChange plumbing,
      // the same as any other body write-back.
      editSlide(index, moveBlockInSource(slide.source, slide.blocks, from, to));
    },
    [deck, editSlide],
  );

  const insertBlock = useCallback(
    (index: number, markdown: string) => {
      const slide = deck.slides[index];
      if (!slide) return;
      // `insertBlockInSource` is a pure line-splice (always appends as the
      // new last block); `editSlide` recomputes `blocks` for the new source
      // and handles the no-op/onChange plumbing, the same as `moveBlock`.
      editSlide(
        index,
        insertBlockInSource(slide.source, slide.blocks, markdown),
      );
    },
    [deck, editSlide],
  );

  const lang = deck.frontmatter.lang ?? 'en';
  const dir = deck.frontmatter.dir ?? 'ltr';
  const total = deck.slides.length;

  const rootRef = useRef<HTMLDivElement>(null);
  // `rootRef.current` alone wouldn't reliably reach `ctx` below: it's a plain
  // ref, so attaching it doesn't schedule the re-render `ctx` needs to pick
  // up the now-non-null value. Mirroring it into state (as the editor's own
  // portal-target refs already do) guarantees that re-render happens right
  // after mount.
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null);
  const setRoot = useCallback((el: HTMLDivElement | null) => {
    rootRef.current = el;
    setRootEl(el);
  }, []);
  const deckMode = mode === 'deck';
  const controller = useDeckController(rootRef, total, deckMode, options);

  const moveSlide = useCallback(
    (from: number, to: number) => {
      const draft = moveSlideInDeck(deck, from, to);
      if (draft === deck) return;
      // Round-trip through serialize/parse, same as editSlideConfig: recomputes
      // positional ids/block anchors for the new order in one pass, rather
      // than patching them by hand for every slide the move shifted.
      const next = parse(serialize(draft));
      setDeck(next);
      // Keep focus on the same slide, not the same position: whatever slide
      // the viewer was looking at should stay in view even though the move
      // shifted every slide between `from` and `to` by one.
      const newIndex = mapIndexAfterMove(controller.state.index, from, to);
      if (newIndex !== controller.state.index) controller.go(newIndex);
      onChange?.(next);
    },
    [deck, onChange, controller],
  );

  const ctx: EmilDeckContext = {
    deck,
    rootEl,
    index: controller.state.index,
    step: controller.state.step,
    total: controller.total,
    steps: controller.steps,
    go: controller.go,
    next: controller.next,
    prev: controller.prev,
    nextStep: controller.nextStep,
    prevStep: controller.prevStep,
    editSlide,
    editSlideConfig,
    moveSlide,
    moveBlock,
    insertBlock,
  };

  return (
    <DeckContext.Provider value={ctx}>
      <div
        ref={setRoot}
        className="emiljs"
        data-mode={mode}
        lang={lang}
        dir={dir}
        tabIndex={0}
        style={styleObject(containerStyleEntries(deck))}
      >
        <div className="emiljs-live" aria-live="polite" aria-atomic="true" />
        {deck.slides.map((slide, i) => (
          <Slide
            key={slide.id}
            slide={slide}
            index={i}
            total={total}
            sanitize={sanitize}
          />
        ))}
        {deckMode && controller.autoplayActive && (
          <button
            type="button"
            className={CONTROL_CLASS}
            aria-label={
              controller.paused ? 'Resume auto-advance' : 'Pause auto-advance'
            }
            onClick={controller.toggleAutoplay}
          >
            {controller.paused ? 'Play' : 'Pause'}
          </button>
        )}
      </div>
      {children}
    </DeckContext.Provider>
  );
}
