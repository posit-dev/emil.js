/**
 * Fragment stepping (SPEC A8). Fragments carry `data-fragment` and optionally
 * `data-fragment-index`; they are visible by default in the static output and
 * only stepped in deck mode. Ordering is by explicit index, then document order.
 */
const HIDDEN_ATTR = 'data-emiljs-fragment-hidden';

export function getFragments(slide: HTMLElement): HTMLElement[] {
  const frags = Array.from(
    slide.querySelectorAll<HTMLElement>('[data-fragment]'),
  );
  return frags
    .map((el, i) => ({
      el,
      order: Number(el.getAttribute('data-fragment-index') ?? Number.NaN),
      doc: i,
    }))
    .sort((a, b) => {
      const ao = Number.isNaN(a.order) ? Infinity : a.order;
      const bo = Number.isNaN(b.order) ? Infinity : b.order;
      return ao === bo ? a.doc - b.doc : ao - bo;
    })
    .map((x) => x.el);
}

/** Apply a step level to a slide's fragments: hide those at or beyond `step`. */
export function applyFragmentStep(slide: HTMLElement, step: number): void {
  const frags = getFragments(slide);
  frags.forEach((el, i) => {
    if (i < step) el.removeAttribute(HIDDEN_ATTR);
    else el.setAttribute(HIDDEN_ATTR, '');
  });
}

/** Reveal every fragment (used when leaving a slide backwards, or on destroy). */
export function revealAllFragments(slide: HTMLElement): void {
  for (const el of getFragments(slide)) el.removeAttribute(HIDDEN_ATTR);
}

export function fragmentCount(slide: HTMLElement): number {
  return getFragments(slide).length;
}
