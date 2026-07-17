/** DOM helpers over the contract shape (SPEC: `.emiljs` > `section.slide`). */

export function getSlides(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(':scope > section.slide'),
  );
}

export function getLiveRegion(root: HTMLElement): HTMLElement | null {
  return root.querySelector<HTMLElement>(':scope > .emiljs-live');
}

/** Whether the reduced-motion preference is set (guarded for non-browser envs). */
export function prefersReducedMotion(): boolean {
  return (
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
