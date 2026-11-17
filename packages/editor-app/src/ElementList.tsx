/**
 * The right-side-turned-shared-sidebar element list (issue #132): one row per
 * top-level block on the active slide (the same `slide.blocks`/`BlockAnchor`
 * units `DragResizeOverlay`/`BlockTextEditor` already operate on), sharing
 * the filmstrip's sidebar slot via a tab toggle in `App.tsx` rather than
 * being permanently docked side-by-side with it.
 *
 * Selecting a row drives the same controlled `selected` state
 * `DragResizeOverlay` already tracks (lifted out of `EditorCanvas` into
 * `App.tsx` so both this list and the canvas share it) — clicking a row
 * selects the block on canvas, and clicking a block on canvas highlights its
 * row here, with no separate "hover" concept in between (click-only, per the
 * issue's scope).
 *
 * A `BlockAnchor` carries only a source line range (SPEC A12), no tag/type —
 * so a row's type label is read straight off the live DOM node's tag, via
 * `@emiljs/editor`'s shared `isImageElement` for the one case (an image
 * block is a `<p>` wrapping only an `<img>`) other consumers
 * (`BlockTextEditor`, the contextual formatting toolbar) also need to
 * recognize consistently.
 *
 * Drag-to-reorder mirrors `FilmStrip.tsx`'s pointer-event dragging (issue
 * #125) rather than pulling in a dnd library: every row's rect is measured
 * once at `pointerdown` and cached, so `pointermove` is pure arithmetic
 * against that cache, and a small movement threshold tells a click from a
 * drag. Reordering rewrites `slide.blocks`' array order, which is a slide's
 * *only* ordering concept — it's simultaneously document/reading order and,
 * for absolutely-positioned blocks, paint/stacking order, so the same drag
 * serves both "swap two elements" and "change layering". Committed via
 * `useEmilDeck().moveBlock`, which writes back through the parser (structure
 * -> source), not just the in-memory/DOM list order.
 *
 * Keyboard reordering (Alt+ArrowUp/ArrowDown on a focused row) is the
 * non-pointer path to the same `moveBlock` call, so drag isn't the only way
 * to reorder — focus follows the moved row to its new position, and the move
 * is announced through a visually-hidden live region for assistive tech.
 *
 * Deleting a block (issue #202) has two paths to the same `removeBlock`
 * call: a per-row delete button (a sibling of the row's own select/drag
 * button, never nested inside it — a button-in-button would be invalid and
 * inaccessible) and Delete/Backspace on a focused row. Deleting the
 * currently-selected block clears or moves the shared selection to whichever
 * block takes over its slot (anchors are recomputed sequentially on every
 * write-back, so that's always addressable up front without a reparse), and
 * focus follows the same way keyboard-reorder's does. Announced through the
 * same live region as a move.
 */
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import type { BlockAnchor } from '@emiljs/core';
import {
  findSlideEl,
  isImageElement,
  isBlockLocked,
  isSlideLocked,
  readHiddenAttr,
  setHiddenAttr,
  setLockedAttr,
  structuralChildClass,
  structuralChildEls,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';
import {
  ELEMENT_ROW_SELECTOR,
  useCommandHandlers,
} from './shortcuts/dispatcher.js';
import type { CommandId } from './shortcuts/registry.js';
import { Tooltip } from './shortcuts/Tooltip.js';
import './element-list.css';

const PREVIEW_LENGTH = 40;

/** Below this many px of vertical movement, a gesture is a click, not a drag (mirrors FilmStrip.tsx/DragResizeOverlay's CLICK_THRESHOLD_PX). */
const CLICK_THRESHOLD_PX = 3;

const TAG_LABELS: Record<string, string> = {
  H1: 'Heading',
  H2: 'Heading',
  H3: 'Heading',
  H4: 'Heading',
  H5: 'Heading',
  H6: 'Heading',
  P: 'Paragraph',
  UL: 'List',
  OL: 'List',
  DL: 'Definition list',
  TABLE: 'Table',
  BLOCKQUOTE: 'Quote',
  PRE: 'Code block',
  DIV: 'Container',
};

/**
 * Labels for a fenced div by its bundled class, so a recognizable construct
 * is not listed as a generic "Container". The editor sees the authored div
 * (`notes`); the rendered output uses `emiljs-notes` (SPEC A42).
 */
const CLASS_LABELS: Record<string, string> = {
  aside: 'Aside',
  notes: 'Speaker notes',
  'emiljs-notes': 'Speaker notes',
  'panel-tabset': 'Tabset',
  columns: 'Columns',
  column: 'Column',
  rows: 'Rows',
  row: 'Row',
};

/** A short, non-pictographic glyph distinguishing a row's type at a glance, matched to its `TAG_LABELS`/`labelFor` label rather than the DOM tag directly (so "Image" -- a `<p>` wrapping only an `<img>` -- gets its own icon distinct from "Paragraph"). */
const TYPE_ICONS: Record<string, string> = {
  Heading: 'H',
  Paragraph: '¶',
  List: '•',
  'Definition list': '≡',
  Table: '▦',
  Quote: '"',
  'Code block': '</>',
  Container: '▢',
  Image: '▣',
  Math: '∑',
  HTML: '<>',
  Video: '▶',
  Audio: '♪',
  Embed: '⧉',
  'Graphviz diagram': '⬡',
  Aside: '◫',
  Callout: '!',
  'Speaker notes': '✎',
  Tabset: '⊟',
  Columns: '⫴',
  Column: '▯',
  Rows: '☰',
  Row: '▬',
};

export function iconFor(label: string): string {
  // "<kind> container" (a `<div>` named by its first child) keeps the
  // container icon.
  if (label.endsWith(' container')) return TYPE_ICONS.Container!;
  return TYPE_ICONS[label] ?? '•';
}

/**
 * A positioned image (`::: {left=8 top=35}` around `![](...)`) is a `<div>`
 * whose only element child is an image paragraph, and a captioned image
 * (SPEC A29) is a `<figure>` holding an `<img>` plus a `<figcaption>`. Both
 * read as "Image" in the list. Label-only: `isImageElement` stays strict
 * because the formatting toolbar and text editing share it.
 */
function isWrappedImage(el: Element): boolean {
  if (el.tagName === 'DIV') {
    return el.children.length === 1 && isImageElement(el.children[0]!);
  }
  if (el.tagName === 'FIGURE') {
    return (
      el.getAttribute('role') !== 'img' &&
      el.querySelector(':scope > img, :scope > p > img') !== null
    );
  }
  return false;
}

/**
 * A display-math block (`$$...$$`, SPEC A36) is an anchored wrapper `<div>`
 * around the renderer's MathML, either a bare `<math>` or KaTeX's
 * `<span class="katex"><math>`, plus an equation-number span when labelled.
 * Hand-written MathML in a `{=html}` fence has the same shape.
 */
function isDisplayMath(el: Element): boolean {
  if (el.tagName !== 'DIV') return false;
  // A labelled equation (`{#eq-x number=1}`, SPEC A41) adds a number span
  // beside the formula.
  const parts = Array.from(el.children).filter(
    (c) => !c.classList.contains('emiljs-equation-number'),
  );
  if (parts.length !== 1) return false;
  const child = parts[0]!;
  return (
    child.tagName.toLowerCase() === 'math' ||
    (child.tagName === 'SPAN' && child.querySelector('math') !== null)
  );
}

const MEDIA_LABELS: Record<string, string> = {
  VIDEO: 'Video',
  AUDIO: 'Audio',
  IFRAME: 'Embed',
};

/**
 * A block whose only content is a media element: a one-line `<video ...>
 * </video>` is inline HTML, so it arrives as a `<p>` around the element, and a
 * multi-line one arrives in the anchored raw-HTML wrapper `<div>` (SPEC A34).
 */
function mediaLabel(el: Element): string | null {
  if (el.tagName !== 'P' && el.tagName !== 'DIV') return null;
  if (el.children.length !== 1 || el.textContent?.trim()) return null;
  return MEDIA_LABELS[el.children[0]!.tagName] ?? null;
}

/**
 * An empty step gate (`::: {.step for="#x"}` with nothing inside, SPEC A45) is
 * a step with no content of its own: it only drives another element's state,
 * so it is not listed.
 */
function isEmptyStepGate(el: Element | null): boolean {
  return (
    !!el &&
    el.tagName === 'DIV' &&
    el.hasAttribute('data-step') &&
    el.children.length === 0 &&
    !el.textContent?.trim()
  );
}

/**
 * The label of a wrapper's one child, when the wrapper holds nothing else and
 * the child has a recognised type (not another generic container or raw HTML),
 * else `null`.
 */
function soleChildLabel(el: Element): string | null {
  if (el.children.length !== 1) return null;
  const text = Array.from(el.childNodes).some(
    (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
  );
  if (text) return null;
  const label = labelFor(el.children[0]!);
  return label === 'HTML' ||
    label === 'Block' ||
    label === 'Container' ||
    label.endsWith(' container')
    ? null
    : label;
}

/** A human label for a block's type, read off its live DOM node's tag (a `<p>` wrapping only an `<img>` is labeled "Image" rather than "Paragraph"). */
export function labelFor(el: Element | null): string {
  if (!el) return 'Block';
  if (isImageElement(el) || isWrappedImage(el)) return 'Image';
  if (isDisplayMath(el)) return 'Math';
  const media = mediaLabel(el);
  if (media) return media;
  // The `graphviz` extension's diagram (`<figure data-ext-graphviz>`, SPEC
  // A46), bare or inside the anchored wrapper `<div>` a fence handler gets.
  if (
    el.matches('[data-ext-graphviz]') ||
    el.querySelector(':scope > [data-ext-graphviz]')
  ) {
    return 'Graphviz diagram';
  }
  if (el.tagName === 'ASIDE') return 'Speaker notes';
  if (el.tagName === 'DIV' || el.tagName === 'DETAILS') {
    for (const cls of el.classList) {
      const label = CLASS_LABELS[cls];
      if (label) return label;
      // Bundled callouts: `.callout-note`, `.callout-tip`, ... (a `collapse=`
      // callout is a `<details>`, not a `<div>`).
      if (cls.startsWith('callout-')) return 'Callout';
    }
  }
  // A raw HTML block (SPEC A34) renders inside a wrapper `<div>` carrying
  // only the anchor. The DOM does not mark where the wrapper came from, so a
  // `<div>` with no class, id or style is read as raw HTML, unless it holds
  // exactly one element that has a type of its own: a lock or hide wrapper
  // (`::: {locked=true}`, issue #556) around a list, table, code block or
  // equation is named by that element, the same as when it is unwrapped.
  if (
    el.tagName === 'DIV' &&
    el.classList.length === 0 &&
    !el.id &&
    !el.hasAttribute('style')
  ) {
    return soleChildLabel(el) ?? 'HTML';
  }
  // Any other `<div>` (a positioned `::: {left=5 top=25}`, a custom class) is
  // a generic container, named by what its first child is: "Paragraph
  // container", "List container", and so on.
  const first = el.tagName === 'DIV' ? el.firstElementChild : null;
  if (first) {
    const inner = labelFor(first);
    if (inner !== 'Container' && inner !== 'Block') {
      return `${inner} container`;
    }
  }
  return TAG_LABELS[el.tagName] ?? 'Block';
}

/** Whether a block is unfilled layout-skeleton/template scaffolding, not real authored content (contract SPEC A25). */
function isPlaceholder(el: Element | null): boolean {
  return el?.getAttribute('data-emiljs-placeholder') === 'true';
}

/**
 * A single-line, ellipsized preview of a block's rendered plain text. A
 * placeholder block (SPEC A25) has no real text of its own -- its prompt is
 * CSS-generated content (`::before`, never a real text node), so
 * `el.textContent` is empty for it -- shows the prompt string instead, read
 * straight off `data-emiljs-placeholder-text`, so the row doesn't look like
 * an empty/broken block.
 */
function previewFor(el: Element | null): string {
  if (isPlaceholder(el)) {
    return el?.getAttribute('data-emiljs-placeholder-text') ?? '';
  }
  const text = (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text.length > PREVIEW_LENGTH
    ? `${text.slice(0, PREVIEW_LENGTH).trimEnd()}…`
    : text;
}

interface RowRect {
  top: number;
  height: number;
}

interface DragState {
  from: number;
  rects: RowRect[];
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

export type ArrangeAction = 'front' | 'forward' | 'backward' | 'back';

const ARRANGE_ACTIONS: {
  action: ArrangeAction;
  label: string;
  glyph: string;
  /** The canvas shortcut for the same action, shown in the button's hint. */
  command: CommandId;
}[] = [
  {
    action: 'front',
    label: 'Bring to front',
    glyph: '⤒',
    command: 'bringToFront',
  },
  {
    action: 'forward',
    label: 'Bring forward',
    glyph: '↑',
    command: 'bringForward',
  },
  {
    action: 'backward',
    label: 'Send backward',
    glyph: '↓',
    command: 'sendBackward',
  },
  { action: 'back', label: 'Send to back', glyph: '⤓', command: 'sendToBack' },
];

/** The `moveBlock` target slot for a layer action: later blocks paint on top, so "forward" is toward the end of source order. */
export function arrangeTarget(
  i: number,
  total: number,
  action: ArrangeAction,
): number {
  switch (action) {
    case 'front':
      return total - 1;
    case 'back':
      return 0;
    case 'forward':
      return Math.min(i + 1, total - 1);
    case 'backward':
      return Math.max(i - 1, 0);
  }
}

/** The index (0..rects.length) of the original slot `y` falls before — i.e. "insert before this slot." */
function slotAtY(rects: RowRect[], y: number): number {
  for (let i = 0; i < rects.length; i++) {
    if (y < rects[i]!.top + rects[i]!.height / 2) return i;
  }
  return rects.length;
}

/** Convert a "insert before original slot `raw`" index to a `moveBlock`-compatible `to` index, accounting for `from`'s removal shifting later slots left by one. */
function toIndex(from: number, raw: number, length: number): number {
  const to = raw > from ? raw - 1 : raw;
  return Math.min(Math.max(to, 0), length - 1);
}

/** How far (in slot steps: -1, 0, or 1) slot `i` should visually shift to open a gap at `to` for the dragged slot `from` (mirrors FilmStrip.tsx's `shiftFor`). */
function shiftFor(from: number, to: number, i: number): -1 | 0 | 1 {
  if (to > from && i > from && i <= to) return -1;
  if (to < from && i >= to && i < from) return 1;
  return 0;
}

export function ElementList({
  sidebarEl,
  selected,
  onSelectChange,
  selectedChild = null,
  onSelectedChildChange,
}: {
  sidebarEl: HTMLDivElement | null;
  selected: string | null;
  onSelectChange: (anchor: string | null) => void;
  /** Issue #248: the selected `.column`/`.row` child of the selected wrapper block, if any. */
  selectedChild?: number | null;
  onSelectedChildChange?: (child: number | null) => void;
}): React.JSX.Element | null {
  const { deck, index, rootEl, moveBlock, removeBlock, editSlide } =
    useEmilDeck();
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const [drag, setDrag] = useState<DragVisual | null>(null);
  const pendingFocusIndexRef = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [, forceRerenderAfterCommit] = useReducer((n: number) => n + 1, 0);

  // `labelFor`/`previewFor` below read the slide's *live* DOM (a `BlockAnchor`
  // carries no tag/type of its own) via `sectionEl.querySelector`. That DOM
  // belongs to the sibling `<Slide>`, which re-renders in the same React pass
  // as this component but commits its DOM mutations only *after* both
  // components finish rendering — so reading it during render sees the
  // *previous* commit, one edit behind. A `useLayoutEffect` keyed on `deck`
  // fires only after the whole tree's DOM has committed, and forces exactly
  // one synchronous follow-up render (before the browser paints, so no
  // visible flash) whose DOM reads are then current.
  useLayoutEffect(() => {
    forceRerenderAfterCommit();
  }, [deck]);

  // Runs after every render so a reorder's DOM update (new row order) has
  // already committed before the moved row is re-focused by its new index —
  // a block's anchor is positional (SPEC A12) and gets renumbered by the
  // move itself, so it can't be used to relocate the row afterward.
  useEffect(() => {
    const i = pendingFocusIndexRef.current;
    if (i === null) return;
    pendingFocusIndexRef.current = null;
    const rows =
      listRef.current?.querySelectorAll<HTMLButtonElement>('.element-list-row');
    rows?.[i]?.focus();
  });

  useCommandHandlers({
    listBackward: (e) => arrangeRow(e, 'backward'),
    listForward: (e) => arrangeRow(e, 'forward'),
    listToBack: (e) => arrangeRow(e, 'back'),
    listToFront: (e) => arrangeRow(e, 'front'),
    listDelete: deleteRow,
  });

  if (!sidebarEl) return null;

  const slide = deck.slides[index];
  if (!slide) return null;

  const sectionEl = findSlideEl(rootEl, slide.id);
  const total = slide.blocks.length;

  function labelForBlock(block: BlockAnchor): string {
    return labelFor(
      sectionEl?.querySelector(`[data-emiljs-anchor="${block.anchor}"]`) ??
        null,
    );
  }

  /** A locked block (or any block on a locked slide) keeps its place in the stacking order (issue #172). */
  function isMoveBlocked(from: number): boolean {
    const block = slide!.blocks[from];
    return !block || isBlockLocked(slide!, block);
  }

  function commitMove(from: number, to: number): void {
    if (isMoveBlocked(from)) return;
    setAnnouncement(
      `Moved ${labelForBlock(slide!.blocks[from]!)} to position ${to + 1} of ${total}.`,
    );
    pendingFocusIndexRef.current = to;
    moveBlock(index, from, to);
  }

  /**
   * Deletes the block at `i` (issue #202). Anchors are recomputed
   * sequentially (`b0`, `b1`, ... SPEC A12) on every write-back, so the
   * remaining block that takes over slot `i` (or the new last slot, if `i`
   * was last) is always addressable as `b${nextIndex}` without waiting for a
   * reparse — the same trick `AddElementMenu` relies on for its own insert.
   */
  function commitDelete(i: number): void {
    const block = slide!.blocks[i]!;
    if (isBlockLocked(slide!, block)) return;
    const remaining = total - 1;
    setAnnouncement(
      `Deleted ${labelForBlock(block)}. ${remaining} element${remaining === 1 ? '' : 's'} remaining.`,
    );
    if (selected === block.anchor) {
      const nextIndex = remaining > 0 ? Math.min(i, remaining - 1) : -1;
      onSelectChange(nextIndex >= 0 ? `b${nextIndex}` : null);
    }
    if (remaining > 0) {
      pendingFocusIndexRef.current = Math.min(i, remaining - 1);
    }
    removeBlock(index, i);
  }

  /** Lock/unlock the block at `i` (issue #172): a locked block can't be moved, resized, edited or deleted. */
  function toggleLock(i: number): void {
    if (isSlideLocked(slide!)) return;
    const block = slide!.blocks[i]!;
    const nextLocked = !isBlockLocked(slide!, block);
    const next = setLockedAttr(slide!.source, block, nextLocked);
    if (next !== slide!.source) editSlide(index, next);
    setAnnouncement(
      `${nextLocked ? 'Locked' : 'Unlocked'} ${labelForBlock(block)}.`,
    );
  }

  /** Hide/show the block at `i` (issue #173): a hidden block stays in the source and keeps its space, it just isn't drawn. */
  function toggleHidden(i: number): void {
    if (isSlideLocked(slide!)) return;
    const block = slide!.blocks[i]!;
    const nextHidden = !readHiddenAttr(slide!.source, block);
    const next = setHiddenAttr(slide!.source, block, nextHidden);
    if (next !== slide!.source) editSlide(index, next);
    setAnnouncement(
      `${nextHidden ? 'Hid' : 'Showed'} ${labelForBlock(block)}.`,
    );
  }

  function beginDrag(
    e: React.PointerEvent<HTMLButtonElement>,
    i: number,
  ): void {
    const list = listRef.current;
    if (!list || isMoveBlocked(i)) return;
    const rects = Array.from(
      list.querySelectorAll<HTMLElement>('.element-list-row'),
    ).map((el): RowRect => {
      const r = el.getBoundingClientRect();
      return { top: r.top, height: r.height };
    });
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
    if (Math.abs(dy) < CLICK_THRESHOLD_PX) return; // A click: onClick handles selection.

    suppressClickRef.current = true;
    const rawTarget = slotAtY(state.rects, e.clientY);
    const to = toIndex(state.from, rawTarget, state.rects.length);
    if (to !== state.from) commitMove(state.from, to);
  }

  /** Layer ordering (issue #139): the list is in source order, so the last row paints on top; "front" is the last slot, "back" the first. */
  function arrange(i: number, action: ArrangeAction): void {
    const to = arrangeTarget(i, total, action);
    if (to === i) return;
    commitMove(i, to);
  }

  const selectedIndex = slide.blocks.findIndex((b) => b.anchor === selected);

  // Row shortcuts (issue #373): the dispatcher only offers these keys while a
  // row has focus (`shortcuts/registry.ts`, scope `elementList`).
  function rowIndex(e: KeyboardEvent): number | null {
    const row = (e.target as Element | null)?.closest<HTMLElement>(
      ELEMENT_ROW_SELECTOR,
    );
    const i = Number(row?.dataset.elementIndex);
    return row && Number.isInteger(i) ? i : null;
  }

  function arrangeRow(e: KeyboardEvent, action: ArrangeAction): boolean {
    const i = rowIndex(e);
    if (i === null) return false;
    arrange(i, action);
    return true;
  }

  function deleteRow(e: KeyboardEvent): boolean {
    const i = rowIndex(e);
    if (i === null) return false;
    commitDelete(i);
    return true;
  }

  return createPortal(
    <>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="element-list-live"
      >
        {announcement}
      </div>
      {selectedIndex >= 0 && (
        <div role="group" aria-label="Arrange" className="element-list-arrange">
          {ARRANGE_ACTIONS.map(({ action, label, glyph, command }) => (
            <Tooltip key={action} label={label} command={command}>
              <button
                type="button"
                className="element-list-arrange-button"
                aria-label={label}
                disabled={
                  isMoveBlocked(selectedIndex) ||
                  arrangeTarget(selectedIndex, total, action) === selectedIndex
                }
                onClick={() => arrange(selectedIndex, action)}
              >
                <span aria-hidden="true">{glyph}</span>
              </button>
            </Tooltip>
          ))}
        </div>
      )}
      <div
        ref={listRef}
        role="list"
        aria-label="Elements"
        className="element-list"
      >
        {slide.blocks.length === 0 && (
          <p className="element-list-empty">No elements on this slide.</p>
        )}
        {slide.blocks.map((block, i) => {
          const el =
            sectionEl?.querySelector(
              `[data-emiljs-anchor="${block.anchor}"]`,
            ) ?? null;
          const active = selected === block.anchor;
          const dragging = drag?.from === i;
          const shift = drag && !dragging ? shiftFor(drag.from, drag.to, i) : 0;
          const transform = dragging
            ? `translateY(${drag.dy}px)`
            : shift !== 0
              ? `translateY(${shift * drag!.step}px)`
              : undefined;
          const label = labelFor(el);
          const locked = isBlockLocked(slide, block);
          const slideLocked = isSlideLocked(slide);
          const hidden = readHiddenAttr(slide.source, block);
          const placeholder = isPlaceholder(el);
          // Issue #248: a `.columns`/`.rows` wrapper lists its `.column`/
          // `.row` children as nested, individually selectable rows. They
          // use their own class (not `.element-list-row`) so drag-reorder's
          // per-row rect indexing, which is by top-level block, is unchanged.
          const childEls =
            el && onSelectedChildChange
              ? structuralChildEls(slide.source, block, el)
              : [];
          const childClass = structuralChildClass(slide.source, block);
          return (
            <Fragment key={block.anchor}>
              <div
                className="element-list-row-wrap"
                hidden={
                  label === 'Speaker notes' || isEmptyStepGate(el) || undefined
                }
              >
                <button
                  type="button"
                  role="listitem"
                  aria-label={`${label} block${placeholder ? ', placeholder' : ''}`}
                  aria-current={active ? 'true' : undefined}
                  aria-grabbed={dragging ? 'true' : undefined}
                  onPointerDown={(e) => beginDrag(e, i)}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  data-element-index={i}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    onSelectChange(block.anchor);
                  }}
                  className="element-list-row"
                  data-active={active ? 'true' : undefined}
                  data-hidden={hidden ? 'true' : undefined}
                  style={{
                    transform,
                    // The dragged row tracks the pointer instantly; every other
                    // row eases into its shifted (or settled) slot, so the gap
                    // opens and closes fluidly rather than jumping.
                    transition: dragging ? 'none' : 'transform 150ms ease',
                    position: dragging ? 'relative' : undefined,
                    zIndex: dragging ? 1 : undefined,
                    touchAction: 'none',
                  }}
                >
                  <span className="element-list-row-icon" aria-hidden="true">
                    {iconFor(label)}
                  </span>
                  <span className="element-list-row-text">
                    <span className="element-list-row-type">{label}</span>
                    <span
                      className="element-list-row-preview"
                      data-placeholder={placeholder ? 'true' : undefined}
                    >
                      {previewFor(el)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="element-list-row-lock"
                  aria-label={`Lock ${label.toLowerCase()} block`}
                  aria-pressed={locked}
                  disabled={slideLocked}
                  title={
                    slideLocked
                      ? 'Locked with the slide'
                      : locked
                        ? 'Unlock'
                        : 'Lock'
                  }
                  onClick={() => toggleLock(i)}
                >
                  <span aria-hidden="true">{locked ? '🔒' : '🔓'}</span>
                </button>
                <button
                  type="button"
                  className="element-list-row-hide"
                  aria-label={`Hide ${label.toLowerCase()} block`}
                  aria-pressed={hidden}
                  disabled={slideLocked}
                  title={hidden ? 'Show' : 'Hide'}
                  onClick={() => toggleHidden(i)}
                >
                  <span aria-hidden="true">{hidden ? '🙈' : '👁'}</span>
                </button>
                <button
                  type="button"
                  className="element-list-row-delete"
                  aria-label={`Delete ${label.toLowerCase()} block`}
                  disabled={locked}
                  onClick={() => commitDelete(i)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
              {childEls.map((childEl, c) => {
                const childActive = active && selectedChild === c;
                return (
                  <button
                    key={c}
                    type="button"
                    className="element-list-child-row"
                    aria-label={`${childClass === 'row' ? 'Row' : 'Column'} ${c + 1}`}
                    aria-current={childActive ? 'true' : undefined}
                    data-active={childActive ? 'true' : undefined}
                    onClick={() => {
                      onSelectChange(block.anchor);
                      onSelectedChildChange!(c);
                    }}
                  >
                    <span className="element-list-row-type">
                      {`${childClass === 'row' ? 'Row' : 'Column'} ${c + 1}`}
                    </span>
                    <span className="element-list-row-preview">
                      {previewFor(childEl)}
                    </span>
                  </button>
                );
              })}
            </Fragment>
          );
        })}
      </div>
    </>,
    sidebarEl,
  );
}
