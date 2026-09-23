/**
 * M7.b — drag/resize (editor.md §3, ROADMAP Stage 7), the stage gate itself:
 * dragging or resizing a block writes back canvas-unit position/size as
 * inline `left`/`top`/`width`/`height` attributes on the block (contract
 * SPEC A13) and re-renders identically at every viewport size, because
 * percentages are relative to the slide's fixed `--emiljs-basis` canvas
 * (DESIGN 5.2), not the viewport.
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
 * selected block gets resize handles, other blocks become click targets that
 * report their anchor via `onSelect` instead of starting a drag, and
 * double-clicking the selected block reports `onEditRequest` so a caller can
 * swap in `BlockTextEditor`'s single-block mode.
 */
import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import { blockText, replaceBlockText, setPositionAttrs } from './blocks.js';
import {
  boxToRect,
  dragBox,
  rectToBox,
  resizeBox,
  type Box,
  type Rect,
  type ResizeHandle,
} from './geometry.js';

export interface DragResizeOverlayProps {
  /** Slide index to overlay; defaults to the deck's current nav index. */
  index?: number;
  /** Controlled selected block anchor; omit to show every block's handles at once. */
  selected?: string | null;
  /** Called when a block is clicked while selection is controlled. */
  onSelect?: (anchor: string | null) => void;
  /** Called when the selected block is double-clicked. */
  onEditRequest?: (anchor: string) => void;
}

interface DragState {
  anchor: string;
  mode: 'move' | 'resize';
  handle?: ResizeHandle;
  rect: Rect;
  start: Box;
  startClientX: number;
  startClientY: number;
  pointerId: number;
  /** A resize's floor, in canvas percent -- the block's own unconstrained
   * content size at gesture start, so a resize can't clip the text it holds. */
  minSize?: { w: number; h: number };
}

const HANDLE_OFFSETS: Record<ResizeHandle, React.CSSProperties> = {
  nw: { top: -5, left: -5 },
  ne: { top: -5, right: -5 },
  sw: { bottom: -5, left: -5 },
  se: { bottom: -5, right: -5 },
};

const HANDLES: ResizeHandle[] = ['nw', 'ne', 'sw', 'se'];

/**
 * Read a positioned block's own `--emiljs-pos-*` inline custom properties
 * (SPEC A13) back off the live DOM node, when it carries all four -- the
 * counterpart to `applyLiveStyle` below, and to the `data-emiljs-positioned`
 * contract the committed render produces. Returns `null` for a block that
 * isn't (yet) absolutely positioned, so the caller falls back to its natural
 * in-flow rect.
 */
/**
 * A slide's `id` is only unique within its own `<Deck>` — a page with more
 * than one `<Deck>` instance (e.g. this editor's filmstrip previews sitting
 * alongside the live canvas) can render the same `id` more than once, so
 * this must never fall back to `document.getElementById`/`querySelector`.
 */
function findSlideEl(
  rootEl: HTMLElement | null,
  id: string,
): HTMLElement | null {
  return rootEl?.querySelector<HTMLElement>(`[id="${id}"]`) ?? null;
}

function readPositionStyle(el: HTMLElement): Box | null {
  if (el.getAttribute('data-emiljs-positioned') !== 'true') return null;
  const x = parseFloat(el.style.getPropertyValue('--emiljs-pos-x'));
  const y = parseFloat(el.style.getPropertyValue('--emiljs-pos-y'));
  const w = parseFloat(el.style.getPropertyValue('--emiljs-pos-w'));
  const h = parseFloat(el.style.getPropertyValue('--emiljs-pos-h'));
  if ([x, y, w, h].some(Number.isNaN)) return null;
  return { x, y, w, h };
}

