/**
 * The lines `DragResizeOverlay` draws while a drag or resize is snapped
 * (issues #147, #170, #137): a thin line per line the box sits on, and, for
 * smart guides, an indicator per equal gap between blocks. A block's line is
 * drawn only from that block to the moving one (its `span`); grid, guide and
 * slide lines run across the whole slide. Fixed-position and
 * `pointer-events: none` like the rest of the overlay's chrome, outside the
 * `.emiljs` container, so they never touch the slide's layout or the committed
 * Markdown.
 */
import type { Rect } from './geometry.js';
import type { CanvasUnits, SnapGap, SnapLine, SnapSource } from './snap.js';

const COLORS: Record<SnapSource, string> = {
  block: '#ec4899',
  slide: '#ec4899',
  guide: '#06b6d4',
  grid: '#14b8a6',
};

const GAP_COLOR = '#ec4899';
/** Length of the tick at each end of a gap indicator, in px. */
const TICK_PX = 7;

/** A gap's size in canvas units, or in slide percent when the canvas size is unknown. */
export function gapLabel(
  gap: SnapGap,
  canvas: CanvasUnits | undefined,
): string {
  const pct = Math.abs(gap.to - gap.from);
  if (!canvas) return `${Math.round(pct)}%`;
  return String(
    Math.round((pct / 100) * (gap.axis === 'x' ? canvas.w : canvas.h)),
  );
}

export function SnapGuides({
  hits,
  gaps = [],
  slideRect,
  canvas,
}: {
  hits: SnapLine[];
  gaps?: SnapGap[];
  slideRect: Rect;
  /** Labels the gaps in canvas units. */
  canvas?: CanvasUnits;
}): React.JSX.Element | null {
  if (hits.length === 0 && gaps.length === 0) return null;
  const px = (axis: 'x' | 'y', pct: number): number =>
    axis === 'x'
      ? slideRect.left + (pct / 100) * slideRect.width
      : slideRect.top + (pct / 100) * slideRect.height;
  return (
    <>
      {hits.map((line, i) => {
        // A vertical line (`x`) runs along y, so its span is a y range.
        const along = line.axis === 'x' ? 'y' : 'x';
        const start = line.span ? px(along, line.span.from) : undefined;
        const end = line.span ? px(along, line.span.to) : undefined;
        return (
          <div
            key={`${i}-${line.axis}-${line.source}-${line.at}`}
            aria-hidden="true"
            data-emiljs-snap-guide={line.axis}
            data-emiljs-snap-source={line.source}
            style={{
              position: 'fixed',
              pointerEvents: 'none',
              background: COLORS[line.source],
              ...(line.axis === 'x'
                ? {
                    left: px('x', line.at),
                    top: start ?? slideRect.top,
                    width: 1,
                    height:
                      start !== undefined && end !== undefined
                        ? end - start
                        : slideRect.height,
                  }
                : {
                    left: start ?? slideRect.left,
                    top: px('y', line.at),
                    width:
                      start !== undefined && end !== undefined
                        ? end - start
                        : slideRect.width,
                    height: 1,
                  }),
            }}
          />
        );
      })}
      {gaps.map((gap, i) => {
        const horizontal = gap.axis === 'x';
        const from = px(gap.axis, Math.min(gap.from, gap.to));
        const to = px(gap.axis, Math.max(gap.from, gap.to));
        const cross = px(horizontal ? 'y' : 'x', gap.at);
        const tick = {
          position: 'absolute' as const,
          background: GAP_COLOR,
        };
        return (
          <div
            key={`gap-${i}-${gap.axis}-${gap.from}-${gap.to}`}
            aria-hidden="true"
            data-emiljs-snap-gap={gap.axis}
            style={{
              position: 'fixed',
              pointerEvents: 'none',
              ...(horizontal
                ? {
                    left: from,
                    top: cross - TICK_PX / 2,
                    width: to - from,
                    height: TICK_PX,
                  }
                : {
                    left: cross - TICK_PX / 2,
                    top: from,
                    width: TICK_PX,
                    height: to - from,
                  }),
            }}
          >
            {/* The line itself, with a tick across each end. */}
            <div
              style={{
                ...tick,
                ...(horizontal
                  ? { left: 0, right: 0, top: TICK_PX / 2, height: 1 }
                  : { top: 0, bottom: 0, left: TICK_PX / 2, width: 1 }),
              }}
            />
            {[0, 1].map((end) => (
              <div
                key={end}
                style={{
                  ...tick,
                  ...(horizontal
                    ? {
                        top: 0,
                        bottom: 0,
                        width: 1,
                        [end ? 'right' : 'left']: 0,
                      }
                    : {
                        left: 0,
                        right: 0,
                        height: 1,
                        [end ? 'bottom' : 'top']: 0,
                      }),
                }}
              />
            ))}
            <span
              style={{
                position: 'absolute',
                left: horizontal ? '50%' : TICK_PX + 3,
                top: horizontal ? TICK_PX + 2 : '50%',
                transform: horizontal ? 'translateX(-50%)' : 'translateY(-50%)',
                padding: '1px 4px',
                borderRadius: 3,
                background: GAP_COLOR,
                color: '#fff',
                font: '10px/1.2 system-ui, sans-serif',
                whiteSpace: 'nowrap',
              }}
            >
              {gapLabel(gap, canvas)}
            </span>
          </div>
        );
      })}
    </>
  );
}
