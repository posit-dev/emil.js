/**
 * Inline text styling for the contextual text toolbar (underline, color,
 * highlight; issue #214): a `<span style="...">` around a range of the
 * editable block. `richText.ts`'s `styledSpan` rule writes it back out as the
 * bracketed span `[text]{style="..."}` on commit (SPEC A43).
 *
 * These work on a `Range`, not on `window.getSelection()`, so the color boxes
 * can apply to the range they saved before taking focus (a native `<input>`
 * moves the document selection out of the block while it is used).
 */

/** The nearest `<span style>` around `node`, stopping at (and excluding) `root`. */
function styledSpanAt(
  root: HTMLElement,
  node: Node | null,
): HTMLElement | null {
  let el = node instanceof Element ? node : (node?.parentElement ?? null);
  for (; el && el !== root; el = el.parentElement) {
    if (el.tagName === 'SPAN' && el.hasAttribute('style')) {
      return el as HTMLElement;
    }
  }
  return null;
}

/** Whether `range` covers all of `el`'s contents (or is a caret inside it). */
function coversContents(range: Range, el: Element): boolean {
  if (range.collapsed) return true;
  const all = document.createRange();
  all.selectNodeContents(el);
  return (
    range.compareBoundaryPoints(Range.START_TO_START, all) <= 0 &&
    range.compareBoundaryPoints(Range.END_TO_END, all) >= 0
  );
}

/** The value of inline style `property` on the span around `node`, or `''`. */
export function inlineStyleAt(
  root: HTMLElement,
  node: Node | null,
  property: string,
): string {
  for (
    let span = styledSpanAt(root, node);
    span;
    span = styledSpanAt(root, span.parentElement)
  ) {
    const value = span.style.getPropertyValue(property);
    if (value) return value;
  }
  return '';
}

/**
 * Set inline style `property` to `value` on `range` (or remove it with
 * `null`). A range that is a caret inside a styled span, or that covers one
 * span's whole contents, changes that span in place, so repeated picks from a
 * color box don't pile up spans; anything else is wrapped in a new span (a
 * caret outside a span has nothing to style). A span left with no style, class
 * or id is unwrapped. Returns the range to select afterwards, or `null` when
 * nothing changed.
 */
export function applyInlineStyle(
  root: HTMLElement,
  range: Range,
  property: string,
  value: string | null,
): Range | null {
  if (!root.contains(range.commonAncestorContainer)) return null;

  const existing = styledSpanAt(root, range.commonAncestorContainer);
  if (existing && coversContents(range, existing)) {
    if (value === null) existing.style.removeProperty(property);
    else existing.style.setProperty(property, value);
    if (
      !existing.getAttribute('style')?.trim() &&
      !existing.hasAttribute('class') &&
      !existing.hasAttribute('id')
    ) {
      const parent = existing.parentNode!;
      const next = document.createRange();
      const first = existing.firstChild;
      const last = existing.lastChild;
      while (existing.firstChild) {
        parent.insertBefore(existing.firstChild, existing);
      }
      parent.removeChild(existing);
      if (!first || !last) return null;
      next.setStartBefore(first);
      next.setEndAfter(last);
      return next;
    }
    if (range.collapsed) return range;
    const next = document.createRange();
    next.selectNodeContents(existing);
    return next;
  }

  if (value === null || range.collapsed) return null;
  const span = document.createElement('span');
  span.style.setProperty(property, value);
  span.appendChild(range.extractContents());
  range.insertNode(span);
  const next = document.createRange();
  next.selectNodeContents(span);
  return next;
}