export function DragResizeOverlay({
  index,
  selected,
  onSelect,
  onEditRequest,
}: DragResizeOverlayProps): React.JSX.Element | null {
  const selectionControlled = selected !== undefined;
  const { deck, rootEl, index: navIndex, editSlide } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const slide = deck.slides[activeIndex];

  if (!slide) {
    throw new Error(`DragResizeOverlay: no slide at index ${activeIndex}`);
  }
  const activeSlide = slide;

  const slideRectRef = useRef<Rect | null>(null);
  const [, forceRerender] = useReducer((c: number) => c + 1, 0);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [live, setLive] = useState<{ anchor: string; box: Box } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragElRef = useRef<HTMLElement | null>(null);

  // Safety net for a drag interrupted without a pointerup/pointercancel
  // (e.g. the overlay unmounts mid-gesture): don't leave text selection
  // disabled on the whole page.
  useLayoutEffect(() => {
    return () => {
      document.body.style.userSelect = '';
    };
  }, []);

  // Measure the slide's viewport rect and each block's current box (an
  // already-positioned block's own `--emiljs-pos-*` inline custom properties,
  // or its natural in-flow rect converted to canvas percent) once per slide,
  // plus whenever the slide's own layout changes -- never on every
  // pointermove.
  useLayoutEffect(() => {
    const sectionEl = findSlideEl(rootEl, activeSlide.id);
    if (!sectionEl) {
      slideRectRef.current = null;
      setBoxes({});
      return;
    }

    function measure(): void {
      const r = sectionEl!.getBoundingClientRect();
      slideRectRef.current = {
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
      };
      const next: Record<string, Box> = {};
      for (const block of activeSlide.blocks) {
        const el = sectionEl!.querySelector<HTMLElement>(
          `[data-emiljs-anchor="${block.anchor}"]`,
        );
        if (!el) continue;
        const authored = readPositionStyle(el);
        if (authored) {
          next[block.anchor] = authored;
          continue;
        }
        next[block.anchor] = rectToBox(
          slideRectRef.current!,
          el.getBoundingClientRect(),
        );
      }
      setBoxes(next);
      forceRerender();
    }

    measure();

    const listeners: Array<() => void> = [];
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(sectionEl);
      listeners.push(() => ro.disconnect());
    }
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    listeners.push(() => window.removeEventListener('resize', measure));
    listeners.push(() => window.removeEventListener('scroll', measure, true));
    return () => listeners.forEach((stop) => stop());
  }, [activeSlide, rootEl]);

  // Move/resize the real block in the live DOM on every pointermove, using
  // the exact same custom properties and attribute the committed render
  // would eventually produce (render.ts's `positionStyle`/A13), so the
  // handoff to the post-commit re-render at pointerup is pixel-identical --
  // no visible jump -- while still deferring the model update (and its
  // parse/serialize cost) until the gesture ends.
  function applyLiveStyle(el: HTMLElement, box: Box): void {
    el.style.setProperty('--emiljs-pos-x', `${box.x}%`);
    el.style.setProperty('--emiljs-pos-y', `${box.y}%`);
    el.style.setProperty('--emiljs-pos-w', `${box.w}%`);
    el.style.setProperty('--emiljs-pos-h', `${box.h}%`);
    el.setAttribute('data-emiljs-positioned', 'true');
  }

  function beginDrag(
    e: React.PointerEvent<HTMLDivElement>,
    anchor: string,
    mode: 'move' | 'resize',
    handle?: ResizeHandle,
  ): void {
    const sectionEl = findSlideEl(rootEl, activeSlide.id);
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
    const minSize =
      mode === 'resize' && blockEl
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
    dragRef.current = {
      anchor,
      mode,
      handle,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
      start,
      startClientX: e.clientX,
      startClientY: e.clientY,
      pointerId: e.pointerId,
      minSize,
    };
    dragElRef.current = blockEl;
    setLive({ anchor, box: start });
  }

  function currentBox(drag: DragState, clientX: number, clientY: number): Box {
    const dx = clientX - drag.startClientX;
    const dy = clientY - drag.startClientY;
    return drag.mode === 'move'
      ? dragBox(drag.rect, drag.start, dx, dy)
      : resizeBox(drag.rect, drag.start, drag.handle!, dx, dy, drag.minSize);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const box = currentBox(drag, e.clientX, e.clientY);
    setLive({ anchor: drag.anchor, box });
    if (dragElRef.current) applyLiveStyle(dragElRef.current, box);
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const box = currentBox(drag, e.clientX, e.clientY);
    if (dragElRef.current) applyLiveStyle(dragElRef.current, box);
    document.body.style.userSelect = '';
    dragRef.current = null;
    dragElRef.current = null;
    setLive(null);
    setBoxes((prev) => ({ ...prev, [drag.anchor]: box }));

    const block = activeSlide.blocks.find((b) => b.anchor === drag.anchor);
    if (!block) return;
    const text = blockText(activeSlide.source, block);
    const nextText = setPositionAttrs(text, box);
    if (nextText !== text) {
      editSlide(
        activeIndex,
        replaceBlockText(activeSlide.source, block, nextText),
      );
    }
  }

  const slideRect = slideRectRef.current;
  if (!slideRect) return null;

  return (
    <>
      {activeSlide.blocks.map((block) => {
        const box =
          live?.anchor === block.anchor ? live.box : boxes[block.anchor];
        if (!box) return null;
        const px = boxToRect(slideRect, box);
        const isSelected = !selectionControlled || selected === block.anchor;
        return (
          <div
            key={`${activeSlide.id}-${block.anchor}`}
            role="group"
            aria-label={`Position ${block.anchor}`}
            onPointerDown={(e) => {
              if (selectionControlled && !isSelected) {
                onSelect?.(block.anchor);
                return;
              }
              beginDrag(e, block.anchor, 'move');
            }}
            onDoubleClick={() => {
              if (isSelected) onEditRequest?.(block.anchor);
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
              outline: isSelected
                ? '1px dashed #3b82f6'
                : '1px dashed transparent',
              outlineOffset: '4px',
              cursor: isSelected ? 'move' : 'pointer',
              touchAction: 'none',
            }}
          >
            {isSelected &&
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
                    ...HANDLE_OFFSETS[handle],
                  }}
                />
              ))}
          </div>
        );
      })}
    </>
  );
}
