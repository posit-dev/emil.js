/**
 * The left-sidebar slide navigator (issue #121): one scaled-down preview per
 * slide, click-to-jump via `useEmilDeck().goToStep`, with the current slide
 * highlighted. Renders as `children` of `<Deck>` (react.md §2) so it can read
 * `deck`/`index` and drive navigation, but portals its DOM into the sidebar
 * slot `App.tsx` reserves outside `.emiljs`, the same way `EditorCanvas`
 * portals Prev/Next into `MenuBar`'s slot.
 *
 * Each thumbnail renders the real `<Slide>` (not a screenshot — there is no
 * render-to-image utility in the repo) inside its own `.filmstrip-thumb-ref`
 * > `.emiljs` wrapper (deliberately *not* `deck-embed.css`'s `.deck-embed`:
 * that rule shrinks the slide to 75% of its box and centers the remainder,
 * a look meant to give the live editing canvas visible breathing room —
 * exactly wrong for a filmstrip tile, which should fill edge to edge).
 * `filmstrip.css` gives thumbnails their own exact-fit rule instead.
 *
 * That wrapper is deliberately held at a *fixed* `REF_WIDTH`, not the
 * thumbnail's real (much smaller) box: the theme's `font-size` is
 * `cqw`-relative to the nearest `container-type: size` ancestor
 * (`.filmstrip-thumb-ref`), and the exact-fit `zoom` is *also* `cqw` off
 * that same ancestor. Both scale linearly with that ancestor's width, so
 * letting the thumbnail's true tiny width drive both at once compounds them
 * quadratically — text ends up far smaller than the box shrink alone would
 * suggest (confirmed by measuring rendered glyph size at several widths).
 * Rendering at a fixed `REF_WIDTH` keeps that pair proportioned exactly as
 * the live pane is, and a single separate linear `transform: scale` (in
 * `filmstrip.css`, keyed off the thumbnail's *own* `cqw`) shrinks the
 * already-correct rendering down to the actual thumbnail box — `transform`
 * is a paint-time-only operation, so it can't re-enter that compounding.
 *
 * Drag-to-reorder (issue #125) hand-rolls pointer-event dragging rather than
 * pulling in a dnd library, mirroring `@emiljs/editor`'s `DragResizeOverlay`/
 * `geometry.ts`: every thumbnail's rect is measured once at `pointerdown` and
 * cached, so `pointermove` is pure arithmetic against that cache (no
 * per-move `getBoundingClientRect` reflow). A small movement threshold tells
 * a click from a drag, the same disambiguation `DragResizeOverlay` uses (its
 * `CLICK_THRESHOLD_PX`/#129) — below it the gesture still navigates via
 * `goToStep(i, 0)`; at or past it, it commits a reorder via `useEmilDeck().moveSlide`,
 * which writes back through the parser (structure -> source, DESIGN 5.8)
 * rather than reordering only the in-memory/DOM list.
 *
 * The other thumbnails slide out of the way live, sortable-list-style: every
 * slot between the dragged thumbnail's origin and its current target is
 * offset by one cached slot step (`translateY`, CSS-transitioned) in the
 * direction that opens a gap at the target, while the dragged thumbnail
 * itself tracks the pointer with no transition. Both derive from the same
 * `to` index driving the eventual `moveSlide` call, so the moment the drop
 * commits and the real array reorders, the settled DOM position lands
 * exactly where the live offset already had it — no snap.
 *
 * Fragment sub-frames (issue #286): a slide with N `[data-fragment]`
 * elements (SPEC A8) renders as N+1 tiles — the main tile at the top (base
 * state, step 0, the only one that's draggable/reorderable) followed by one
 * smaller indented `.filmstrip-step-thumb` per subsequent reveal, mirroring
 * PowerPoint/Keynote's stacked build thumbnails. Each tile is its own
 * `.emiljs[data-mode="scroll"]` tree (same exact-fit rendering as the main
 * tile) with `applyFragmentStep` (`@emiljs/runtime`, the same ordering/hiding
 * logic the deck-mode controller uses) applied imperatively once over a ref,
 * since fragment visibility isn't a `<Slide>` render prop (Slide.tsx is
 * memoized precisely so nav-step changes don't re-render slide content).
 * Clicking a step tile calls `goToStep(i, step)` rather than `go(i)` (which
 * always resets to step 0), landing the main canvas at that exact state.
 * The slide's fragment count must be known before the first render decides
 * how many tiles to lay out, so it's derived statically per slide (not by
 * mounting and measuring) via `renderMarkdown`/`fragmentCount` against a
 * detached container — the same HTML `<Slide>` itself renders, just not
 * attached to the live DOM.
 *
 * Section-variant badge (issue #257): a slide whose resolved `variant` list
 * (`slide.config.variant`, already cascaded/normalized by `@emiljs/core`'s
 * parser) includes `"section"` gets a small corner badge on its *main* tile
 * only — `"section"` is a slide-level property, not a per-fragment-step one,
 * so the per-step sub-tiles below it don't repeat it. Styled the same
 * data-attribute-in/`::before`-out way as the fragment step-count badge
 * above, so the two can coexist without fighting over the same corner (the
 * step badge lives on `.filmstrip-step-thumb`, which never carries the
 * section badge).
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Deck as DeckModel, Slide as SlideModel } from '@emiljs/core';
import {
  containerStyleEntries,
  renderMarkdown,
  slideVariant,
} from '@emiljs/core';
import { Slide, useEmilDeck } from '@emiljs/react';
import { applyFragmentStep, fragmentCount, getSlides } from '@emiljs/runtime';
import './filmstrip.css';

const REF_WIDTH = 640;

/** Below this many px of vertical movement, a gesture is a click, not a drag (mirrors DragResizeOverlay's CLICK_THRESHOLD_PX). */
const CLICK_THRESHOLD_PX = 3;

