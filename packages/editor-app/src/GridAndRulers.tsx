/**
 * Rulers and the grid overlay (issue #147): editor chrome drawn over the
 * canvas, never part of the slide. Both are `position: fixed` from the slide's
 * measured viewport rect (`useSlideRect`), `pointer-events: none` and
 * `aria-hidden`, like `DragResizeOverlay`'s own handles, so they affect
 * neither layout nor the Markdown. Rulers label canvas units (the slide's
 * `--emiljs-basis` wide, not percent or screen px); the grid has the same
 * step in canvas units on both axes, so a cell is square on the slide.
 *
 * Given a `guideDrag` controller (issue #170), the rulers stop being inert:
 * pressing one starts dragging out a custom guide (`CanvasGuides.tsx`), a
 * horizontal one from the top ruler and a vertical one from the left.
 */
import type { CanvasUnits, Rect } from '@emiljs/editor';
import type { GuideDragController } from './CanvasGuides.js';

/** Ruler thickness in screen px. */
export const RULER_SIZE_PX = 16;

/** Spacings a ruler (and the grid presets) may use, in canvas units. */
const TICK_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000];

/** Grid step presets offered in the view controls, in canvas units. */
export const GRID_STEPS = [20, 40, 80, 160];

/**
 * The smallest "nice" tick spacing, in canvas units, that is at least `minPx`
 * apart on screen: a ruler shows fewer, more widely spaced labels as the
 * slide shrinks (zoom) instead of a smear of overlapping numbers.
 */
export function rulerTickStep(
  canvasLength: number,
  screenLength: number,
  minPx = 56,
): number {
  if (!(canvasLength > 0) || !(screenLength > 0)) return TICK_STEPS[0]!;
  for (const step of TICK_STEPS) {
    if ((step / canvasLength) * screenLength >= minPx) return step;
  }
  return TICK_STEPS[TICK_STEPS.length - 1]!;
}

const RULER_STYLE: React.CSSProperties = {
  position: 'fixed',
  boxSizing: 'border-box',
  background: 'rgba(31, 41, 55, 0.92)',
  color: '#d1d5db',
  font: '9px/1 system-ui, sans-serif',
  pointerEvents: 'none',
  overflow: 'hidden',
};

const INTERACTIVE_RULER_STYLE: React.CSSProperties = {
  pointerEvents: 'auto',
  touchAction: 'none',
};

function ticks(canvasLength: number, step: number): number[] {
  const out: number[] = [];
  for (let u = 0; u <= canvasLength; u += step) out.push(u);
  return out;
}

export function Rulers({
  rect,
  canvas,
  guideDrag,
}: {
  rect: Rect;
  canvas: CanvasUnits;
  guideDrag?: GuideDragController;
}): React.JSX.Element {
  const xStep = rulerTickStep(canvas.w, rect.width);
  const yStep = rulerTickStep(canvas.h, rect.height);
  /** Pointer wiring for a ruler that drags out a guide on `axis`, or nothing without a controller. */
  const guideProps = (
    axis: 'x' | 'y',
  ): React.HTMLAttributes<HTMLDivElement> & Record<string, unknown> =>
    guideDrag
      ? {
          'data-emiljs-guide-handle': '',
          title: 'Drag onto the slide to add a guide',
          onPointerDown: (e: React.PointerEvent<HTMLDivElement>) =>
            guideDrag.begin(e, axis, null),
          onPointerMove: guideDrag.move,
          onPointerUp: guideDrag.end,
          onPointerCancel: guideDrag.cancel,
        }
      : {};
  return (
    <>
      <div
        aria-hidden="true"
        data-emiljs-ruler="x"
        {...guideProps('y')}
        style={{
          ...RULER_STYLE,
          ...(guideDrag ? INTERACTIVE_RULER_STYLE : null),
          cursor: guideDrag ? 'row-resize' : undefined,
          left: rect.left,
          top: rect.top - RULER_SIZE_PX,
          width: rect.width,
          height: RULER_SIZE_PX,
        }}
      >
        {ticks(canvas.w, xStep).map((u) => (
          <span
            key={u}
            style={{
              position: 'absolute',
              left: (u / canvas.w) * rect.width,
              top: 0,
              bottom: 0,
              paddingLeft: 3,
              borderLeft: '1px solid #9ca3af',
              whiteSpace: 'nowrap',
            }}
          >
            {u}
          </span>
        ))}
      </div>
      <div
        aria-hidden="true"
        data-emiljs-ruler="y"
        {...guideProps('x')}
        style={{
          ...RULER_STYLE,
          ...(guideDrag ? INTERACTIVE_RULER_STYLE : null),
          cursor: guideDrag ? 'col-resize' : undefined,
          left: rect.left - RULER_SIZE_PX,
          top: rect.top,
          width: RULER_SIZE_PX,
          height: rect.height,
        }}
      >
        {ticks(canvas.h, yStep).map((u) => (
          <span
            key={u}
            style={{
              position: 'absolute',
              top: (u / canvas.h) * rect.height,
              left: 0,
              right: 0,
              paddingTop: 2,
              borderTop: '1px solid #9ca3af',
              // Vertical text keeps a three-digit label inside the thin strip.
              writingMode: 'vertical-rl',
              transform: 'rotate(180deg)',
              transformOrigin: 'center top',
              whiteSpace: 'nowrap',
            }}
          >
            {u}
          </span>
        ))}
      </div>
    </>
  );
}

/** Below this many screen px between lines the grid is a haze, so it is not drawn. */
const MIN_GRID_PX = 10;

export function GridOverlay({
  rect,
  canvas,
  step,
}: {
  rect: Rect;
  canvas: CanvasUnits;
  step: number;
}): React.JSX.Element | null {
  const cellW = (step / canvas.w) * rect.width;
  const cellH = (step / canvas.h) * rect.height;
  if (!(cellW >= MIN_GRID_PX) || !(cellH >= MIN_GRID_PX)) return null;
  const line = 'rgba(59, 130, 246, 0.28)';
  return (
    <div
      aria-hidden="true"
      data-emiljs-grid=""
      style={{
        position: 'fixed',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        pointerEvents: 'none',
        backgroundImage: `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
        backgroundSize: `${cellW}px ${cellH}px`,
      }}
    />
  );
}
