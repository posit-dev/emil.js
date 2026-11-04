/**
 * M7.b — drag/resize (editor.md §3, ROADMAP Stage 7), the stage gate itself:
 * dragging or resizing a block writes back canvas-unit position/size as
 * inline `left`/`top`/`width`/`height` attributes on the block (contract
 * SPEC A13) and re-renders identically at every viewport size, because
 * percentages are relative to the slide's fixed `--emiljs-basis` canvas
 * (DESIGN 5.2), not the viewport. A third gesture, rotate (issue #207), works
 * the same way: dragging the handle above the selected block's top edge
 * writes back a `rotate` degrees attribute, pivoting around the box's own
 * center.
 *
 * Renders as `children` of `<Deck>` (react.md §2): inside the deck context,
 * outside the `.emiljs` contract container. Each block gets a `position:
 * fixed` handle box, kept aligned with the live slide element by measuring
 * its viewport rect only on mount/slide-change/layout-change (`ResizeObserver`
 * + a `resize`/`scroll` listener) -- never on every pointermove, which would
 * force a synchronous reflow per frame. During a drag/resize gesture the
 * slide's rect is measured exactly once, at pointerdown, and cached; every
 * subsequent pointermove computes the next box via pure arithmetic
 * (`geometry.ts`) against that cached rect. Every pointermove also writes
 * that box straight onto the real block's DOM node (`applyLiveStyle`), via
 * the same `--emiljs-pos-*`/`data-emiljs-positioned` contract the committed
 * render produces (SPEC A13) -- so the block visibly tracks the drag --
 * without touching React state for the model. The box is committed -- via
 * `setPositionAttrs`, which wraps the block in a fenced div (issue #117)
 * carrying the position on its own opening fence line, rather than planting
 * it inside the block's own content line -- and written back through
 * `editSlide` (the same body write-back `BlockTextEditor` uses) -- only on
 * pointerup, matching `SlidePropertyEditor`/`BlockTextEditor`'s
 * commit-on-finish discipline (no write-back spam mid-gesture); because the
 * live DOM write already matches what that commit will render, the handoff
 * is visually seamless.
 *
 * Selection is opt-in and controlled by the caller (`selected`/`onSelect`):
 * when omitted, every block shows its handles at once (the original,
 * always-on behavior); when `selected` is passed (even `null`), only the
 * selected block gets resize handles, pressing another block reports its
 * anchor via `onSelect` and arms a move drag in the same gesture (so
 * press-and-drag moves it without native text selection), and
 * double-clicking the selected block reports `onEditRequest` so a caller can
 * swap in `BlockTextEditor`'s single-block mode.
 *
 * Multi-select (issue #138): `extraSelected` lists further anchors selected
 * alongside the primary `selected` one, and `onSelectionChange` reports a new
 * full selection (primary first). Shift-clicking a block toggles it in/out of
 * the group, and dragging on empty slide area draws a marquee that selects
 * every block it touches. Dragging any member of a multi-selection moves the
 * whole group by the same delta (so relative offsets are preserved) and
 * commits every member in one `editSlide` call. A multi-selection also gets a
 * frame around its unlocked members with four corner handles: dragging one
 * scales every member with the frame (Shift keeps its proportions), again in
 * one `editSlide` call. Per-block resize/rotate handles only show for a single
 * selection; there is no group rotate.
 *
 * A locked block (issue #172: `locked=true` on the block, or a locked slide, SPEC A32) can be selected but
 * not moved: no drag, no resize/rotate handles, no edit request, and it
 * stays put while a group it belongs to is dragged.
 *
 * Snapping (issue #147): when a `snap` option is passed, a move or corner
 * resize (a single block, or a multi-selection's group move and frame resize)
 * is pulled onto the nearest snap line within a few px (`snap.ts`). The lines
 * are built once at pointerdown, like the slide rect, and the adjustment is
 * applied inside `currentBoxes`, so the live preview and the pointerup commit
 * stay identical. Holding Alt bypasses snapping for the gesture; rotate never
 * snaps. The lines the box sits on are drawn by `SnapGuides` while snapped.
 * Smart guides (issue #137, `snap.smart`) add the slide's edges and center
 * and the other blocks' edges and centers as lines (built once, from the
 * blocks' measured boxes at pointerdown), and a move also snaps to equal
 * spacing between blocks; a resize snaps to the lines but not to spacing.
 *
 * Two things matter for that hand-off to `BlockTextEditor` (issue #129):
 * `editingAnchor` marks whichever block is currently text-editing so its
 * handle becomes click-through (`pointer-events: none`) and hides its resize
 * handles -- otherwise this overlay, which sits on top of the real slide
 * content, would swallow every click meant to place a cursor/select text in
 * the now-`contentEditable` element underneath. And a pointerdown+pointerup
 * with zero net movement (e.g. the stationary first half of a double-click
 * on an already-selected block) is not a real drag and must not commit a
 * position wrapper just because the block was clicked -- see the box-unchanged
 * guard in `endDrag`.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import type { BlockAnchor } from '@emiljs/core';
import { useEmilDeck } from '@emiljs/react';
import {
  blockText,
  isBlockLocked,
  isFencedWrapper,
  readFlipAttr,
  replaceBlockText,
  setPositionAttrs,
} from './blocks.js';
import { isImageElement } from './elementKind.js';
import {
  angleDeg,
  boxToRect,
  dragBox,
  groupBounds,
  resizeBox,
  rotateBox,
  scaleBoxInGroup,
  rotatedBounds,
  type Box,
  type Edges,
  type Rect,
  type ResizeHandle,
} from './geometry.js';
import {
  buildSnapLines,
  snapMove,
  snapResizeBox,
  snapThreshold,
  type SnapGap,
  type SnapLine,
  type SnapOptions,
} from './snap.js';
import { SnapGuides } from './SnapGuides.js';
import { findSlideEl, useBlockBoxes } from './useBlockBoxes.js';

export interface DragResizeOverlayProps {
  /**
   * What a move or resize snaps to (issue #147): omit it for no snapping.
   * Holding Alt during a gesture bypasses snapping for that gesture.
   */
  snap?: SnapOptions;
  /** Slide index to overlay; defaults to the deck's current nav index. */
  index?: number;
  /** Controlled selected block anchor; omit to show every block's handles at once. */
  selected?: string | null;
  /** Called when a block is clicked while selection is controlled. */
  onSelect?: (anchor: string | null) => void;
  /**
   * Called when the selected block is double-clicked, with the double-click's
   * own viewport coordinates so the caller can place the caret where the
   * user actually clicked (issue #57/#129) rather than defaulting to the end
   * of the text.
   */
  onEditRequest?: (anchor: string, point: { x: number; y: number }) => void;
  /**
   * Called when an already-selected block's own body (not a resize handle)
   * is clicked again -- a pointerdown+pointerup with zero net movement,
   * distinct from the first click that selects it (`onSelect`, fired on a
   * not-yet-selected block instead) and from a genuine double-click
   * (`onEditRequest`, which still also fires right after this for a real
   * double-click gesture -- the two aren't mutually exclusive). Lets a
   * caller give some block kinds (e.g. an unfilled image placeholder, issue
   * #318) a "click when selected" action distinct from drag-to-move,
   * without reinventing this click/drag distinction itself. `point` is the
   * click's viewport coordinates (issue #248: lets a caller hit-test which
   * `.column`/`.row` child of a selected wrapper was clicked).
   */
  onClick?: (anchor: string, point: { x: number; y: number }) => void;
  /**
   * The anchor currently in text-edit mode (e.g. via `BlockTextEditor`), if
   * any: that block's handle becomes click-through (`pointer-events: none`)
   * so pointer/click events reach the real, now-`contentEditable` element
   * underneath instead of starting a drag, and its resize handles hide
   * (dragging and typing at once makes no sense).
   */
  editingAnchor?: string | null;
  /** Anchors selected in addition to `selected` (issue #138); they move together with it. */
  extraSelected?: string[];
  /** Called with the new full selection (primary first) on shift-click or marquee select (issue #138). */
  onSelectionChange?: (anchors: string[]) => void;
  /**
   * Where a marquee may start (issue #138): defaults to the slide itself, but a
   * caller can pass the whole canvas pane so a drag begun in the margin around
   * the slide works too. Presses on handles, buttons and inputs never start one.
   */
  marqueeEl?: HTMLElement | null;
}