function containerStyle(deck: DeckModel): React.CSSProperties | undefined {
  const entries = containerStyleEntries(deck);
  return entries.length
    ? (Object.fromEntries(entries) as React.CSSProperties)
    : undefined;
}

/** How many `[data-fragment]` steps a slide has, without mounting it — renders the same HTML `<Slide>` would, into a detached container, and counts via the shared runtime ordering logic. */
function countFragments(slide: SlideModel): number {
  const html = renderMarkdown(slide.source, false, slideVariant(slide));
  const container = document.createElement('div');
  container.innerHTML = html;
  return fragmentCount(container);
}

/** Whether a slide's resolved `variant` list includes the themes-layer `"section"` convention (SPEC A5 / Grammar of Slides phase 2). */
function isSectionSlide(slide: SlideModel): boolean {
  return slide.config.variant.includes('section');
}

interface ThumbRect {
  top: number;
  height: number;
}

interface DragState {
  from: number;
  rects: ThumbRect[];
  /** One slot's cached top-to-top distance (height + gap), for the live push animation. */
  step: number;
  startClientY: number;
  pointerId: number;
}

interface DragVisual {
  from: number;
  to: number;
  dy: number;
  step: number;
}

/** The index (0..rects.length) of the original slot `y` falls before — i.e. "insert before this slot." */
function slotAtY(rects: ThumbRect[], y: number): number {
  for (let i = 0; i < rects.length; i++) {
    if (y < rects[i]!.top + rects[i]!.height / 2) return i;
  }
  return rects.length;
}

/** Convert a "insert before original slot `raw`" index to a `moveSlide`-compatible `to` index, accounting for `from`'s removal shifting later slots left by one. */
function toIndex(from: number, raw: number, length: number): number {
  const to = raw > from ? raw - 1 : raw;
  return Math.min(Math.max(to, 0), length - 1);
}

