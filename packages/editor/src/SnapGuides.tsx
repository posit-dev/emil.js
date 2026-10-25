/**
 * The lines `DragResizeOverlay` draws while a drag or resize is snapped
 * (issues #147, #170, #137): one thin line across the slide per line the box
 * sits on. Fixed-position and `pointer-events: none` like the rest of the
 * overlay's chrome, outside the `.emiljs` container, so they never touch the
 * slide's layout or the committed Markdown.
 */
import type { Rect } from './geometry.js';
import type { SnapLine, SnapSource } from './snap.js';

const COLORS: Record<SnapSource, string> = {
  block: '#ec4899',
  slide: '#ec4899',
  guide: '#06b6d4',
  grid: '#14b8a6',
};

export function SnapGuides({
  hits,
  slideRect,
}: {
  hits: SnapLine[];
  slideRect: Rect;
}): React.JSX.Element | null {
  if (hits.length === 0) return null;
  return (
    <>
      {hits.map((line) => (
        <div
          key={`${line.axis}-${line.source}-${line.at}`}
          aria-hidden="true"
          data-emiljs-snap-guide={line.axis}
          style={{
            position: 'fixed',
            pointerEvents: 'none',
            background: COLORS[line.source],
            ...(line.axis === 'x'
              ? {
                  left: slideRect.left + (line.at / 100) * slideRect.width,
                  top: slideRect.top,
                  width: 1,
                  height: slideRect.height,
                }
              : {
                  left: slideRect.left,
                  top: slideRect.top + (line.at / 100) * slideRect.height,
                  width: slideRect.width,
                  height: 1,
                }),
          }}
        />
      ))}
    </>
  );
}
