/**
 * The contextual table toolbar (plan: contextual-formatting-toolbar, phase
 * 2). A table is never made `contentEditable` (`BlockTextEditor` overlays a
 * grid of plain `<input>`s on it instead -- issue #259, see that module's
 * doc comment for why), so these controls run structural/alignment commands
 * against whichever table grid is currently being edited, via
 * `@emiljs/editor`'s `getActiveTableGrid()` (the typed successor to sniffing
 * `document.activeElement instanceof HTMLTextAreaElement` from when table
 * editing was a raw-text overlay).
 *
 * Renders (per `ContextualToolbar`) as soon as a table is merely *selected*,
 * not just while its grid editor is open -- but row/column edits only make
 * sense once that grid exists (focus is actually inside one of its cells),
 * so the buttons stay disabled (with an explanatory hint) until the table is
 * actually being edited.
 *
 * Insert-above/below and -left/right plus delete are driven off the
 * focused cell (issue #194); row/column
 * commands act relative to whichever cell has focus (the grid tracks it),
 * while alignment still applies to every column at once.
 */
import { getActiveTableGrid, type TableAlign } from '@emiljs/editor';
import { useEffect, useReducer } from 'react';
import { BAR_ROWS, OverflowBar } from './overflow/bar.js';
import { activateOn } from './toolbarActivation.js';

export function TableToolbar({
  anchor,
}: {
  anchor: string;
}): React.JSX.Element {
  const [, forceUpdate] = useReducer((n: number) => n + 1, 0);

  // `BlockTextEditor` focuses the table grid's first cell from its own
  // layout effect, which runs *after* this component's own initial render in
  // the same commit -- nothing else would tell this component to re-render
  // once that focus happens, leaving `active` (and every button) stuck at
  // whatever it read on mount.
  useEffect(() => {
    function onFocusIn(): void {
      forceUpdate();
    }
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  function run(
    fn: (grid: NonNullable<ReturnType<typeof getActiveTableGrid>>) => void,
  ): ReturnType<typeof activateOn> {
    return activateOn(() => {
      const grid = getActiveTableGrid();
      if (!grid) return;
      fn(grid);
      forceUpdate();
    });
  }

  const active = getActiveTableGrid() != null;

  const alignButton = (align: TableAlign, label: string, glyph: string) => (
    <button
      type="button"
      aria-label={label}
      disabled={!active}
      {...run((grid) => grid.setAllColumnsAlign(align))}
    >
      {glyph}
    </button>
  );

  const structButton = (
    label: string,
    glyph: string,
    fn: (grid: NonNullable<ReturnType<typeof getActiveTableGrid>>) => void,
  ) => (
    <button type="button" aria-label={label} disabled={!active} {...run(fn)}>
      {glyph}
    </button>
  );

  return (
    <OverflowBar
      role="toolbar"
      aria-label="Table formatting"
      data-anchor={anchor}
      moreLabel="More table formatting"
      rows={BAR_ROWS}
    >
      {structButton('Insert row above', '↑Row', (g) => g.addRow('above'))}
      {structButton('Insert row below', '↓Row', (g) => g.addRow('below'))}
      {structButton('Delete row', '-Row', (g) => g.deleteRow())}
      {structButton('Insert column left', '←Col', (g) => g.addColumn('left'))}
      {structButton('Insert column right', '→Col', (g) => g.addColumn('right'))}
      {structButton('Delete column', '-Col', (g) => g.deleteColumn())}
      {alignButton('left', 'Align all columns left', '⇤')}
      {alignButton('center', 'Align all columns center', '⇔')}
      {alignButton('right', 'Align all columns right', '⇥')}
      {!active && <span>Double-click the table to edit rows/columns.</span>}
    </OverflowBar>
  );
}