/**
 * How far (in slot steps: -1, 0, or 1) slot `i` should visually shift to open
 * a gap at `to` for the dragged slot `from`. Every slot strictly between
 * `from` and `to` (inclusive of `to`, exclusive of `from`) shifts one step
 * toward `from`; everything else stays put. Symmetric for `to` above or
 * below `from` — see FilmStrip.tsx's header comment for a worked example.
 */
function shiftFor(from: number, to: number, i: number): -1 | 0 | 1 {
  if (to > from && i > from && i <= to) return -1;
  if (to < from && i >= to && i < from) return 1;
  return 0;
}

interface StepThumbProps {
  slide: SlideModel;
  slideIndex: number;
  slideTotal: number;
  deckLang: string;
  step: number;
  aspect: number;
  cStyle: React.CSSProperties | undefined;
  active: boolean;
  label: string;
  className: string;
  /** Badge text (e.g. "2/3") rendered by `filmstrip.css`'s `::before` on step tiles. */
  stepLabel?: string;
  /** Whether to render the `"section"`-variant corner badge (issue #257). Main tile only. */
  sectionBadge?: boolean;
  style?: React.CSSProperties;
  onClick: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  grabbed?: boolean;
}

/**
 * One preview tile rendered at a fixed fragment step: a real `<Slide>` in its
 * own `.emiljs[data-mode="scroll"]` tree, with `applyFragmentStep` applied
 * imperatively over a ref once mounted (fragment visibility isn't a `<Slide>`
 * render prop — see this file's header comment). Shared by the main (step 0,
 * draggable) tile and the per-fragment step tiles below it.
 */
function StepThumb({
  slide,
  slideIndex,
  slideTotal,
  deckLang,
  step,
  aspect,
  cStyle,
  active,
  label,
  className,
  stepLabel,
  sectionBadge,
  style,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  grabbed,
}: StepThumbProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const slideEl = getSlides(root)[0];
    if (slideEl) applyFragmentStep(slideEl, step);
  }, [step, slide]);

  return (
    <button
      type="button"
      role="listitem"
      aria-label={label}
      aria-current={active ? 'true' : undefined}
      aria-grabbed={grabbed ? 'true' : undefined}
      data-emiljs-step-label={stepLabel}
      data-emiljs-section={sectionBadge ? 'true' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={onClick}
      className={className}
      style={{
        aspectRatio: String(aspect),
        border: active ? '2px solid #3b82f6' : '1px solid #ddd',
        touchAction: onPointerDown ? 'none' : undefined,
        ...style,
      }}
    >
      <div
        className="filmstrip-thumb-scaler"
        style={{ width: REF_WIDTH, height: REF_WIDTH / aspect }}
      >
        <div className="filmstrip-thumb-ref">
          <div
            ref={rootRef}
            className="emiljs"
            data-mode="scroll"
            style={cStyle}
          >
            <Slide
              slide={slide}
              index={slideIndex}
              total={slideTotal}
              deckLang={deckLang}
            />
          </div>
        </div>
      </div>
    </button>
  );
}

