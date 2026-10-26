/**
 * The left sidebar's container (issue #127): a drag handle on its right edge
 * resizes it, and the width is remembered across launches (the same way
 * `SourceDock` remembers the source pane's). Collapsing is the caller's choice:
 * it simply does not render the dock.
 */
import { useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { usePref } from './appPrefs.js';

export const SIDEBAR_MIN_WIDTH = 120;
export const SIDEBAR_DEFAULT_WIDTH = 160;

export function SidebarDock({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const [stored, setStored] = usePref<number>(
    'sidebar-width',
    SIDEBAR_DEFAULT_WIDTH,
  );
  const [drag, setDrag] = useState<number | null>(null);
  const width = drag ?? stored;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    let latest = startWidth;
    const clamp = (value: number): number =>
      Math.max(SIDEBAR_MIN_WIDTH, Math.min(value, window.innerWidth * 0.5));
    const onMove = (ev: PointerEvent): void => {
      latest = clamp(startWidth + (ev.clientX - startX));
      setDrag(latest);
    };
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setStored(latest);
      setDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      data-sidebar-dock=""
      style={{
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        width,
        borderRight: '1px solid #ddd',
        position: 'relative',
      }}
    >
      {children}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        onPointerDown={onPointerDown}
        style={{
          position: 'absolute',
          right: -3,
          top: 0,
          bottom: 0,
          width: 6,
          cursor: 'col-resize',
          zIndex: 1,
        }}
      />
    </div>
  );
}
