/**
 * Placeholder for the contextual text-formatting toolbar (plan:
 * contextual-formatting-toolbar, phase 1 -- scaffolding only). Real controls
 * (Bold/Italic/inline code/Link/Strikethrough/alignment/list indent) land in
 * phase 2, along with the `selectionchange` tracking and `execCommand`-based
 * apply logic they need.
 */
export function TextFormatToolbar({
  anchor,
}: {
  anchor: string;
}): React.JSX.Element {
  return (
    <div role="toolbar" aria-label="Text formatting" data-anchor={anchor}>
      Text formatting (placeholder)
    </div>
  );
}
