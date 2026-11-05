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
 * Step sub-frames (issue #286): a slide with N steps (`[data-step]`
 * elements grouped by step number, SPEC A8) renders as N+1 tiles — the main tile at the top (base
 * state, step 0, the only one that's draggable/reorderable) followed by one
 * smaller indented `.filmstrip-step-thumb` per subsequent reveal, mirroring
 * PowerPoint/Keynote's stacked build thumbnails. Each tile is its own
 * `.emiljs[data-mode="scroll"]` tree (same exact-fit rendering as the main
 * tile) with `applyStep` (`@emiljs/runtime`, the same ordering/hiding
 * logic the deck-mode controller uses) applied imperatively once over a ref,
 * since step visibility isn't a `<Slide>` render prop (Slide.tsx is
 * memoized precisely so nav-step changes don't re-render slide content).
 * Clicking a step tile calls `goToStep(i, step)` rather than `go(i)` (which
 * always resets to step 0), landing the main canvas at that exact state.
 * The slide's step count must be known before the first render decides
 * how many tiles to lay out, so it's derived statically per slide (not by
 * mounting and measuring) via `renderMarkdown`/`stepCount` against a
 * detached container — the same HTML `<Slide>` itself renders, just not
 * attached to the live DOM.
 *
 * Section-variant badge (issue #257): a slide whose resolved `variant` list
 * (`slide.config.variant`, already cascaded/normalized by `@emiljs/core`'s
 * parser) includes `"section"` gets a small corner badge on its *main* tile
 * only — `"section"` is a slide-level property, not a per-step one,
 * so the per-step sub-tiles below it don't repeat it. Styled the same
 * data-attribute-in/`::before`-out way as the step-count badge
 * above, so the two can coexist without fighting over the same corner (the
 * step badge lives on `.filmstrip-step-thumb`, which never carries the
 * section badge).
 *
 * Section grouping/collapse (issue #154): a group is every slide from one
 * `variant: section` slide up to (not including) the next one; there is no
 * new contract-level marker for this (issue #154 asked for one) because the
 * already-shipped `section` variant (issue #257) already *is* an authored
 * slide-break marker, just not yet read as one. Each group gets a labeled,
 * collapsible divider above its section slide, named from that slide's
 * `data-role="title"` heading (`@emiljs/core`'s `attachContentRoles`,
 * Grammar of Slides phase 1) via the same detached-render-and-query pattern
 * `countSteps` uses for step counts, rather than a new frontmatter
 * `title` key (SPEC has none, and this reuses what's already authored).
 * Collapsing hides every thumbnail in the group (`display: none`, not
 * unmounted — so collapsed slides are still real DOM nodes for
 * `querySelectorAll`, just filtered out of drag rects below), including the
 * section slide's own thumbnail: only the divider stays put, as the one
 * thing collapsing can't strand the user without (it's the re-expand
 * control). The divider is rendered as a sibling *before* the hideable
 * per-slide wrapper (`.filmstrip-slide-entry`), not inside it, specifically
 * so hiding that wrapper for the section slide doesn't take the divider
 * down with it — `deck.slides.map` returns an array of two elements per
 * slide (`[divider, entry]`, `divider` is `false` for a non-section slide)
 * rather than one wrapping element. `display: none` lands on
 * `.filmstrip-slide-entry` itself, not the inner `.filmstrip-slide-group` —
 * the outer list is a flex column with a `gap`, and a flex item with
 * hidden-but-present *content* still reserves a gap on each side of itself,
 * so hiding only the content (not the item) made the gap after a collapsed
 * section grow with its hidden count instead of collapsing away. Collapse
 * state is plain in-memory
 * component state (`collapsedSections`), not persisted: no other
 * editor-app UI state persists across reloads yet either (`sidebarView`
 * etc. in `App.tsx` are all plain `useState`).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  Deck as DeckModel,
  Slide as SlideModel,
  SlideConfig,
} from '@emiljs/core';
import {
  containerStyleEntries,
  hasSlideNotes,
  renderMarkdown,
  slideVariant,
} from '@emiljs/core';
import { isSlideHidden, isSlideLocked } from '@emiljs/editor';
import { Slide, useEmilDeck } from '@emiljs/react';
import { applyStep, getSlides, stepCount } from '@emiljs/runtime';
import {
  FILMSTRIP_THUMB_SELECTOR,
  useCommandHandlers,
} from './shortcuts/dispatcher.js';
import { MenuShortcut, menuItemProps } from './shortcuts/MenuShortcut.js';
import { Tooltip } from './shortcuts/Tooltip.js';
import {
  layoutNameOf,
  layoutNameProblem,
  layoutNames,
  uniqueLayoutName,
} from './layoutNames.js';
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

/** How many steps (`[data-step]`, SPEC A8) a slide has, without mounting it — renders the same HTML `<Slide>` would, into a detached container, and counts via the shared runtime ordering logic. */
function countSteps(slide: SlideModel): number {
  const html = renderMarkdown(slide.source, false, slideVariant(slide));
  const container = document.createElement('div');
  container.innerHTML = html;
  return stepCount(container);
}

/** Whether a slide's resolved `variant` list includes the themes-layer `"section"` convention (SPEC A5 / Grammar of Slides phase 2). */
function isSectionSlide(slide: SlideModel): boolean {
  return slide.config.variant.includes('section');
}

/**
 * A section slide's display name (issue #154), reusing `@emiljs/core`'s
 * existing `data-role="title"` tagging (Grammar of Slides phase 1,
 * `attachContentRoles`) rather than inventing a parallel per-slide
 * frontmatter `title` key: a `section`-variant slide's first top-level
 * heading is already tagged `data-role="title"` in the rendered HTML, so
 * this is the same detached-container render-and-query pattern
 * `countSteps` above uses, just reading text instead of counting nodes.
 * Falls back to a generic "Section" label for a section slide authored with
 * no heading.
 */
function sectionTitle(slide: SlideModel): string {
  const html = renderMarkdown(slide.source, false, slideVariant(slide));
  const container = document.createElement('div');
  container.innerHTML = html;
  const text = container.querySelector('[data-role="title"]')?.textContent;
  return text?.trim() || 'Section';
}

interface ThumbRect {
  top: number;
  height: number;
}

interface DragState {
  from: number;
  rects: ThumbRect[];
  /**
   * The real `deck.slides` index backing each entry in `rects`, in the same
   * order (issue #154): collapsing a section (see below) hides its member
   * thumbnails without unmounting them, so `rects` only covers the visible
   * subset and can no longer be assumed to line up 1:1 with real slide
   * indices the way it did before collapsing existed.
   */
  visibleIndexes: number[];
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
  /** Whether the slide is locked (issue #172, SPEC A32): shows a lock badge. Main tile only. */
  locked?: boolean;
  /** Whether the slide is hidden (issue #173, SPEC A33): dims the tile and shows a hidden badge. Main tile only. */
  slideHidden?: boolean;
  /** Whether the slide has speaker notes (issue #142, SPEC A42): shows a notes badge. Main tile only. */
  hasNotes?: boolean;
  style?: React.CSSProperties;
  onClick: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onContextMenu?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  grabbed?: boolean;
}

/**
 * One preview tile rendered at a fixed step: a real `<Slide>` in its
 * own `.emiljs[data-mode="scroll"]` tree, with `applyStep` applied
 * imperatively over a ref once mounted (step visibility isn't a `<Slide>`
 * render prop — see this file's header comment). Shared by the main (step 0,
 * draggable) tile and the per-step tiles below it.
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
  locked,
  slideHidden,
  hasNotes,
  style,
  onClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onContextMenu,
  grabbed,
}: StepThumbProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const slideEl = getSlides(root)[0];
    if (slideEl) applyStep(slideEl, step);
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
      data-emiljs-locked={locked ? 'true' : undefined}
      data-emiljs-slide-hidden={slideHidden ? 'true' : undefined}
      data-emiljs-has-notes={hasNotes ? 'true' : undefined}
      data-emiljs-slide-index={slideIndex}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={onContextMenu}
      onClick={onClick}
      className={className}
      style={{
        aspectRatio: String(aspect),
        border: active
          ? '2px solid var(--ed-accent)'
          : '1px solid var(--ed-border)',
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
      {hasNotes && (
        <span className="filmstrip-notes-badge" aria-hidden="true">
          Notes
        </span>
      )}
    </button>
  );
}

/**
 * A layout's name above its thumbnail in template mode (issue #345): the name
 * is the slide's `layout-name`, so this row is where it is shown and renamed.
 * Click the current slide's name, double-click any, or pick "Rename layout"
 * in the context menu to edit in place; Enter commits, Escape (or leaving the
 * field) cancels. A blank name, or one another layout has, is refused with a
 * message, because the layer merge keys on the name.
 */
function LayoutNameRow({
  name,
  otherNames,
  editing,
  onSelect,
  onStartEdit,
  onCommit,
  onCancel,
}: {
  name: string | undefined;
  otherNames: string[];
  editing: boolean;
  onSelect: () => void;
  onStartEdit: () => void;
  onCommit: (name: string) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const [draft, setDraft] = useState(name ?? '');
  useEffect(() => {
    if (editing) setDraft(name ?? '');
    // Reset only when editing starts; typing must not be overwritten.
  }, [editing]);
  const problem = layoutNameProblem(draft, otherNames);

  if (!editing) {
    return (
      <button
        type="button"
        className="filmstrip-layout-name"
        data-unnamed={name === undefined ? 'true' : undefined}
        title="Double-click to rename"
        onClick={onSelect}
        onDoubleClick={onStartEdit}
      >
        {name ?? 'Unnamed layout (not offered)'}
      </button>
    );
  }
  return (
    <div className="filmstrip-layout-name-edit">
      <input
        autoFocus
        value={draft}
        aria-label="Layout name"
        aria-invalid={problem ? 'true' : undefined}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          // Typing here must not reach the slide shortcuts (delete, duplicate).
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            if (!problem) onCommit(draft.trim());
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
        onBlur={() => (problem ? onCancel() : onCommit(draft.trim()))}
      />
      {problem && (
        <span role="alert" className="filmstrip-layout-name-error">
          {problem === 'empty'
            ? 'A layout needs a name'
            : 'Another layout has this name'}
        </span>
      )}
    </div>
  );
}

export function FilmStrip({
  sidebarEl,
  layoutMode = false,
  onSaveAsLayout,
}: {
  sidebarEl: HTMLDivElement | null;
  /** Template mode (issue #345): the deck is the template, so each slide is a named layout. */
  layoutMode?: boolean;
  /** Slides mode: copy the slide at this index into the deck's template as a new layout (issue #345). */
  onSaveAsLayout?: (index: number) => void;
}): React.JSX.Element | null {
  const {
    deck,
    index,
    step,
    goToStep,
    moveSlide,
    insertSlideAfter,
    duplicateSlide,
    removeSlide,
    editSlideConfig,
  } = useEmilDeck();
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const [drag, setDrag] = useState<DragVisual | null>(null);
  /** The layout whose name is being edited in place (template mode). */
  const [renaming, setRenaming] = useState<number | null>(null);
  const takenNames = layoutNames(deck.slides);

  /**
   * `insertSlideAfter`, except in template mode the new slide gets a layout
   * name no other layout has: the name is what the layer merge keys on, so a
   * copy or a paste must never shadow the layout it came from.
   */
  function insertAfter(
    afterIndex: number,
    frontmatter: SlideConfig | null,
    source: string,
    baseName = 'New layout',
  ): void {
    if (!layoutMode) {
      insertSlideAfter(afterIndex, frontmatter, source);
      return;
    }
    const given = frontmatter?.['layout-name'];
    insertSlideAfter(
      afterIndex,
      {
        ...frontmatter,
        'layout-name': uniqueLayoutName(
          typeof given === 'string' ? given : baseName,
          takenNames,
        ),
      },
      source,
    );
  }

  function duplicate(i: number): void {
    const slide = deck.slides[i];
    if (!layoutMode || !slide) {
      duplicateSlide(i);
      return;
    }
    const name = layoutNameOf(slide);
    insertAfter(
      i,
      {
        ...slide.frontmatter,
        ...(name === undefined ? {} : { 'layout-name': `Copy of ${name}` }),
      },
      slide.source,
    );
  }

  // Slide clipboard for Cmd/Ctrl+C/X/V on a focused thumbnail (issue #343).
  // In-app only (a distinct buffer from element copy/paste, #140): the raw
  // per-slide frontmatter and source, which is all `insertSlideAfter` needs.
  const slideClipboardRef = useRef<{
    frontmatter: SlideConfig | null;
    source: string;
  } | null>(null);
  // Which slide's thumbnail to focus after the next render: an edit re-renders
  // the list with positional ids, so the DOM node holding focus is the old
  // position's, not the slide the user just moved/pasted/duplicated.
  const pendingFocusRef = useRef<number | null>(null);
  function focusThumb(i: number): void {
    listRef.current
      ?.querySelector<HTMLElement>(
        `.filmstrip-thumb[data-emiljs-slide-index="${i}"]`,
      )
      ?.focus();
  }
  useEffect(() => {
    const target = pendingFocusRef.current;
    if (target === null) return;
    pendingFocusRef.current = null;
    focusThumb(target);
  });

  const stepCounts = useMemo(() => deck.slides.map(countSteps), [deck.slides]);
  const sectionFlags = useMemo(
    () => deck.slides.map(isSectionSlide),
    [deck.slides],
  );
  const sectionTitles = useMemo(
    () => deck.slides.map((s, i) => (sectionFlags[i] ? sectionTitle(s) : null)),
    [deck.slides, sectionFlags],
  );
  /**
   * The nearest preceding (or own) section-slide index for slide `i` — its
   * group (issue #154), or -1 for the ungrouped prefix before any section
   * slide exists. Grouping and naming both ride the already-shipped
   * `variant: section` convention (issue #257) rather than a new contract
   * key: a section boundary is simply a section-variant slide, and
   * everything up to (not including) the next one is its group.
   */
  const groupStart = useMemo(() => {
    const starts: number[] = [];
    let current = -1;
    for (let i = 0; i < deck.slides.length; i++) {
      if (sectionFlags[i]) current = i;
      starts.push(current);
    }
    return starts;
  }, [deck.slides, sectionFlags]);
  /**
   * How many slides belong to each group, keyed by `groupStart`: for a real
   * section (key >= 0) this is members *after* the section slide, since that
   * slide counts itself separately (the divider's "N hidden" adds 1 for it);
   * for the virtual `INTRO_GROUP` (key -1, below) there is no section slide
   * of its own to add, so this is already the group's full hidden count.
   */
  const groupMemberCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (let i = 0; i < deck.slides.length; i++) {
      const start = groupStart[i];
      if (start !== undefined && start !== i) {
        counts.set(start, (counts.get(start) ?? 0) + 1);
      }
    }
    return counts;
  }, [deck.slides, groupStart]);
  /**
   * A pseudo group key for the slides before the deck's first section slide
   * (issue #154 follow-up): those slides have no section slide of their own
   * to anchor a divider on, so a synthetic "Intro" divider (rendered above
   * the list below, not tied to any one slide's key) fills that role instead
   * -- only shown when there's at least one real section to collapse away
   * *from* (a sectionless deck has nothing for an "Intro" label to contrast
   * against).
   */
  const INTRO_GROUP = -1;
  const hasIntroGroup =
    sectionFlags.some(Boolean) && groupStart[0] === INTRO_GROUP;
  const [collapsedSections, setCollapsedSections] = useState<Set<number>>(
    () => new Set(),
  );

  // Right-click menu on a thumbnail (issue #126): Duplicate/Delete act on the
  // right-clicked slide, whether or not it is the current one.
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    slide: number;
  } | null>(null);
  const menuOpen = contextMenu !== null;
  useEffect(() => {
    if (!menuOpen) return;
    const close = (): void => setContextMenu(null);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close();
    };
    const onPointerDown = (e: PointerEvent): void => {
      if (!(e.target as Element | null)?.closest('.filmstrip-context-menu')) {
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('blur', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('blur', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menuOpen]);

  useCommandHandlers({
    filmstripPrev: (e) => stepThumb(e, -1),
    filmstripNext: (e) => stepThumb(e, 1),
    filmstripMoveUp: (e) => moveThumb(e, -1),
    filmstripMoveDown: (e) => moveThumb(e, 1),
    filmstripCopy: (e) => copyThumb(e, false),
    filmstripCut: (e) => copyThumb(e, true),
    filmstripPaste: pasteThumb,
    filmstripDuplicate: duplicateThumb,
    filmstripDelete: deleteThumb,
  });

  if (!sidebarEl) return null;

  const aspect = deck.frontmatter.aspect ?? 1.7778;
  const cStyle = containerStyle(deck);

  /**
   * Whether slide `i`'s own thumbnail is hidden by a collapsed group --
   * every slide in the group, including a real section's own slide: the
   * divider is the one thing that stays put as the re-expand control (it's
   * rendered outside the hideable entry below, not inside it), so hiding the
   * section slide's thumbnail too doesn't strand the user with no way back in.
   */
  function isHidden(i: number): boolean {
    const start = groupStart[i];
    return start !== undefined && collapsedSections.has(start);
  }

  function toggleSection(groupKey: number): void {
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  }

  /**
   * One collapsible group divider, shared by a real section's own named
   * divider and the virtual `INTRO_GROUP` one -- `accessibleName` carries
   * whatever phrasing fits each (`section: Chapter One` vs. `intro slides`),
   * and `ownSlideIncluded` is whether this group's hidden count needs the +1
   * for a section's own slide (the virtual intro group has no such slide).
   */
  function renderDivider(
    groupKey: number,
    visibleText: string,
    accessibleName: string,
    ownSlideIncluded: boolean,
  ): React.JSX.Element {
    const collapsed = collapsedSections.has(groupKey);
    const totalHidden =
      (groupMemberCounts.get(groupKey) ?? 0) + (ownSlideIncluded ? 1 : 0);
    const hiddenNote = collapsed ? ` (${totalHidden} hidden)` : '';
    return (
      <button
        key={`divider-${groupKey}`}
        type="button"
        className="filmstrip-section-divider"
        data-emiljs-collapsed={collapsed ? 'true' : undefined}
        aria-expanded={!collapsed}
        aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${accessibleName}${hiddenNote}`}
        onClick={() => toggleSection(groupKey)}
      >
        <span
          className="filmstrip-section-divider-chevron"
          aria-hidden="true"
        />
        <span className="filmstrip-section-divider-title">{visibleText}</span>
        {collapsed && (
          <span className="filmstrip-section-divider-count" aria-hidden="true">
            {totalHidden} hidden
          </span>
        )}
      </button>
    );
  }

  function beginDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    i: number,
  ): void {
    // Only a primary-button press starts a drag. A right-click (or ctrl-click
    // on macOS) opens the context menu instead: capturing the pointer there
    // would never be released (no `pointerup` reaches us once the browser's
    // contextmenu takes over) and would retarget the menu's own clicks to this
    // thumbnail, so its buttons did nothing.
    if (e.button !== 0 || e.ctrlKey) return;
    const list = listRef.current;
    if (!list) return;
    const thumbEls = Array.from(
      list.querySelectorAll<HTMLElement>('.filmstrip-thumb'),
    ).filter(
      (el) =>
        el.closest<HTMLElement>('.filmstrip-slide-entry')?.style.display !==
        'none',
    );
    const rects = thumbEls.map((el): ThumbRect => {
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height };
    });
    const visibleIndexes = thumbEls.map((el) =>
      Number(el.dataset.emiljsSlideIndex),
    );
    // Consecutive tops already include the flex gap, so their difference is
    // exactly one slot's travel distance for the push animation below.
    const step = rects.length > 1 ? rects[1]!.top - rects[0]!.top : 0;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      from: i,
      rects,
      visibleIndexes,
      step,
      startClientY: e.clientY,
      pointerId: e.pointerId,
    };
  }

  /**
   * Translate "insert before visible slot `raw`" (an index into the
   * collapse-filtered `rects`/`visibleIndexes` arrays) to a real
   * `deck.slides` index `toIndex` can consume exactly as it always has —
   * when nothing is collapsed `visibleIndexes` is just the identity mapping,
   * so this is a no-op extension of the pre-#154 behavior, not a parallel
   * path.
   */
  function targetIndex(state: DragState, raw: number): number {
    const insertBeforeReal =
      raw < state.visibleIndexes.length
        ? state.visibleIndexes[raw]!
        : deck.slides.length;
    return toIndex(state.from, insertBeforeReal, deck.slides.length);
  }

  /**
   * Keyboard commands on a focused main thumbnail (issue #343). Everything
   * writes back through the same `useEmilDeck` slide primitives the toolbar
   * uses, so each action is one undo step. Modified keys the filmstrip doesn't
   * own are left alone so browser/app shortcuts still work.
   */
  /** The slide index of the thumbnail a key was aimed at. */
  function thumbIndex(e: KeyboardEvent): number | null {
    const thumb = (e.target as Element | null)?.closest<HTMLElement>(
      FILMSTRIP_THUMB_SELECTOR,
    );
    const i = Number(thumb?.dataset.emiljsSlideIndex);
    return thumb && Number.isInteger(i) ? i : null;
  }

  // Thumbnail shortcuts (issue #373): the dispatcher only offers these keys
  // while a thumbnail has focus (`shortcuts/registry.ts`, scope `filmstrip`).

  function stepThumb(e: KeyboardEvent, dir: -1 | 1): boolean {
    const i = thumbIndex(e);
    if (i === null) return false;
    const to = nextVisibleIndex(i, dir);
    if (to !== null) {
      focusThumb(to);
      goToStep(to, 0);
    }
    return true;
  }

  function moveThumb(e: KeyboardEvent, dir: -1 | 1): boolean {
    const i = thumbIndex(e);
    if (i === null) return false;
    const to = i + dir;
    if (to >= 0 && to < deck.slides.length) {
      pendingFocusRef.current = to;
      moveSlide(i, to);
    }
    return true;
  }

  function copyThumb(e: KeyboardEvent, cut: boolean): boolean {
    const i = thumbIndex(e);
    const slide = i === null ? undefined : deck.slides[i];
    if (i === null || !slide) return false;
    if (cut && !canDelete(i)) return false;
    slideClipboardRef.current = {
      frontmatter: slide.frontmatter ? { ...slide.frontmatter } : null,
      source: slide.source,
    };
    if (cut) deleteSlide(i);
    return true;
  }

  function pasteThumb(e: KeyboardEvent): boolean {
    const i = thumbIndex(e);
    const clip = slideClipboardRef.current;
    if (i === null || !clip) return false;
    pendingFocusRef.current = i + 1;
    insertAfter(i, clip.frontmatter, clip.source);
    return true;
  }

  /** Cmd/Ctrl+D is the browser's bookmark shortcut, which handling it here suppresses. */
  function duplicateThumb(e: KeyboardEvent): boolean {
    const i = thumbIndex(e);
    if (i === null) return false;
    pendingFocusRef.current = i + 1;
    duplicate(i);
    return true;
  }

  function deleteThumb(e: KeyboardEvent): boolean {
    const i = thumbIndex(e);
    if (i === null) return false;
    deleteSlide(i);
    return true;
  }

  /** A locked slide (issue #172, SPEC A32) can't be deleted. */
  function canDelete(i: number): boolean {
    const slide = deck.slides[i];
    return deck.slides.length > 1 && !(slide && isSlideLocked(slide));
  }

  function deleteSlide(i: number): void {
    if (!canDelete(i)) return;
    pendingFocusRef.current = Math.min(i, deck.slides.length - 2);
    removeSlide(i);
  }

  /** The nearest slide index from `i` in `dir` whose thumbnail isn't hidden by a collapsed group, or null at the ends. */
  function nextVisibleIndex(i: number, dir: -1 | 1): number | null {
    for (let n = i + dir; n >= 0 && n < deck.slides.length; n += dir) {
      if (!isHidden(n)) return n;
    }
    return null;
  }

  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>): void {
    const state = dragRef.current;
    if (!state || e.pointerId !== state.pointerId) return;
    const dy = e.clientY - state.startClientY;
    if (Math.abs(dy) < CLICK_THRESHOLD_PX && drag === null) return;
    const rawTarget = slotAtY(state.rects, e.clientY);
    const to = targetIndex(state, rawTarget);
    setDrag({ from: state.from, to, dy, step: state.step });
  }

  function endDrag(e: React.PointerEvent<HTMLButtonElement>): void {
    const state = dragRef.current;
    if (!state || e.pointerId !== state.pointerId) return;
    dragRef.current = null;
    setDrag(null);

    // Focus the thumbnail explicitly, at pointerup rather than pointerdown
    // (issue #343): WebKit (Safari, the Tauri macOS webview) doesn't focus a
    // <button> on click, and its mousedown default would undo a focus() made
    // any earlier. Without this the keyboard commands never see keystrokes and
    // arrows just scroll the sidebar.
    const dy = e.clientY - state.startClientY;
    if (Math.abs(dy) < CLICK_THRESHOLD_PX) {
      e.currentTarget.focus({ preventScroll: true });
      return; // A click: onClick handles navigation.
    }

    suppressClickRef.current = true;
    const rawTarget = slotAtY(state.rects, e.clientY);
    const to = targetIndex(state, rawTarget);
    if (to !== state.from) {
      pendingFocusRef.current = to;
      moveSlide(state.from, to);
    } else {
      e.currentTarget.focus({ preventScroll: true });
    }
  }

  return createPortal(
    <>
      <div
        role="toolbar"
        aria-label="Slide actions"
        style={{ display: 'flex', gap: '0.25rem', marginBottom: '0.5rem' }}
      >
        <button
          type="button"
          onClick={() => insertAfter(index, null, '')}
          aria-label={layoutMode ? 'Add layout' : undefined}
          style={{ flex: 1 }}
        >
          Add
        </button>
        <Tooltip
          label={layoutMode ? 'Duplicate layout' : 'Duplicate slide'}
          command="filmstripDuplicate"
        >
          <button
            type="button"
            onClick={() => duplicate(index)}
            aria-label={layoutMode ? 'Duplicate layout' : 'Duplicate slide'}
            style={{ flex: 1 }}
          >
            Copy
          </button>
        </Tooltip>
        <Tooltip
          label={layoutMode ? 'Delete layout' : 'Delete slide'}
          command="filmstripDelete"
        >
          <button
            type="button"
            onClick={() => removeSlide(index)}
            aria-label={layoutMode ? 'Delete layout' : 'Delete slide'}
            disabled={!canDelete(index)}
            style={{ flex: 1 }}
          >
            Delete
          </button>
        </Tooltip>
      </div>
      <div
        ref={listRef}
        role="list"
        aria-label="Slides"
        style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
      >
        {hasIntroGroup &&
          renderDivider(INTRO_GROUP, 'Intro', 'intro slides', false)}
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
          const hidden = isHidden(i);
          const divider =
            sectionFlags[i] &&
            renderDivider(
              i,
              sectionTitles[i]!,
              `section: ${sectionTitles[i]}`,
              true,
            );
          return [
            divider,
            <div
              key={slide.id}
              className="filmstrip-slide-entry"
              style={{ display: hidden ? 'none' : undefined }}
            >
              <div className="filmstrip-slide-group">
                {layoutMode && (
                  <LayoutNameRow
                    name={layoutNameOf(slide)}
                    otherNames={layoutNames(
                      deck.slides.filter((_, n) => n !== i),
                    )}
                    editing={renaming === i}
                    onSelect={() => {
                      if (i === index) setRenaming(i);
                      else goToStep(i, 0);
                    }}
                    onStartEdit={() => {
                      goToStep(i, 0);
                      setRenaming(i);
                    }}
                    onCommit={(next) => {
                      setRenaming(null);
                      if (next !== layoutNameOf(slide)) {
                        editSlideConfig(i, { 'layout-name': next });
                      }
                    }}
                    onCancel={() => setRenaming(null)}
                  />
                )}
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
                    (steps === 0
                      ? sectionFlags[i]
                        ? `Slide ${i + 1}, section`
                        : `Slide ${i + 1}`
                      : `Slide ${i + 1}, base state`) +
                    (layoutMode
                      ? `, layout ${layoutNameOf(slide) ?? '(unnamed)'}`
                      : '') +
                    (isSlideLocked(slide) ? ', locked' : '') +
                    (isSlideHidden(slide) ? ', hidden' : '') +
                    (hasSlideNotes(slide.source) ? ', has speaker notes' : '')
                  }
                  className="filmstrip-thumb"
                  sectionBadge={sectionFlags[i]}
                  locked={isSlideLocked(slide)}
                  slideHidden={isSlideHidden(slide)}
                  hasNotes={hasSlideNotes(slide.source)}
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
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY, slide: i });
                  }}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    // Not `go(i)`: that's a no-op when `i` is already the current
                    // slide (it only resets the step on an actual index change),
                    // so clicking the base-state tile while mid-step on the
                    // same slide would otherwise do nothing.
                    goToStep(i, 0);
                  }}
                />
                {steps > 0 && (
                  <div
                    className="filmstrip-steps"
                    role="list"
                    aria-label={`Slide ${i + 1} steps`}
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
            </div>,
          ];
        })}
      </div>
      {contextMenu && (
        <div
          role="menu"
          aria-label={`Slide ${contextMenu.slide + 1} actions`}
          className="filmstrip-context-menu"
          style={{
            position: 'fixed',
            left: contextMenu.x,
            top: contextMenu.y,
            display: 'flex',
            flexDirection: 'column',
            minWidth: '8rem',
            padding: '0.25rem',
            background: 'var(--ed-surface)',
            border: '1px solid var(--ed-border)',
            borderRadius: '6px',
            boxShadow: 'var(--ed-shadow-menu)',
            zIndex: 20,
          }}
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              duplicate(contextMenu.slide);
              setContextMenu(null);
            }}
            {...menuItemProps('filmstripDuplicate')}
          >
            Duplicate
            <MenuShortcut command="filmstripDuplicate" />
          </button>
          {layoutMode && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = contextMenu.slide;
                setContextMenu(null);
                goToStep(target, 0);
                setRenaming(target);
              }}
            >
              Rename layout
            </button>
          )}
          {!layoutMode && onSaveAsLayout && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = contextMenu.slide;
                setContextMenu(null);
                onSaveAsLayout(target);
              }}
            >
              Save as layout...
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = deck.slides[contextMenu.slide];
              if (target) {
                editSlideConfig(contextMenu.slide, {
                  locked: isSlideLocked(target) ? undefined : true,
                });
              }
              setContextMenu(null);
            }}
          >
            {deck.slides[contextMenu.slide] &&
            isSlideLocked(deck.slides[contextMenu.slide]!)
              ? 'Unlock slide'
              : 'Lock slide'}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={
              !!deck.slides[contextMenu.slide] &&
              isSlideLocked(deck.slides[contextMenu.slide]!)
            }
            onClick={() => {
              const target = deck.slides[contextMenu.slide];
              if (target) {
                editSlideConfig(contextMenu.slide, {
                  hidden: isSlideHidden(target) ? undefined : true,
                });
              }
              setContextMenu(null);
            }}
          >
            {deck.slides[contextMenu.slide] &&
            isSlideHidden(deck.slides[contextMenu.slide]!)
              ? 'Show slide'
              : 'Hide slide'}
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canDelete(contextMenu.slide)}
            onClick={() => {
              removeSlide(contextMenu.slide);
              setContextMenu(null);
            }}
            {...menuItemProps('filmstripDelete')}
          >
            Delete
            <MenuShortcut command="filmstripDelete" />
          </button>
        </div>
      )}
    </>,
    sidebarEl,
  );
}
