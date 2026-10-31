/**
 * Step planning (SPEC A8). Step elements carry `data-step` and optionally
 * `data-step-at`; they are visible by default in the static output and only
 * stepped in deck mode. The plan is computed from the DOM on demand and never
 * written back to author attributes.
 *
 * Numbering: walk step elements in document order with `next = 1`. An element
 * with `at=k` starts at `k`, otherwise at `next`; then `next = start + 1`.
 * Elements with the same start share a step, and the distinct numbers are
 * compacted into dense ordinals 1..S, so a lone `at=5` is one press.
 */
const HIDDEN_ATTR = 'data-emiljs-step-hidden';

export interface StepMember {
  el: HTMLElement;
  /** Dense step ordinal (1-based) at which this element is revealed. */
  start: number;
}

export interface StepPlan {
  /** Members in reveal order (ordinal, then document order). */
  members: StepMember[];
  /** Number of presses: the count of distinct step ordinals. */
  steps: number;
}

/** The author-given `at` of a step element, or undefined when it has none (or an invalid one). */
function explicitAt(el: HTMLElement): number | undefined {
  const raw = el.getAttribute('data-step-at');
  if (raw == null || !/^\d+$/.test(raw)) return undefined;
  return Number(raw);
}

export function planSlide(slide: HTMLElement): StepPlan {
  const els = Array.from(slide.querySelectorAll<HTMLElement>('[data-step]'));
  let next = 1;
  const raw = els.map((el, doc) => {
    const start = explicitAt(el) ?? next;
    next = start + 1;
    return { el, start, doc };
  });
  const ordinals = new Map<number, number>();
  [...new Set(raw.map((m) => m.start))]
    .sort((a, b) => a - b)
    .forEach((start, i) => ordinals.set(start, i + 1));
  const members = raw
    .map((m) => ({ el: m.el, start: ordinals.get(m.start)!, doc: m.doc }))
    .sort((a, b) => a.start - b.start || a.doc - b.doc)
    .map(({ el, start }) => ({ el, start }));
  return { members, steps: ordinals.size };
}

/** Number of presses a slide has. */
export function stepCount(slide: HTMLElement): number {
  return planSlide(slide).steps;
}

/** Apply a step level to a slide: hide members that start after `step`. */
export function applyStep(slide: HTMLElement, step: number): void {
  for (const { el, start } of planSlide(slide).members) {
    if (start <= step) el.removeAttribute(HIDDEN_ATTR);
    else el.setAttribute(HIDDEN_ATTR, '');
  }
}

/** Reveal every step (used on non-current slides and on destroy). */
export function revealAllSteps(slide: HTMLElement): void {
  for (const el of slide.querySelectorAll<HTMLElement>(`[${HIDDEN_ATTR}]`)) {
    el.removeAttribute(HIDDEN_ATTR);
  }
}

/**
 * Warn once per deck about the removed `data-fragment` spelling: raw HTML
 * cannot be rejected at build time, so a stale deck would otherwise stop
 * stepping silently.
 */
export function warnLegacyFragments(root: ParentNode): void {
  if (root.querySelector('[data-fragment]')) {
    console.warn(
      '[emiljs] data-fragment was renamed to data-step (and data-fragment-index to data-step-at); these elements will not step.',
    );
  }
}