export function FilmStrip({
  sidebarEl,
}: {
  sidebarEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { deck, index, step, goToStep, moveSlide } = useEmilDeck();
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const [drag, setDrag] = useState<DragVisual | null>(null);

  const stepCounts = useMemo(
    () => deck.slides.map(countFragments),
    [deck.slides],
  );
  const sectionFlags = useMemo(
    () => deck.slides.map(isSectionSlide),
    [deck.slides],
  );

  if (!sidebarEl) return null;

  const aspect = deck.frontmatter.aspect ?? 1.7778;
  const cStyle = containerStyle(deck);

  function beginDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    i: number,
  ): void {
    const list = listRef.current;
    if (!list) return;
    const rects = Array.from(
      list.querySelectorAll<HTMLElement>('.filmstrip-thumb'),
    ).map((el): ThumbRect => {
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height };
    });
    // Consecutive tops already include the flex gap, so their difference is
    // exactly one slot's travel distance for the push animation below.
    const step = rects.length > 1 ? rects[1]!.top - rects[0]!.top : 0;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      from: i,
      rects,
      step,
      startClientY: e.clientY,
      pointerId: e.pointerId,
    };
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>): void {
    const state = dragRef.current;
    if (!state || e.pointerId !== state.pointerId) return;
    const dy = e.clientY - state.startClientY;
    if (Math.abs(dy) < CLICK_THRESHOLD_PX && drag === null) return;
    const rawTarget = slotAtY(state.rects, e.clientY);
    const to = toIndex(state.from, rawTarget, state.rects.length);
    setDrag({ from: state.from, to, dy, step: state.step });
  }

  function endDrag(e: React.PointerEvent<HTMLButtonElement>): void {
    const state = dragRef.current;
    if (!state || e.pointerId !== state.pointerId) return;
    dragRef.current = null;
    setDrag(null);

    const dy = e.clientY - state.startClientY;
    if (Math.abs(dy) < CLICK_THRESHOLD_PX) return; // A click: onClick handles navigation.

    suppressClickRef.current = true;
    const rawTarget = slotAtY(state.rects, e.clientY);
    const to = toIndex(state.from, rawTarget, state.rects.length);
    if (to !== state.from) moveSlide(state.from, to);
  }

  return createPortal(
    <div
      ref={listRef}
      role="list"
      aria-label="Slides"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
    >
      {deck.slides.map((slide, i) => {
        const dragging = drag?.from === i;
        const shift = drag && !dragging ? shiftFor(drag.from, drag.to, i) : 0;
        const transform = dragging
          ? `translateY(${drag.dy}px)`
          : shift !== 0
            ? `translateY(${shift * drag!.step}px)`
            : undefined;
        const steps = stepCounts[i] ?? 0;
        const mainActive = i === index && (steps === 0 || step === 0);
        return (
          <div key={slide.id} className="filmstrip-slide-group">
            <StepThumb
              slide={slide}
              slideIndex={i}
              slideTotal={deck.slides.length}
              deckLang={deck.frontmatter.lang ?? 'en'}
              step={0}
              aspect={aspect}
              cStyle={cStyle}
              active={mainActive}
              label={
                steps === 0
                  ? sectionFlags[i]
                    ? `Slide ${i + 1}, section`
                    : `Slide ${i + 1}`
                  : `Slide ${i + 1}, base state`
              }
              className="filmstrip-thumb"
              sectionBadge={sectionFlags[i]}
              style={{
                transform,
                // The dragged thumbnail tracks the pointer instantly; every
                // other thumbnail eases into its shifted (or settled) slot, so
                // the gap opens and closes fluidly rather than jumping.
                transition: dragging ? 'none' : 'transform 150ms ease',
                position: dragging ? 'relative' : undefined,
                zIndex: dragging ? 1 : undefined,
              }}
              grabbed={dragging}
              onPointerDown={(e) => beginDrag(e, i)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onClick={() => {
                if (suppressClickRef.current) {
                  suppressClickRef.current = false;
                  return;
                }
                // Not `go(i)`: that's a no-op when `i` is already the current
                // slide (it only resets the step on an actual index change),
                // so clicking the base-state tile while mid-fragment on the
                // same slide would otherwise do nothing.
                goToStep(i, 0);
              }}
            />
            {steps > 0 && (
              <div
                className="filmstrip-steps"
                role="list"
                aria-label={`Slide ${i + 1} fragment steps`}
              >
                {Array.from({ length: steps }, (_, s) => s + 1).map((s) => (
                  <StepThumb
                    key={s}
                    slide={slide}
                    slideIndex={i}
                    slideTotal={deck.slides.length}
                    deckLang={deck.frontmatter.lang ?? 'en'}
                    step={s}
                    aspect={aspect}
                    cStyle={cStyle}
                    active={i === index && step === s}
                    label={`Slide ${i + 1}, step ${s} of ${steps}`}
                    className="filmstrip-step-thumb"
                    stepLabel={`${s}/${steps}`}
                    onClick={() => goToStep(i, s)}
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>,
    sidebarEl,
  );
}
