/**
 * Tab/Shift+Tab (and Enter-to-advance) placeholder navigation (issue #275),
 * built on top of #274's `data-emiljs-placeholder` marker and #302's
 * caret-point hit-test (`BlockTextEditor`'s `resolveEditTarget`).
 *
 * A placeholder nested inside a multi-child fenced-div wrapper (e.g. a
 * `.column` in a `.columns` layout skeleton, SPEC A14) carries
 * `data-emiljs-placeholder` but no `data-emiljs-anchor` of its own -- only
 * the top-level wrapper does -- so `Slide.blocks` (top-level anchors only)
 * can't enumerate "a slide's placeholders in order" by itself. Walking the
 * live DOM for `[data-emiljs-placeholder]` elements finds every placeholder,
 * nested or not, in visual/source order for free.
 */

/** A slide's placeholder blocks (SPEC A25/A26), in document order. */
export function placeholdersInSlide(sectionEl: HTMLElement): HTMLElement[] {
  return Array.from(
    sectionEl.querySelectorAll<HTMLElement>('[data-emiljs-placeholder]'),
  );
}

/**
 * The next (`direction: 1`) or previous (`direction: -1`) placeholder after
 * `currentEl` in `placeholders`, wrapping around at either end. `currentEl`
 * not found in the list (nothing is currently being edited, or the
 * currently-edited element already lost its placeholder status on the first
 * keystroke) starts from the beginning for `1` or the end for `-1`.
 */
export function nextPlaceholder(
  placeholders: HTMLElement[],
  currentEl: Element | null,
  direction: 1 | -1,
): HTMLElement | null {
  if (placeholders.length === 0) return null;
  const currentIndex = currentEl
    ? placeholders.indexOf(currentEl as HTMLElement)
    : -1;
  // Nothing current: start from the beginning (Tab) or the end (Shift+Tab)
  // rather than feeding -1 through the wraparound math below, which would
  // otherwise land one short of the end for direction -1.
  const nextIndex =
    currentIndex === -1
      ? direction === 1
        ? 0
        : placeholders.length - 1
      : (currentIndex + direction + placeholders.length) % placeholders.length;
  return placeholders[nextIndex]!;
}

/**
 * Resolves `el` (a placeholder element, possibly nested inside a fenced-div
 * wrapper with no `data-emiljs-anchor` of its own) to its enclosing
 * top-level block's anchor plus a viewport point centered on `el` itself --
 * exactly the `anchor`/`caretPoint` pair `BlockTextEditor` needs to resolve
 * editing down to this specific element via its existing caret-point
 * hit-test (issue #302), without `BlockTextEditor` needing a separate,
 * click-free resolution path.
 */
export function placeholderEditTarget(
  el: HTMLElement,
): { anchor: string; point: { x: number; y: number } } | null {
  const anchorEl = el.closest<HTMLElement>('[data-emiljs-anchor]');
  const anchor = anchorEl?.getAttribute('data-emiljs-anchor');
  if (!anchor) return null;
  const rect = el.getBoundingClientRect();
  return {
    anchor,
    point: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
  };
}
