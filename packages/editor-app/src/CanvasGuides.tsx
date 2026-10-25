/**
 * Draggable custom guide lines (issue #170): drag from a ruler onto the slide to
 * add a guide, drag a guide to move it, and drop it outside the slide (back on
 * the ruler) or press Delete on it to remove it. Blocks snap to guides through
 * `DragResizeOverlay`'s `snap` option. Like the rulers and grid these are
 * `position: fixed` editor chrome measured from the slide rect, never part of
 * the slide or its Markdown; where they are saved is `storage/guides.ts`.
 *
 * A guide is stored in canvas units, so the pointer is converted with the
 * slide's measured rect and rounded to a whole unit.
 */
import { useRef, useState } from 'react';
import type { CanvasUnits, Guide, Rect } from '@emiljs/editor';

/** The guide currently being dragged: a new one (`index` null) or an existing one. */
export interface GuideDrag {
  axis: Guide['axis'];
  index: number | null;
  /** Canvas units. */
  at: number;
  pointerId: number;
}

export interface GuideDragController {
  drag: GuideDrag | null;
  begin: (
    e: React.PointerEvent<HTMLElement>,
    axis: Guide['axis'],
    index: number | null,
  ) => void;
  move: (e: React.PointerEvent<HTMLElement>) => void;
  end: (e: React.PointerEvent<HTMLElement>) => void;
  cancel: (e: React.PointerEvent<HTMLElement>) => void;
}

/** A whole canvas unit along `axis` for a viewport coordinate. */
export function guideAt(
  rect: Rect,
  canvas: CanvasUnits,
  axis: Guide['axis'],
  clientX: number,
  clientY: number,
): number {
  return Math.round(
    axis === 'x'
      ? ((clientX - rect.left) / rect.width) * canvas.w
      : ((clientY - rect.top) / rect.height) * canvas.h,
  );
}

/** Whether a viewport point is over the slide along `axis` (the only place a guide may be dropped). */
function overSlide(
  rect: Rect,
  axis: Guide['axis'],
  clientX: number,
  clientY: number,
): boolean {
  return axis === 'x'
    ? clientX >= rect.left && clientX <= rect.left + rect.width
    : clientY >= rect.top && clientY <= rect.top + rect.height;
}

/**
 * The guides after a drag ends. Dropping over the slide places the guide
 * (replacing the one it moved, and never doubling up an identical one);
 * dropping off it removes the guide.
 */
export function applyGuideDrag(
  guides: Guide[],
  drag: Pick<GuideDrag, 'axis' | 'index' | 'at'>,
  dropped: boolean,
): Guide[] {
  const rest = guides.filter((_, i) => i !== drag.index);
  if (!dropped) return rest;
  if (rest.some((g) => g.axis === drag.axis && g.at === drag.at)) return rest;
  const placed: Guide = { axis: drag.axis, at: drag.at };
  if (drag.index === null) return [...rest, placed];
  const next = [...rest];
  next.splice(drag.index, 0, placed);
  return next;
}

export function useGuideDrag({
  rect,
  canvas,
  guides,
  onChange,
}: {
  rect: Rect;
  canvas: CanvasUnits;
  guides: Guide[];
  onChange: (next: Guide[]) => void;
}): GuideDragController {
  const [drag, setDrag] = useState<GuideDrag | null>(null);
  // Handlers read the live drag from a ref so a fast move/up pair never sees stale state.
  const dragRef = useRef<GuideDrag | null>(null);

  function set(next: GuideDrag | null): void {
    dragRef.current = next;
    setDrag(next);
  }

  function begin(
    e: React.PointerEvent<HTMLElement>,
    axis: Guide['axis'],
    index: number | null,
  ): void {
    // Same guard as the block drag: a right- or ctrl-click is the context menu's.
    if (e.button !== 0 || e.ctrlKey) return;
    // Keep the editor's "click outside deselects" listener from clearing the selection.
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    set({
      axis,
      index,
      at:
        index !== null
          ? guides[index]!.at
          : guideAt(rect, canvas, axis, e.clientX, e.clientY),
      pointerId: e.pointerId,
    });
  }

  function move(e: React.PointerEvent<HTMLElement>): void {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    set({ ...d, at: guideAt(rect, canvas, d.axis, e.clientX, e.clientY) });
  }

  function finish(e: React.PointerEvent<HTMLElement>, commit: boolean): void {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    set(null);
    if (!commit) return;
    const at = guideAt(rect, canvas, d.axis, e.clientX, e.clientY);
    const next = applyGuideDrag(
      guides,
      { ...d, at },
      overSlide(rect, d.axis, e.clientX, e.clientY),
    );
    const unchanged =
      next.length === guides.length &&
      next.every(
        (g, i) => g.axis === guides[i]!.axis && g.at === guides[i]!.at,
      );
    if (!unchanged) onChange(next);
  }

  return {
    drag,
    begin,
    move,
    end: (e) => finish(e, true),
    cancel: (e) => finish(e, false),
  };
}

