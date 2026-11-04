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
 *
 * Undo/redo (issue #130): every committed edit funnels through one `commit`
 * seam that pushes an undo checkpoint and clears the redo stack, so
 * `undo`/`redo` (exposed via `useEmilDeck()`, plus Ctrl/Cmd+Z and
 * Shift+Ctrl/Cmd+Z on the root element) work uniformly across drag/resize,
 * in-place text, slide config, and reordering.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  Deck as DeckModel,
  DocumentConfig,
  ExtensionRegistry,
  Mode,
  SlideConfig,
} from '@emiljs/core';
import {
  blockAnchors,
  containerStyleEntries,
  duplicateSlide as duplicateSlideInDeck,
  extensionCss,
  insertBlock as insertBlockInSource,
  insertSlideAfter as insertSlideAfterInDeck,
  mapIndexAfterMove,
  moveBlock as moveBlockInSource,
  moveSlide as moveSlideInDeck,
  parse,
  removeBlock as removeBlockInSource,
  removeSlide as removeSlideInDeck,
  renderDefaults,
  serialize,
} from '@emiljs/core';
import {
  CONTROL_CLASS,
  isEditableTarget,
  type RuntimeOptions,
} from '@emiljs/runtime';
import { DeckContext, type EmilDeckContext } from './context.js';
import {
  BUNDLED_THEME_CSS,
  CORE_BASE_CSS,
  THEMES_DEFAULT_CSS,
  THEMES_RULES_CSS,
  VOCABULARY_CSS,
} from './generated/themeCss.js';
import { Slide } from './Slide.js';
import { styleObject } from './style.js';
import { useDeckController } from './useDeckController.js';

/**
 * The `id` a single `<style>` tag is upserted under in `document.head`
 * (`injectThemeCss` below): every mounted `<Deck>` on the page shares it
 * rather than each appending its own, since the always-loaded layer is
 * identical CSS regardless of which deck last wrote it (the CLI has the same
 * one-document-one-theme assumption). Last-mounted (or last-updated)
 * `vocabulary` setting wins if multiple decks with different opt-outs share a
 * page; that's an edge case the CLI itself doesn't need to handle either
 * (one document, one frontmatter).
 */
const THEME_STYLE_ID = 'emiljs-theme-css';
/** The `<style>` the deck's extensions' layered CSS is upserted under. */
const EXTENSION_STYLE_ATTR = 'data-emiljs-extension-css';

/** Edits sharing a `coalesceKey` closer together than this merge into one undo step. */
const COALESCE_WINDOW_MS = 1000;

/**
 * Mirrors `@emiljs/cli`'s `alwaysLoadedCss()` (packages/cli/src/theme.ts,
 * issue #74): `base.css`, then the shared theme rules + default token
 * values, then the bundled class vocabulary unless `vocabulary: false`
 * opts it out. A `theme:` naming a bundled theme (`dark`, `editorial`, ...) is
 * layered on top in the order listed, last wins, as the CLI does, from CSS
 * embedded at build time. A local `.css` path or an npm package specifier stays
 * the consumer's own concern (react/README.md's CSS section): resolving one
 * needs a filesystem/module read the CLI does at build time in Node, which a
 * browser bundle can't do, so those names are skipped here.
 */
function alwaysLoadedCss(
  vocabulary: boolean,
  themes: readonly string[],
): string {
  const layers = [CORE_BASE_CSS, THEMES_RULES_CSS, THEMES_DEFAULT_CSS];
  if (vocabulary) layers.push(VOCABULARY_CSS);
  for (const name of themes) {
    const css = BUNDLED_THEME_CSS[name];
    if (css !== undefined) layers.push(css);
  }
  return layers.join('\n');
}

/**
 * Upsert the always-loaded CSS layer into `document.head` as a plain
 * `<style>` tag. Called from a `useEffect` (below), so it never runs during
 * `renderToStaticMarkup` (react.md §6's SSR story): the static contract DOM
 * stays byte-identical to the vanilla emitter's (the conformance oracle's
 * load-bearing guarantee, react/README.md), and this is a client-side
 * progressive enhancement on top of it, same spirit as deck-mode JS itself
 * (DESIGN 5.2). Left in place on unmount: harmless to leave styled, and
 * avoids a flash-of-unstyled-content if another `<Deck>` mounts next.
 */