interface DragState {
  anchor: string;
  mode: 'move' | 'resize' | 'rotate';
  handle?: ResizeHandle;
  rect: Rect;
  start: Box;
  startClientX: number;
  startClientY: number;
  pointerId: number;
  /** A resize's floor, in canvas percent -- the block's own unconstrained
   * content size at gesture start, so a resize can't clip the text it holds. */
  minSize?: { w: number; h: number };
  /** Whether this block is an image (issue #205), the only kind `currentBox`
   * will lock to its own box ratio while Shift is held; false for any other
   * block kind, which never locks regardless of Shift. */
  canLockAspectRatio: boolean;
  /**
   * A rotate gesture's pivot (the box's own center, in viewport px, measured
   * once at pointerdown like `rect`) and the pointer's own starting angle
   * around it (issue #207) -- only set for `mode: 'rotate'`; `currentBox`
   * uses both to turn the pointer's subsequent movement into a rotation
   * delta rather than an absolute angle.
   */
  rotateCenter?: { x: number; y: number };
  rotateStartAngle?: number;
  /** Snap lines for this gesture, built once at pointerdown (siblings and the grid don't move mid-drag). */
  snapLines: SnapLine[];
  /** The other blocks' rotated bounds, for equal-spacing snaps (smart guides, issue #137). */
  siblings: Edges[];
  /** The rest of a multi-selection's members, moved by the same delta (issue #138); `move` mode only. */
  others?: Array<{ anchor: string; start: Box; el: HTMLElement | null }>;
  /**
   * A group resize (issue #138): `mode` is `'resize'` and `handle` is the frame
   * corner being dragged; `bounds` is the frame at gesture start and every
   * movable member is scaled along with it. `anchor` is the primary selection.
   */
  group?: {
    bounds: Box;
    members: Array<{ anchor: string; start: Box; el: HTMLElement | null }>;
  };
}