const GUIDE_COLOR = '#06b6d4';
/** Width of a guide's grab area, in screen px (its line is 1px in the middle). */
const GRAB_PX = 9;
const NUDGE_UNITS = 1;
const NUDGE_UNITS_LARGE = 10;

export function CanvasGuides({
  rect,
  canvas,
  guides,
  controller,
  onChange,
}: {
  rect: Rect;
  canvas: CanvasUnits;
  guides: Guide[];
  controller: GuideDragController;
  onChange: (next: Guide[]) => void;
}): React.JSX.Element {
  const { drag } = controller;
  const px = (axis: Guide['axis'], at: number): number =>
    axis === 'x'
      ? rect.left + (at / canvas.w) * rect.width
      : rect.top + (at / canvas.h) * rect.height;

  function onKeyDown(e: React.KeyboardEvent<HTMLElement>, index: number): void {
    const g = guides[index]!;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      onChange(guides.filter((_, i) => i !== index));
      return;
    }
    const dir =
      g.axis === 'x'
        ? e.key === 'ArrowLeft'
          ? -1
          : e.key === 'ArrowRight'
            ? 1
            : 0
        : e.key === 'ArrowUp'
          ? -1
          : e.key === 'ArrowDown'
            ? 1
            : 0;
    if (dir === 0) return;
    e.preventDefault();
    const at = g.at + dir * (e.shiftKey ? NUDGE_UNITS_LARGE : NUDGE_UNITS);
    if (
      guides.some((o, i) => i !== index && o.axis === g.axis && o.at === at)
    ) {
      return;
    }
    onChange(guides.map((o, i) => (i === index ? { ...o, at } : o)));
  }

  // The guide being dragged is drawn where the pointer is instead of its
  // stored position, in the same list slot: moving its element in the DOM
  // would release the pointer capture it holds. A new guide has no stored
  // position yet, so it is appended.
  const shown: Array<{ guide: Guide; index: number | null }> = guides.map(
    (guide, index) => ({
      guide: drag?.index === index ? { axis: drag.axis, at: drag.at } : guide,
      index,
    }),
  );
  if (drag && drag.index === null) {
    shown.push({ guide: { axis: drag.axis, at: drag.at }, index: null });
  }

  return (
    <>
      {shown.map(({ guide, index }) => {
        const vertical = guide.axis === 'x';
        const at = px(guide.axis, guide.at);
        const dragging = drag !== null && drag.index === index;
        return (
          <div
            key={`${guide.axis}-${index ?? 'new'}`}
            role="separator"
            tabIndex={index === null ? -1 : 0}
            data-emiljs-guide-handle=""
            data-emiljs-guide={guide.axis}
            aria-orientation={vertical ? 'vertical' : 'horizontal'}
            aria-valuenow={guide.at}
            aria-label={`${vertical ? 'Vertical' : 'Horizontal'} guide at ${guide.at}`}
            onPointerDown={(e) => {
              if (index !== null) controller.begin(e, guide.axis, index);
            }}
            onPointerMove={controller.move}
            onPointerUp={controller.end}
            onPointerCancel={controller.cancel}
            onKeyDown={(e) => {
              if (index !== null) onKeyDown(e, index);
            }}
            style={{
              position: 'fixed',
              boxSizing: 'border-box',
              left: vertical ? at - (GRAB_PX - 1) / 2 : rect.left,
              top: vertical ? rect.top : at - (GRAB_PX - 1) / 2,
              width: vertical ? GRAB_PX : rect.width,
              height: vertical ? rect.height : GRAB_PX,
              cursor: vertical ? 'col-resize' : 'row-resize',
              touchAction: 'none',
              // A new guide is being dragged by its ruler, which holds the
              // pointer capture, so its own hit area must not intercept.
              pointerEvents: index === null ? 'none' : undefined,
              outlineOffset: -2,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                background: GUIDE_COLOR,
                pointerEvents: 'none',
                ...(vertical
                  ? { left: (GRAB_PX - 1) / 2, top: 0, width: 1, bottom: 0 }
                  : { top: (GRAB_PX - 1) / 2, left: 0, height: 1, right: 0 }),
              }}
            />
            {dragging && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: vertical ? GRAB_PX + 2 : 4,
                  top: vertical ? 4 : GRAB_PX + 2,
                  padding: '1px 4px',
                  borderRadius: 3,
                  background: GUIDE_COLOR,
                  color: '#fff',
                  font: '10px/1.2 system-ui, sans-serif',
                  pointerEvents: 'none',
                }}
              >
                {guide.at}
              </span>
            )}
          </div>
        );
      })}
    </>
  );
}
