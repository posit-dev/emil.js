/**
 * The toolbar's "Grid & guides" dropdown (issues #147, #170, #137): the view
 * toggles for rulers, grid, snap to grid, guides and smart guides, the grid
 * step, and Clear guides. They live behind one summary rather than inline
 * because the bar is a non-wrapping flex row: six checkboxes plus the selected
 * block's own toolbar squeezed every label into a tall column.
 *
 * A native `<details>`, so it is keyboard and screen reader operable for free;
 * it closes on Escape or a press outside, so the panel never lingers over the
 * canvas.
 */
import { useEffect, useRef } from 'react';
import { GRID_STEPS } from './GridAndRulers.js';
import type { ViewSettings } from './storage/viewSettings.js';

const PANEL_STYLE: React.CSSProperties = {
  position: 'absolute',
  top: '100%',
  left: 0,
  zIndex: 30,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: '0.4rem',
  marginTop: 4,
  padding: '0.6rem 0.75rem',
  background: '#fff',
  border: '1px solid #ddd',
  borderRadius: 6,
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.12)',
  whiteSpace: 'nowrap',
};

export function CanvasViewMenu({
  view,
  onChange,
  guideCount,
  onClearGuides,
}: {
  view: ViewSettings;
  onChange: (patch: Partial<ViewSettings>) => void;
  guideCount: number;
  onClearGuides: () => void;
}): React.JSX.Element {
  const ref = useRef<HTMLDetailsElement | null>(null);

  useEffect(() => {
    const close = (): void => {
      if (ref.current) ref.current.open = false;
    };
    function onPointerDown(e: PointerEvent): void {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) close();
    }
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape' && ref.current?.open) close();
    }
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const toggle = (
    key: 'rulers' | 'grid' | 'snapToGrid' | 'guides' | 'smartGuides',
    label: string,
  ): React.JSX.Element => (
    <label>
      <input
        type="checkbox"
        checked={view[key]}
        onChange={(e) => onChange({ [key]: e.target.checked })}
      />
      {label}
    </label>
  );

  return (
    <details ref={ref} style={{ position: 'relative' }}>
      <summary style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
        Grid &amp; guides
      </summary>
      <div
        role="group"
        aria-label="Grid, rulers and guides"
        style={PANEL_STYLE}
      >
        {toggle('rulers', 'Rulers')}
        {toggle('grid', 'Grid')}
        {toggle('snapToGrid', 'Snap to grid')}
        {(view.grid || view.snapToGrid) && (
          <select
            aria-label="Grid step"
            value={view.gridStep}
            onChange={(e) => onChange({ gridStep: Number(e.target.value) })}
          >
            {GRID_STEPS.map((step) => (
              <option key={step} value={step}>
                {step} units
              </option>
            ))}
          </select>
        )}
        {toggle('guides', 'Guides')}
        <button
          type="button"
          onClick={onClearGuides}
          disabled={guideCount === 0}
        >
          Clear guides
        </button>
        {toggle('smartGuides', 'Smart guides')}
      </div>
    </details>
  );
}