/**
 * The element a resize gesture should treat as "the block's own content",
 * unwrapping a single-child position fence (SPEC A13/issue #117) the same
 * way `BlockTextEditor`'s `resolveEditTarget` does, so a positioned image
 * (wrapped in `::: {left=... ...}`) is still recognized as an image rather
 * than as its generic `<div>` wrapper.
 */
function resolveContentEl(
  source: string,
  block: BlockAnchor,
  wrapperEl: HTMLElement,
): Element {
  if (isFencedWrapper(source, block) && wrapperEl.children.length === 1) {
    return wrapperEl.children[0]!;
  }
  return wrapperEl;
}

const HANDLE_OFFSETS: Record<ResizeHandle, React.CSSProperties> = {
  nw: { top: -5, left: -5 },
  ne: { top: -5, right: -5 },
  sw: { bottom: -5, left: -5 },
  se: { bottom: -5, right: -5 },
};

const HANDLES: ResizeHandle[] = ['nw', 'ne', 'sw', 'se'];

/** The corner a handle sits at in an unflipped frame so a flip puts it at `handle` (issue #488). */
function flipHandle(
  handle: ResizeHandle,
  flipX: number,
  flipY: number,
): ResizeHandle {
  const ns = flipY === -1 ? (handle[0] === 'n' ? 's' : 'n') : handle[0];
  const ew = flipX === -1 ? (handle[1] === 'w' ? 'e' : 'w') : handle[1];
  return `${ns}${ew}` as ResizeHandle;
}

/** How far above the box's top edge the rotate handle (issue #207) floats, in px. */
const ROTATE_HANDLE_OFFSET_PX = 24;

