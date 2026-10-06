/**
 * Shared state/helpers for `BlockTextEditor`'s table-editing grid (issue
 * #259) and `@emiljs/editor-app`'s `TableToolbar` (issues #150/#194): the
 * toolbar's row/column/alignment commands need to reach into whichever
 * table grid is currently being edited without either side importing the
 * other's internals, so this is the one shared seam between them --
 * mirroring how the toolbar used to sniff `document.activeElement instanceof
 * HTMLTextAreaElement` when table editing was a raw-text overlay, but as a
 * typed handle instead of a DOM-shape guess.
 *
 * Only one table grid is ever being edited at a time (`BlockTextEditor`'s
 * anchor mode is a single-block editor), so this is a single module-level
 * slot, not a registry.
 */

export type TableAlign = 'left' | 'center' | 'right';

/** Structural/alignment operations `TableToolbar` can run against the active table grid. */
export interface TableGridHandle {
  /** Inserts a blank row above/below the focused cell's row (default below; above the header means below it). */
  addRow(where?: 'above' | 'below'): void;
  /** Deletes the focused cell's row; the header row is never deleted. */
  deleteRow(): void;
  /** Inserts a blank column left/right of the focused cell's column (default right). */
  addColumn(where?: 'left' | 'right'): void;
  /** Deletes the focused cell's column; the last remaining column is never deleted. */
  deleteColumn(): void;
  setAllColumnsAlign(align: TableAlign): void;
}

let active: { overlay: HTMLElement; handle: TableGridHandle } | null = null;

/** Called once by `BlockTextEditor` when a table grid overlay mounts. */
export function registerActiveTableGrid(
  overlay: HTMLElement,
  handle: TableGridHandle,
): void {
  active = { overlay, handle };
}

/** Called by `BlockTextEditor` on the grid overlay's cleanup; a no-op if a newer grid already replaced it. */
export function unregisterActiveTableGrid(overlay: HTMLElement): void {
  if (active?.overlay === overlay) active = null;
}

/**
 * The currently-being-edited table grid's handle, but only while focus is
 * actually inside it -- the toolbar's buttons stay disabled once a table is
 * merely selected, not yet being edited, same gating the old textarea-based
 * check provided.
 */
export function getActiveTableGrid(): TableGridHandle | null {
  if (!active) return null;
  if (
    !document.activeElement ||
    !active.overlay.contains(document.activeElement)
  ) {
    return null;
  }
  return active.handle;
}

/** Reads a cell's alignment back off its own `style.textAlign` (contract SPEC A15), defaulting to left. */
export function cellAlignFromStyle(textAlign: string): TableAlign {
  return textAlign === 'center'
    ? 'center'
    : textAlign === 'right'
      ? 'right'
      : 'left';
}

function alignMarker(align: TableAlign): string {
  switch (align) {
    case 'center':
      return ':---:';
    case 'right':
      return '---:';
    default:
      return ':---';
  }
}

/** Escapes literal `|`s and collapses internal newlines (mirrors `richText.ts`'s `cellMarkdown`). */
function cellMarkdownValue(text: string): string {
  return text
    .replace(/\|/g, '\\|')
    .replace(/\s*\n+\s*/g, ' ')
    .trim();
}

function rowMarkdown(cells: string[]): string {
  return `| ${cells.map(cellMarkdownValue).join(' | ')} |`;
}

/** Builds a GFM pipe table's full Markdown from a header+body cell-value matrix and its per-column alignment. */
export function tableMarkdown(
  values: string[][],
  aligns: TableAlign[],
): string {
  const [header, ...body] = values;
  const alignmentRow = `| ${aligns.map(alignMarker).join(' | ')} |`;
  return [
    rowMarkdown(header ?? []),
    alignmentRow,
    ...body.map(rowMarkdown),
  ].join('\n');
}
