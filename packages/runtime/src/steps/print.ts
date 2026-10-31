/**
 * One printed page per step. A slide with S steps becomes S + 1 pages: the base
 * state (nothing revealed), then each step. Each page is an inert copy of the
 * slide stamped for one step (`snapshotSlide`), so the page's own print CSS
 * still gives every `.slide` a page of its own, and CSS that keys off step
 * state (the hide rule, a fade, a highlight) prints as it looks on screen.
 * Behaviors do not run on a copy, so a script-driven effect prints in its base
 * look.
 *
 * It runs inside the page the PDF exporter opens, which has no runtime, so it
 * adds the one rule it needs (the step hide rule) itself. It is not part of the
 * static artifact: a plain browser print keeps the final-state page per slide.
 */
import { STEPS_CSS } from '../style.js';
import { snapshotSlide, stepCount } from './plan.js';

export const PRINT_STYLE_ID = 'emiljs-steps-print-style';

/**
 * Replace every slide under `root` that has steps with its pages, in place.
 * Returns the number of pages each slide became, in document order (1 for a
 * slide with no steps). Pages after the first drop their `id` attributes, so
 * the document keeps unique ids.
 */
export function expandStepsForPrint(root: ParentNode = document): number[] {
  const doc: Document =
    (root as Document).nodeType === 9
      ? (root as Document)
      : (root as Node).ownerDocument!;
  if (!doc.getElementById(PRINT_STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = PRINT_STYLE_ID;
    style.textContent = STEPS_CSS;
    doc.head.appendChild(style);
  }
  const counts: number[] = [];
  for (const slide of Array.from(
    root.querySelectorAll<HTMLElement>('.emiljs .slide'),
  )) {
    // A slide that is already a stamped page (an earlier call made it) is left alone.
    const steps = slide.hasAttribute('data-emiljs-step') ? 0 : stepCount(slide);
    if (steps === 0) {
      counts.push(1);
      continue;
    }
    const pages: HTMLElement[] = [];
    for (let step = 0; step <= steps; step++) {
      const page = snapshotSlide(slide, step);
      if (step > 0) {
        page.removeAttribute('id');
        for (const el of page.querySelectorAll('[id]')) el.removeAttribute('id');
      }
      pages.push(page);
    }
    slide.replaceWith(...pages);
    counts.push(pages.length);
  }
  return counts;
}