export function DragResizeOverlay({
  snap,
  index,
  selected,
  onSelect,
  onEditRequest,
  onClick,
  editingAnchor,
  extraSelected,
  onSelectionChange,
  marqueeEl,
}: DragResizeOverlayProps): React.JSX.Element | null {
  const selectionControlled = selected !== undefined;
  const { deck, rootEl, index: navIndex, editSlide } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const slide = deck.slides[activeIndex];

  if (!slide) {
    throw new Error(`DragResizeOverlay: no slide at index ${activeIndex}`);
  }
  const activeSlide = slide;

  const sectionEl = findSlideEl(rootEl, activeSlide.id);
  const { slideRect, boxes, setBox } = useBlockBoxes(rootEl, activeSlide);
  const [live, setLive] = useState<Record<string, Box> | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  // The snap lines the current gesture sits on, drawn while it is snapped.
  const [snapHits, setSnapHits] = useState<SnapLine[]>([]);
  const [snapGaps, setSnapGaps] = useState<SnapGap[]>([]);
  const extra = extraSelected ?? [];
  const dragRef = useRef<DragState | null>(null);
  const dragElRef = useRef<HTMLElement | null>(null);
  // True when the current move gesture's pointerdown is what selected the block.
  const selectingPressRef = useRef(false);

  // Safety net for a drag interrupted without a pointerup/pointercancel
  // (e.g. the overlay unmounts mid-gesture): don't leave text selection
  // disabled on the whole page.
  useLayoutEffect(() => {
    return () => {
      document.body.style.userSelect = '';
    };
  }, []);

  // Move/resize the real block in the live DOM on every pointermove, using
  // the exact same custom properties and attribute the committed render
  // would eventually produce (render.ts's `positionStyle`/A13), so the
  // handoff to the post-commit re-render at pointerup is pixel-identical --
  // no visible jump -- while still deferring the model update (and its
  // parse/serialize cost) until the gesture ends.
  // A press that lands on the slide's own `<img>` instead of a block handle
  // (e.g. a `.full-bleed` image, which is out of flow so its block's measured
  // box is empty) would otherwise start the browser's native image drag and
  // show a ghost copy following the cursor. Block moves go through the
  // handles, never native drag-and-drop, so cancel it for the slide.
  useLayoutEffect(() => {
    if (!sectionEl) return;
    function onDragStart(e: DragEvent): void {
      e.preventDefault();
    }
    sectionEl.addEventListener('dragstart', onDragStart);
    return () => sectionEl.removeEventListener('dragstart', onDragStart);
  }, [sectionEl]);

  // Marquee select (issue #138): a press on the slide that no block handle
  // caught (the handles sit above the slide, so their presses never reach it)
  // starts a rubber band; releasing selects every block it touches.
  useLayoutEffect(() => {
    const regionEl = marqueeEl ?? sectionEl;
    if (!regionEl || !selectionControlled || !onSelectionChange) return;
    const onSelectionChangeFn = onSelectionChange;
    function onDown(e: PointerEvent): void {
      if (e.button !== 0 || editingAnchor) return;
      if (
        (e.target as Element | null)?.closest(
          '[aria-label^="Position "], button, input, select, textarea, a, [role="button"], [role="separator"], [data-emiljs-guide-handle], [contenteditable="true"]',
        )
      ) {
        return;
      }
      const originX = e.clientX;
      const originY = e.clientY;
      let active = false;
      // Suppress native text selection from the press itself: waiting for the
      // first move is too late, the browser has already started highlighting.
      const noSelect = (ev: Event): void => ev.preventDefault();
      document.addEventListener('selectstart', noSelect);
      document.body.style.userSelect = 'none';
      window.getSelection()?.removeAllRanges();
      const rectAt = (x: number, y: number): Rect => ({
        left: Math.min(originX, x),
        top: Math.min(originY, y),
        width: Math.abs(x - originX),
        height: Math.abs(y - originY),
      });
      function onMove(ev: PointerEvent): void {
        if (
          !active &&
          Math.hypot(ev.clientX - originX, ev.clientY - originY) < 3
        ) {
          return;
        }
        active = true;
        setMarquee(rectAt(ev.clientX, ev.clientY));
      }
      function onUp(ev: PointerEvent): void {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setMarquee(null);
        document.removeEventListener('selectstart', noSelect);
        document.body.style.userSelect = '';
        if (!active) return;
        const m = rectAt(ev.clientX, ev.clientY);
        const sr = sectionEl!.getBoundingClientRect();
        const hits = activeSlide.blocks
          .filter((b) => {
            const box = boxes[b.anchor];
            if (!box) return false;
            const px = boxToRect(sr, box);
            return (
              px.left < m.left + m.width &&
              px.left + px.width > m.left &&
              px.top < m.top + m.height &&
              px.top + px.height > m.top
            );
          })
          .map((b) => b.anchor);
        onSelectionChangeFn(hits);
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }
    regionEl.addEventListener('pointerdown', onDown);
    return () => regionEl.removeEventListener('pointerdown', onDown);
  });

  function applyLiveStyle(el: HTMLElement, box: Box): void {
    el.style.setProperty('--emiljs-pos-x', `${box.x}%`);
    el.style.setProperty('--emiljs-pos-y', `${box.y}%`);
    el.style.setProperty('--emiljs-pos-w', `${box.w}%`);
    el.style.setProperty('--emiljs-pos-h', `${box.h}%`);
    el.style.setProperty('--emiljs-pos-r', `${box.r}deg`);
    el.setAttribute('data-emiljs-positioned', 'true');
  }

  /** The tab button of a tabset (SPEC A40) under a viewport point, if any: the block handles sit above it. */
  function tabAt(x: number, y: number): HTMLElement | undefined {
    const section = sectionEl;
    return section?.ownerDocument
      .elementsFromPoint?.(x, y)
      .find(
        (el): el is HTMLElement =>
          el instanceof HTMLElement &&
          el.classList.contains('emiljs-tab') &&
          section.contains(el),
      );
  }

  function beginDrag(
    e: React.PointerEvent<HTMLDivElement>,
    anchor: string,
    mode: 'move' | 'resize' | 'rotate',
    handle?: ResizeHandle,
  ): void {
    // A right-click, or a ctrl-click (macOS reports `button === 0` and also
    // fires `contextmenu`), hands the gesture to the browser's context menu,
    // so no `pointerup` would ever reach us to release the pointer capture and
    // the `userSelect` suppression below. Same guard as `FilmStrip.beginDrag`.
    if (e.button !== 0 || e.ctrlKey) return;
    const start = boxes[anchor];
    if (!sectionEl || !start) return;
    const r = sectionEl.getBoundingClientRect();
    // Dragging over text otherwise starts a native text selection (the
    // pointerdown lands on the overlay, but the browser can still select
    // whatever's under the cursor as it moves): suppress selection for the
    // gesture's duration, restored on pointerup/cancel in endDrag.
    e.preventDefault();
    document.body.style.userSelect = 'none';
    e.currentTarget.setPointerCapture(e.pointerId);
    const blockEl = sectionEl.querySelector<HTMLElement>(
      `[data-emiljs-anchor="${anchor}"]`,
    );
    // A table sizes its columns from cell content, not a requested box (its
    // rendered width/height aren't a free choice the way a text block's are),
    // so resizing it doesn't map onto a sensible result -- only a move is
    // offered (see the render below, which never shows a table its resize
    // handles); this is a second guard in case a resize gesture is ever
    // started some other way.
    if (mode === 'resize' && blockEl?.tagName === 'TABLE') return;
    // An image block (SPEC-rendered as a `<p>` wrapping a single `<img>`,
    // possibly itself wrapped in a position fence) resizes proportionally
    // while Shift is held (issue #205), same as any other block's corner
    // drag elsewhere: whether this block is an image is checked once here,
    // like the slide rect and content minimum, and threaded through to
    // `resizeBox` for the whole gesture, where `currentBox` only applies the
    // lock when the gesture's own Shift state says to. The locked ratio
    // itself (`resizeBox`'s `lockAspectRatio`) comes from the box's own
    // current shape at that point, not this element's natural pixel
    // dimensions -- matching `quarto-revealjs-editable`'s convention -- so
    // there's no need to read the `<img>` itself at all here.
    const block =
      mode === 'resize'
        ? activeSlide.blocks.find((b) => b.anchor === anchor)
        : undefined;
    const contentEl =
      block && blockEl
        ? resolveContentEl(activeSlide.source, block, blockEl)
        : undefined;
    const canLockAspectRatio = Boolean(contentEl && isImageElement(contentEl));
    // A resize's floor is the block's own content minimum -- measured once,
    // like the slide rect, rather than re-measured per pointermove (see file
    // header), so it won't track re-wrapping as width changes mid-gesture.
    // The *height* floor is just the current rendered height: a normal
    // block already wraps to fit whatever width it has right now, so that's
    // a reasonable stand-in for "tall enough for this text, at this width".
    // Width is different: an in-flow block renders at its full container
    // width by default, which is NOT a usable floor (it would forbid any
    // narrowing at all) -- `min-content` is the actual minimum, i.e. the
    // width of the longest word/run the text can't wrap any narrower than.
    //
    // None of that applies to an image (issue #205): there's no wrapped
    // content to protect from clipping, so this floor is skipped entirely
    // for one -- computed once here, before the gesture's eventual Shift
    // state is known, so it has to be skipped regardless of whether this
    // particular drag ends up locked or free. Pinning the height floor to
    // the gesture's starting height would otherwise fight a Shift-held
    // locked resize's ratio math, which derives a *smaller* height while
    // shrinking width; floored back up to where it started, the image would
    // visibly stop shrinking in height while width kept tracking the
    // pointer, breaking the lock. `resizeBox` falls back to the flat
    // `MIN_SIZE` floor on both axes when `minSize` is omitted.
    const minSize =
      mode === 'resize' && blockEl && !canLockAspectRatio
        ? (() => {
            const height = blockEl.getBoundingClientRect().height;
            const prevWidth = blockEl.style.width;
            blockEl.style.width = 'min-content';
            const minContentWidth = blockEl.getBoundingClientRect().width;
            blockEl.style.width = prevWidth;
            return {
              w: (minContentWidth / r.width) * 100,
              h: (height / r.height) * 100,
            };
          })()
        : undefined;
    const gestureRect = {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    };
    // The rotate handle's pivot is the box's own center (issue #207), not the
    // pointer's own position: computed once here, the same way the resize
    // floor above is, from the box as it stood at gesture start.
    let rotateCenter: { x: number; y: number } | undefined;
    let rotateStartAngle: number | undefined;
    if (mode === 'rotate') {
      const px = boxToRect(gestureRect, start);
      rotateCenter = { x: px.left + px.width / 2, y: px.top + px.height / 2 };
      rotateStartAngle = angleDeg(
        rotateCenter.x,
        rotateCenter.y,
        e.clientX,
        e.clientY,
      );
    }
    // Dragging a member of a multi-selection moves the whole group (issue #138).
    const others =
      mode === 'move' &&
      extra.length > 0 &&
      (anchor === selected || extra.includes(anchor))
        ? // A locked member (issue #172) stays put while the group moves.
          groupMembers().filter((m) => m.anchor !== anchor)
        : undefined;
    const siblings =
      mode === 'rotate'
        ? []
        : siblingEdges(
            [anchor, ...(others ?? []).map((o) => o.anchor)],
            gestureRect,
          );
    dragRef.current = {
      anchor,
      mode,
      handle,
      rect: gestureRect,
      start,
      startClientX: e.clientX,
      startClientY: e.clientY,
      pointerId: e.pointerId,
      minSize,
      canLockAspectRatio,
      rotateCenter,
      rotateStartAngle,
      snapLines: mode === 'rotate' ? [] : buildSnapLines(snap, siblings),
      siblings,
      others,
    };
    dragElRef.current = blockEl;
    setLive({ [anchor]: start });
  }

  /**
   * The rotated bounds of every block on the slide except `excluded`, for smart
   * guides (issue #137); empty unless they are on. Taken from the measured boxes
   * as they stand at pointerdown, which is where they stay for the gesture.
   */
  function siblingEdges(excluded: string[], rect: Rect): Edges[] {
    if (!snap?.smart) return [];
    return activeSlide.blocks.flatMap((b) => {
      const box = boxes[b.anchor];
      return box && !excluded.includes(b.anchor)
        ? [rotatedBounds(box, rect)]
        : [];
    });
  }

  /** The unlocked members of a multi-selection that have a measured box (issue #138). */
  function groupMembers(): Array<{
    anchor: string;
    start: Box;
    el: HTMLElement | null;
  }> {
    if (extra.length === 0 || !sectionEl) return [];
    return [selected, ...extra].flatMap((a) => {
      const box = a != null ? boxes[a] : undefined;
      const member = activeSlide.blocks.find((b) => b.anchor === a);
      if (a == null || !box || !member || isBlockLocked(activeSlide, member)) {
        return [];
      }
      return [
        {
          anchor: a,
          start: box,
          el: sectionEl.querySelector<HTMLElement>(
            `[data-emiljs-anchor="${a}"]`,
          ),
        },
      ];
    });
  }

  /** Start a corner resize of the whole multi-selection's frame (issue #138). */
  function beginGroupResize(
    e: React.PointerEvent<HTMLDivElement>,
    handle: ResizeHandle,
  ): void {
    if (e.button !== 0 || e.ctrlKey || !sectionEl) return;
    const members = groupMembers();
    if (members.length < 2) return;
    const r = sectionEl.getBoundingClientRect();
    e.preventDefault();
    document.body.style.userSelect = 'none';
    e.currentTarget.setPointerCapture(e.pointerId);
    const bounds = groupBounds(members.map((m) => m.start));
    const gestureRect = {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    };
    const siblings = siblingEdges(
      members.map((m) => m.anchor),
      gestureRect,
    );
    dragRef.current = {
      anchor: members[0]!.anchor,
      mode: 'resize',
      handle,
      rect: gestureRect,
      start: bounds,
      startClientX: e.clientX,
      startClientY: e.clientY,
      pointerId: e.pointerId,
      canLockAspectRatio: false,
      snapLines: buildSnapLines(snap, siblings),
      siblings,
      group: { bounds, members },
    };
    dragElRef.current = null;
    setLive(Object.fromEntries(members.map((m) => [m.anchor, m.start])));
  }

  /**
   * Every box the gesture is currently producing, keyed by anchor, plus the
   * snap lines they now sit on (issue #147). `altKey` bypasses snapping for the
   * gesture, read fresh off each event like `shiftKey`.
   */
  function currentBoxes(
    drag: DragState,
    clientX: number,
    clientY: number,
    shiftKey: boolean,
    altKey: boolean,
  ): { boxes: Record<string, Box>; hits: SnapLine[]; gaps: SnapGap[] } {
    const dx = clientX - drag.startClientX;
    const dy = clientY - drag.startClientY;
    const lines = altKey ? [] : drag.snapLines;
    const threshold = snapThreshold(drag.rect, snap?.thresholdPx);
    if (drag.group) {
      // Shift keeps the frame's own proportions, like a single block's lock.
      const rawFrame = resizeBox(
        drag.rect,
        drag.group.bounds,
        drag.handle!,
        dx,
        dy,
        undefined,
        shiftKey,
      );
      const { box: frame, hits } = snapResizeBox(
        rawFrame,
        drag.handle!,
        lines,
        threshold,
        shiftKey,
      );
      return {
        boxes: Object.fromEntries(
          drag.group.members.map((m) => [
            m.anchor,
            scaleBoxInGroup(m.start, drag.group!.bounds, frame),
          ]),
        ),
        hits,
        gaps: [],
      };
    }
    const raw = currentBox(drag, clientX, clientY, shiftKey);
    if (drag.mode === 'resize') {
      const { box, hits } = snapResizeBox(
        raw,
        drag.handle!,
        lines,
        threshold,
        !shiftKey && drag.canLockAspectRatio,
      );
      return { boxes: { [drag.anchor]: box }, hits, gaps: [] };
    }
    const rawBoxes: Record<string, Box> = { [drag.anchor]: raw };
    for (const o of drag.others ?? []) {
      rawBoxes[o.anchor] = dragBox(drag.rect, o.start, dx, dy);
    }
    if (drag.mode === 'rotate') return { boxes: rawBoxes, hits: [], gaps: [] };
    // A move: the whole group's bounds snap together, and every member shifts
    // by the same amount so relative offsets survive.
    const snapped = snapMove(
      Object.values(rawBoxes),
      drag.rect,
      lines,
      threshold,
      altKey ? [] : drag.siblings,
    );
    return {
      boxes: Object.fromEntries(
        Object.entries(rawBoxes).map(([anchor, b]) => [
          anchor,
          snapped.dx === 0 && snapped.dy === 0
            ? b
            : { ...b, x: b.x + snapped.dx, y: b.y + snapped.dy },
        ]),
      ),
      hits: snapped.hits,
      gaps: snapped.gaps,
    };
  }

  /** Mirror a gesture's boxes onto the real blocks' DOM nodes (see `applyLiveStyle`). */
  function applyLiveBoxes(
    drag: DragState,
    boxesNow: Record<string, Box>,
  ): void {
    if (dragElRef.current && boxesNow[drag.anchor]) {
      applyLiveStyle(dragElRef.current, boxesNow[drag.anchor]!);
    }
    for (const o of drag.group?.members ?? drag.others ?? []) {
      if (o.el && boxesNow[o.anchor]) applyLiveStyle(o.el, boxesNow[o.anchor]!);
    }
  }

  /**
   * `shiftKey` (issue #205) is the opt-out of an image's locked aspect
   * ratio: an image resizes proportionally by default and holding Shift
   * frees it (Canva's locked-by-default/Shift-to-distort direction). Other
   * block kinds always resize freely. Read fresh off each
   * pointermove/pointerup event rather than latched at pointerdown, so
   * toggling Shift mid-drag takes effect immediately.
   */
  function currentBox(
    drag: DragState,
    clientX: number,
    clientY: number,
    shiftKey: boolean,
  ): Box {
    if (drag.mode === 'rotate') {
      return rotateBox(
        drag.start,
        drag.rotateCenter!.x,
        drag.rotateCenter!.y,
        drag.rotateStartAngle!,
        clientX,
        clientY,
        shiftKey,
      );
    }
    const dx = clientX - drag.startClientX;
    const dy = clientY - drag.startClientY;
    return drag.mode === 'move'
      ? dragBox(drag.rect, drag.start, dx, dy)
      : resizeBox(
          drag.rect,
          drag.start,
          drag.handle!,
          dx,
          dy,
          drag.minSize,
          !shiftKey && drag.canLockAspectRatio,
        );
  }

  /**
   * Raw pointer displacement (viewport px) from the gesture's start, ignoring
   * the current box math entirely -- a plain click (or the stationary first
   * half of a double-click on an already-selected block) always has *some*
   * sub-pixel jitter between its pointerdown and pointerup coordinates (mice
   * and especially trackpads rarely report the exact same point twice), so
   * comparing the resulting *box* for exact equality (as an earlier version
   * of this fix did) doesn't reliably catch it. A small px threshold does.
   */
  function pointerDistance(
    drag: DragState,
    clientX: number,
    clientY: number,
  ): number {
    return Math.hypot(clientX - drag.startClientX, clientY - drag.startClientY);
  }

  /** Below this many px of movement, a gesture is a click, not a drag. */
  const CLICK_THRESHOLD_PX = 3;

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    // Don't move anything for sub-threshold jitter: applying live style here
    // would visibly (if briefly) nudge the block for what is, from the
    // user's perspective, just a click (#129).
    if (pointerDistance(drag, e.clientX, e.clientY) < CLICK_THRESHOLD_PX) {
      return;
    }
    const {
      boxes: next,
      hits,
      gaps,
    } = currentBoxes(drag, e.clientX, e.clientY, e.shiftKey, e.altKey);
    applyLiveBoxes(drag, next);
    setLive(next);
    setSnapHits(hits);
    setSnapGaps(gaps);
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    document.body.style.userSelect = '';
    dragRef.current = null;
    dragElRef.current = null;
    setSnapHits([]);
    setSnapGaps([]);

    // A gesture that never moved past the click threshold (e.g. the
    // stationary first half of a double-click on an already-selected block)
    // is a click, not a drag: leave the block exactly as it was, entirely
    // uncommitted, so a click never wraps/repositions an otherwise-untouched
    // block (#129 -- committing here would also replace the slide's DOM
    // mid-double-click, which can disrupt the browser's dblclick delivery to
    // BlockTextEditor).
    if (pointerDistance(drag, e.clientX, e.clientY) < CLICK_THRESHOLD_PX) {
      setLive(null);
      // Only the block's own move handle counts as "clicked it" this way --
      // a resize-handle click is a separate, smaller hit target the caller
      // shouldn't need to special-case (e.g. a corner-handle misclick
      // shouldn't open an image placeholder's file picker).
      if (drag.mode === 'move' && !selectingPressRef.current) {
        onClick?.(drag.anchor, { x: e.clientX, y: e.clientY });
      }
      return;
    }

    const { boxes: committed } = currentBoxes(
      drag,
      e.clientX,
      e.clientY,
      e.shiftKey,
      e.altKey,
    );
    applyLiveBoxes(drag, committed);
    setLive(null);
    for (const [anchor, b] of Object.entries(committed)) setBox(anchor, b);

    // Write members back last-block-first: each edit only changes lines at or
    // after its own block's start, so earlier blocks' line ranges stay valid
    // and the whole group lands in one `editSlide` call (one undo step).
    let source = activeSlide.source;
    const members = activeSlide.blocks
      .filter((b) => committed[b.anchor])
      .sort((a, b) => b.startLine - a.startLine);
    for (const block of members) {
      const text = blockText(source, block);
      const nextText = setPositionAttrs(text, committed[block.anchor]!);
      if (nextText !== text) source = replaceBlockText(source, block, nextText);
    }
    if (source !== activeSlide.source) editSlide(activeIndex, source);
  }

  if (!slideRect) return null;

  // The multi-selection's resize frame (issue #138): follows the live boxes so
  // it tracks a group move or resize in progress.
  const frameMembers = groupMembers();
  const frame =
    frameMembers.length >= 2
      ? boxToRect(
          slideRect,
          groupBounds(frameMembers.map((m) => live?.[m.anchor] ?? m.start)),
        )
      : null;

  return (
    <>
      <SnapGuides
        hits={snapHits}
        gaps={snapGaps}
        slideRect={slideRect}
        canvas={snap?.smart?.canvas}
      />
      {frame && !editingAnchor && (
        <div
          role="group"
          aria-label="Group selection"
          style={{
            position: 'fixed',
            left: frame.left,
            top: frame.top,
            width: frame.width,
            height: frame.height,
            boxSizing: 'border-box',
            outline: '1px solid #3b82f6',
            outlineOffset: '4px',
            pointerEvents: 'none',
          }}
        >
          {HANDLES.map((handle) => (
            <div
              key={handle}
              role="button"
              aria-label={`Resize group ${handle}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                beginGroupResize(e, handle);
              }}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              style={{
                position: 'absolute',
                width: 10,
                height: 10,
                background: '#3b82f6',
                touchAction: 'none',
                pointerEvents: 'auto',
                cursor: `${handle}-resize`,
                ...HANDLE_OFFSETS[handle],
              }}
            />
          ))}
        </div>
      )}
      {marquee && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: marquee.left,
            top: marquee.top,
            width: marquee.width,
            height: marquee.height,
            border: '1px solid #3b82f6',
            background: 'rgba(59, 130, 246, 0.1)',
            pointerEvents: 'none',
          }}
        />
      )}
      {activeSlide.blocks.map((block) => {
        const box = live?.[block.anchor] ?? boxes[block.anchor];
        if (!box) return null;
        const px = boxToRect(slideRect, box);
        const isInGroup = extra.includes(block.anchor);
        const isSelected =
          !selectionControlled || selected === block.anchor || isInGroup;
        const locked = isBlockLocked(activeSlide, block);
        const showHandles = isSelected && extra.length === 0 && !locked;
        const isEditing = editingAnchor === block.anchor;
        const flip = readFlipAttr(activeSlide.source, block);
        const flipX = flip === 'horizontal' || flip === 'both' ? -1 : 1;
        const flipY = flip === 'vertical' || flip === 'both' ? -1 : 1;
        // A table's rendered size follows its cell content, not a requested
        // box, so resizing it doesn't make sense (see `beginDrag`'s matching
        // guard); moving is still offered via the same fenced-div wrapper
        // every other block type uses.
        const isTable =
          sectionEl?.querySelector<HTMLElement>(
            `[data-emiljs-anchor="${block.anchor}"]`,
          )?.tagName === 'TABLE';
        return (
          <div
            key={`${activeSlide.id}-${block.anchor}`}
            role="group"
            aria-label={`Position ${block.anchor}`}
            onPointerDown={(e) => {
              if (isEditing) return;
              // Shift-click toggles this block in/out of the group (issue #138).
              if (e.shiftKey && selectionControlled && onSelectionChange) {
                e.preventDefault();
                const members = [selected, ...extra].filter(
                  (a): a is string => a != null,
                );
                onSelectionChange(
                  members.includes(block.anchor)
                    ? members.filter((a) => a !== block.anchor)
                    : [...members, block.anchor],
                );
                return;
              }
              // Pressing an unselected block selects it and arms the drag in
              // the same gesture (so a press-and-drag moves it, and
              // `beginDrag`'s preventDefault stops native text selection).
              // The selecting press itself is not a "click" for `onClick`.
              const selecting = selectionControlled && !isSelected;
              if (selecting) onSelect?.(block.anchor);
              // A tab of a tabset (SPEC A40) under the pointer is a control,
              // not block surface: this handle sits above it, so forward the
              // press as a click on the tab instead of arming a drag.
              const tab = tabAt(e.clientX, e.clientY);
              if (tab) {
                selectingPressRef.current = true;
                tab.click();
                return;
              }
              selectingPressRef.current = selecting;
              // A locked block (issue #172) selects but never starts a drag.
              if (locked) return;
              beginDrag(e, block.anchor, 'move');
            }}
            onDoubleClick={(e) => {
              // Double-clicking a tab is just two tab clicks, not an edit.
              if (
                isSelected &&
                !isEditing &&
                !locked &&
                !tabAt(e.clientX, e.clientY)
              ) {
                onEditRequest?.(block.anchor, { x: e.clientX, y: e.clientY });
              }
            }}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            style={{
              position: 'fixed',
              left: px.left,
              top: px.top,
              width: px.width,
              height: px.height,
              boxSizing: 'border-box',
              // The handle box itself rotates along with the real block
              // (issue #207) so its corner/rotate handles track the block's
              // actual rotated shape rather than sitting on its un-rotated
              // bounding rect; `transformOrigin` defaults to center, matching
              // `vocabulary.css`'s `transform: rotate(...)` on the real
              // element.
              // A flipped block (issue #488) mirrors the handle box with the
              // same transform order the real block uses (`vocabulary.css`),
              // so the rotate dot and rotation direction match the picture.
              transform:
                flipX !== 1 || flipY !== 1 || box.r
                  ? `scaleX(${flipX}) scaleY(${flipY}) rotate(${box.r}deg)`
                  : undefined,
              outline: isSelected
                ? '1px dashed #3b82f6'
                : '1px dashed transparent',
              outlineOffset: '4px',
              cursor: locked ? 'default' : isSelected ? 'move' : 'pointer',
              touchAction: 'none',
              // Let clicks fall through to the real, now-contentEditable
              // element underneath instead of starting a drag (#129).
              pointerEvents: isEditing ? 'none' : undefined,
            }}
          >
            {showHandles && !isEditing && !isTable && (
              <div
                role="button"
                aria-label={`Rotate ${block.anchor}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  beginDrag(e, block.anchor, 'rotate');
                }}
                onPointerMove={onPointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                style={{
                  position: 'absolute',
                  top: -ROTATE_HANDLE_OFFSET_PX,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  background: '#3b82f6',
                  touchAction: 'none',
                  cursor: 'grab',
                }}
              />
            )}
            {showHandles &&
              !isEditing &&
              !isTable &&
              HANDLES.map((handle) => (
                <div
                  key={handle}
                  role="button"
                  aria-label={`Resize ${block.anchor} ${handle}`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    beginDrag(e, block.anchor, 'resize', handle);
                  }}
                  onPointerMove={onPointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  style={{
                    position: 'absolute',
                    width: 10,
                    height: 10,
                    background: '#3b82f6',
                    touchAction: 'none',
                    cursor: `${handle}-resize`,
                    // Placed at the mirrored local corner so that, once the
                    // box's flip is applied, it appears at the corner it is
                    // named for (issue #488).
                    ...HANDLE_OFFSETS[flipHandle(handle, flipX, flipY)],
                  }}
                />
              ))}
          </div>
        );
      })}
    </>
  );
}