function injectThemeCss(vocabulary: boolean, themes: readonly string[]): void {
  let style = document.getElementById(
    THEME_STYLE_ID,
  ) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = THEME_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = alwaysLoadedCss(vocabulary, themes);
}

export interface DeckProps {
  /** Markdown source (parsed via `@emiljs/core.parse`) or a pre-parsed `Deck`. */
  source: string | DeckModel;
  /** Render mode; defaults to `scroll` (the static baseline). */
  mode?: Mode;
  /** Deck-mode runtime options (nav window, transition, autoplay, loop). */
  options?: RuntimeOptions;
  /** Trusted (false, default) passes raw HTML; sanitizing applies an allowlist. */
  sanitize?: boolean;
  /**
   * The deck's extensions, composed by the host (`createExtensionRegistry` in
   * `@emiljs/core`): their build halves render every slide, and their
   * `markdownIt` rules are seen by the parser that finds the editor's blocks.
   * Their runtime halves go in `options.extensions`.
   */
  extensions?: ExtensionRegistry;
  /** Called with the updated `Deck` after a live edit (feeds the editor). */
  onChange?: (deck: DeckModel) => void;
  /**
   * Optional descendants (e.g. editor UI) rendered *outside* the `.emiljs`
   * contract container but *inside* the deck context, so they can consume
   * `useEmilDeck()`. Kept out of the container to preserve the minimal DOM.
   */
  children?: ReactNode;
}

const resolve = (
  source: string | DeckModel,
  extensions?: ExtensionRegistry,
): DeckModel =>
  typeof source === 'string' ? parse(source, extensions) : source;

