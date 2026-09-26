/**
 * Placeholder for the contextual table toolbar (plan:
 * contextual-formatting-toolbar, phase 1 -- scaffolding only). Real controls
 * (row/column insert/delete, alignment) land in phase 2, gated on the
 * table's textarea editor already being open (`BlockTextEditor`'s
 * table-specific edit path).
 */
export function TableToolbar({
  anchor,
}: {
  anchor: string;
}): React.JSX.Element {
  return (
    <div role="toolbar" aria-label="Table formatting" data-anchor={anchor}>
      Table formatting (placeholder)
    </div>
  );
}
