/**
 * Placeholder for the contextual image toolbar (plan:
 * contextual-formatting-toolbar, phase 1 -- scaffolding only). Real controls
 * (replace image, alt text, alignment) land in phase 2.
 */
export function ImageToolbar({
  anchor,
}: {
  anchor: string;
}): React.JSX.Element {
  return (
    <div role="toolbar" aria-label="Image formatting" data-anchor={anchor}>
      Image formatting (placeholder)
    </div>
  );
}
