/**
 * A `BlockAnchor` carries only a source line range (SPEC A12), no tag/type,
 * so "what kind of block is this" has to be read off the block's live
 * rendered DOM node instead. Before this module, `ElementList.tsx` and
 * `BlockTextEditor.tsx` each did their own ad hoc `tagName` sniffing for
 * this; this is the one shared place for it, so a table (never made
 * `contentEditable`, see `BlockTextEditor`) and an image (a `<p>` wrapping
 * only an `<img>`) are recognized consistently everywhere a caller needs to
 * branch on element kind -- e.g. the contextual formatting toolbar deciding
 * which set of controls to show for the current selection.
 */

export type ElementKind = 'text' | 'table' | 'image' | 'unknown';

const TEXT_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'P',
  'UL',
  'OL',
  'DL',
  'BLOCKQUOTE',
  'PRE',
  'DIV',
]);

/** A `<p>` whose only child is an `<img>` -- rendered as an image block, not a paragraph. */
export function isImageElement(el: Element): boolean {
  return (
    el.tagName === 'P' &&
    el.children.length === 1 &&
    el.children[0]!.tagName === 'IMG'
  );
}

export function getElementKind(el: Element | null): ElementKind {
  if (!el) return 'unknown';
  if (el.tagName === 'TABLE') return 'table';
  if (isImageElement(el)) return 'image';
  if (TEXT_TAGS.has(el.tagName)) return 'text';
  return 'unknown';
}