export function Deck({
  source,
  mode = 'scroll',
  options = {},
  sanitize = false,
  extensions,
  onChange,
  children,
}: DeckProps): React.JSX.Element {
  const [deck, setDeck] = useState<DeckModel>(() =>
    resolve(source, extensions),
  );

  // Undo/redo history (issue #130). Plain refs, not state: the stacks
  // themselves don't need to trigger a render, only `canUndo`/`canRedo` do,
  // and every mutator below (`commit`/`undo`/`redo`) already calls `setDeck`,
  // which re-renders `Deck` and re-reads `.length` off these anyway.
  const pastRef = useRef<DeckModel[]>([]);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);
  const futureRef = useRef<DeckModel[]>([]);
  // `insertSlideAfter`'s "land on the new slide" index, applied in an effect
  // (below) rather than synchronously at the call site: `controller.go` at
  // that point still closes over the *pre-insert* `total` (this render's
  // `useDeckController` call hasn't re-run yet), so a slide inserted at the
  // end would be an out-of-range index against the stale total and get
  // clamped back — the same "wait for the DOM/state this needs to already
  // reflect the edit" shape as `AddElementMenu`'s `pendingScrollAnchorRef`.
  const pendingGoIndexRef = useRef<number | null>(null);

  // Re-seed from the prop only when its identity actually changes (an external
  // replacement), so in-component edits are not clobbered on every render.
  const sourceRef = useRef(source);
  useEffect(() => {
    if (sourceRef.current !== source) {
      sourceRef.current = source;
      setDeck(resolve(source, extensions));
      // A different deck's history shouldn't be undoable into from this one.
      pastRef.current = [];
      futureRef.current = [];
    }
  }, [source]);

  // Every committed edit (editSlide/editSlideConfig/moveSlide) funnels
  // through here: it's the one place that pushes the undo checkpoint,
  // clears the redo stack (a fresh edit prunes any undone-then-abandoned
  // branch, same as every other editor's undo tree), and fires `onChange`.
  const commit = useCallback(
    (next: DeckModel, coalesceKey?: string) => {
      const now = Date.now();
      const last = lastCoalesceRef.current;
      const coalesce =
        coalesceKey !== undefined &&
        last !== null &&
        last.key === coalesceKey &&
        now - last.at < COALESCE_WINDOW_MS &&
        pastRef.current.length > 0;
      lastCoalesceRef.current =
        coalesceKey !== undefined ? { key: coalesceKey, at: now } : null;
      if (!coalesce) pastRef.current.push(deck);
      futureRef.current = [];
      setDeck(next);
      // Fired outside the state updater so StrictMode's double-invoke of the
      // updater cannot emit a duplicate onChange.
      onChange?.(next);
    },
    [deck, onChange],
  );

  const undo = useCallback(() => {
    lastCoalesceRef.current = null;
    const prev = pastRef.current.pop();
    if (!prev) return;
    futureRef.current.push(deck);
    setDeck(prev);
    onChange?.(prev);
  }, [deck, onChange]);

  const redo = useCallback(() => {
    lastCoalesceRef.current = null;
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(deck);
    setDeck(next);
    onChange?.(next);
  }, [deck, onChange]);

  const canUndo = pastRef.current.length > 0;
  const canRedo = futureRef.current.length > 0;

  const editSlide = useCallback(
    (index: number, nextSource: string, options?: { coalesceKey?: string }) => {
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
        blocks: blockAnchors(nextSource, extensions),
      };
      const next: DeckModel = { ...deck, slides };
      commit(next, options?.coalesceKey);
    },
    [deck, commit],
  );

  const editSlides = useCallback(
    (edits: ReadonlyArray<{ index: number; source: string }>) => {
      const slides = deck.slides.slice();
      let changed = false;
      for (const { index, source } of edits) {
        const slide = slides[index];
        if (!slide || slide.source === source) continue;
        slides[index] = {
          ...slide,
          source,
          blocks: blockAnchors(source, extensions),
        };
        changed = true;
      }
      if (changed) commit({ ...deck, slides });
    },
    [deck, commit],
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
      const next = parse(serialize(draft), extensions);
      commit(next);
    },
    [deck, commit],
  );

  const editDocConfig = useCallback(
    (patch: Partial<DocumentConfig>) => {
      const merged: Record<string, unknown> = {
        ...deck.frontmatter,
        ...patch,
      };
      for (const [key, value] of Object.entries(merged)) {
        if (value === undefined) delete merged[key];
      }
      const draft: DeckModel = {
        ...deck,
        frontmatter: merged as DocumentConfig,
      };
      // Round-trip through serialize/parse, same reasoning as
      // editSlideConfig: the cascade (per-slide `defaults` merge, style
      // resolution) re-resolves exactly as a fresh parse would.
      const next = parse(serialize(draft), extensions);
      commit(next);
    },
    [deck, commit],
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

  const removeBlock = useCallback(
    (index: number, blockIndex: number | readonly number[]) => {
      const slide = deck.slides[index];
      if (!slide) return;
      // `removeBlockInSource` is a pure line-splice; `editSlide` recomputes
      // `blocks` for the new source and handles the no-op/onChange plumbing,
      // the same as `moveBlock`/`insertBlock`.
      editSlide(
        index,
        removeBlockInSource(slide.source, slide.blocks, blockIndex),
      );
    },
    [deck, editSlide],
  );

  const lang = deck.frontmatter.lang ?? 'en';
  const dir = deck.frontmatter.dir ?? 'ltr';
  const total = deck.slides.length;

  const vocabulary = deck.frontmatter.vocabulary ?? true;
  // `theme` is a name or a layered list; keyed by its joined value so an
  // unchanged list (a new array each parse) does not re-inject.
  const themeKey = [deck.frontmatter.theme ?? []].flat().join('\n');
  useEffect(() => {
    injectThemeCss(vocabulary, themeKey === '' ? [] : themeKey.split('\n'));
  }, [vocabulary, themeKey]);

  // The extensions' stylesheets, each in its own cascade layer (below the
  // unlayered theme CSS above). Replaced when the extensions change and removed
  // when there are none, so one deck's extension CSS does not linger for the next.
  const layeredExtensionCss = extensions ? extensionCss(extensions.css) : '';
  useEffect(() => {
    if (layeredExtensionCss === '') return;
    // One element per mounted Deck (so two Decks do not share one), removed when
    // the CSS changes or the Deck unmounts.
    const style = document.createElement('style');
    style.setAttribute(EXTENSION_STYLE_ATTR, '');
    style.textContent = layeredExtensionCss;
    document.head.appendChild(style);
    return () => style.remove();
  }, [layeredExtensionCss]);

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

  // Undo/redo keyboard shortcuts (issue #130), scoped to this root element
  // (not `document`) so multiple `<Deck>`s on one page don't fight, mirroring
  // `useDeckController`'s own root-scoped nav-key listener. Skipped while
  // focus is inside a `contentEditable`/form field: an uncommitted in-place
  // edit (`BlockTextEditor`, `SlidePropertyEditor`) owns Ctrl/Cmd+Z there,
  // same reasoning as `resolveKey`'s guard for arrow/space nav keys.
  useEffect(() => {
    if (!rootEl) return;
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    rootEl.addEventListener('keydown', onKey);
    return () => rootEl.removeEventListener('keydown', onKey);
  }, [rootEl, undo, redo]);

  const moveSlide = useCallback(
    (from: number, to: number) => {
      const draft = moveSlideInDeck(deck, from, to);
      if (draft === deck) return;
      // Round-trip through serialize/parse, same as editSlideConfig: recomputes
      // positional ids/block anchors for the new order in one pass, rather
      // than patching them by hand for every slide the move shifted.
      const next = parse(serialize(draft), extensions);
      // Inlined rather than `commit(next)`: `controller.go` below must run
      // between the state update and `onChange`, same ordering as before
      // history support existed.
      pastRef.current.push(deck);
      futureRef.current = [];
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

  const insertSlideAfter = useCallback(
    (afterIndex: number, frontmatter: SlideConfig | null, source: string) => {
      const draft = insertSlideAfterInDeck(
        deck,
        afterIndex,
        frontmatter as Record<string, unknown> | null,
        source,
      );
      if (draft === deck) return;
      // Same round-trip as `moveSlide`: the inserted slide's `id`/`config`
      // are placeholders (`@emiljs/core`'s `insertSlideAfter` doc comment),
      // recomputed correctly in one pass here rather than patched by hand.
      const next = parse(serialize(draft), extensions);
      pastRef.current.push(deck);
      futureRef.current = [];
      setDeck(next);
      // Land on the newly inserted slide, not wherever the viewer was before
      // -- deferred to the effect below (see `pendingGoIndexRef`'s comment).
      pendingGoIndexRef.current = afterIndex + 1;
      onChange?.(next);
    },
    [deck, onChange],
  );

  const duplicateSlide = useCallback(
    (index: number) => {
      const draft = duplicateSlideInDeck(deck, index);
      if (draft === deck) return;
      // Same round-trip and focus-the-new-slide handling as `insertSlideAfter`.
      const next = parse(serialize(draft), extensions);
      pastRef.current.push(deck);
      futureRef.current = [];
      setDeck(next);
      pendingGoIndexRef.current = index + 1;
      onChange?.(next);
    },
    [deck, onChange],
  );

  const removeSlide = useCallback(
    (index: number) => {
      const draft = removeSlideInDeck(deck, index);
      if (draft === deck) return;
      const next = parse(serialize(draft), extensions);
      pastRef.current.push(deck);
      futureRef.current = [];
      setDeck(next);
      // Keep the viewer on the same slide when an earlier one is removed; when
      // the current slide itself goes, land on whichever slide took its place
      // (or the new last slide).
      const current = controller.state.index;
      const target = current > index ? current - 1 : current;
      pendingGoIndexRef.current = Math.min(target, next.slides.length - 1);
      onChange?.(next);
    },
    [deck, onChange, controller],
  );

  // Runs after every render (no deps, mirroring `AddElementMenu`'s identical
  // pending-scroll effect): by the time it fires, `controller` is the one
  // from the post-insert render, whose `go` closes over the now-correct
  // (grown) `total`.
  useEffect(() => {
    const target = pendingGoIndexRef.current;
    if (target == null) return;
    pendingGoIndexRef.current = null;
    controller.go(target);
  });

  const ctx: EmilDeckContext = {
    deck,
    rootEl,
    index: controller.state.index,
    step: controller.state.step,
    total: controller.total,
    steps: controller.steps,
    stepsApi: controller.stepsApi,
    go: controller.go,
    goToStep: controller.goToStep,
    next: controller.next,
    prev: controller.prev,
    nextStep: controller.nextStep,
    prevStep: controller.prevStep,
    openPresenter: controller.openPresenter,
    editSlide,
    editSlides,
    editSlideConfig,
    editDocConfig,
    moveSlide,
    insertSlideAfter,
    duplicateSlide,
    removeSlide,
    moveBlock,
    insertBlock,
    removeBlock,
    undo,
    redo,
    canUndo,
    canRedo,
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
            deckLang={lang}
            sanitize={sanitize}
            calloutAppearance={deck.frontmatter['callout-appearance']}
            calloutIcon={deck.frontmatter['callout-icon']}
            notes={renderDefaults(deck.frontmatter).notes}
            extensions={extensions}
            tabs={deckMode}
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
