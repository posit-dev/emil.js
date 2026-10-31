/**
 * Step planning and state stamping (SPEC A8, A44, A45). Step elements carry
 * `data-step` and optionally `data-step-at`, `data-step-count`,
 * `data-step-for` and `data-step-reveal`; they are visible by default in the
 * static output and only stepped in deck mode. The plan is computed from the
 * DOM on demand and never written back to author attributes.
 *
 * Numbering: walk step elements in document order with `next = 1`. An element
 * with `at=k` starts at `k`, otherwise at `next`; it occupies `count` numbers
 * (default 1), then `next = start + count`. Elements with the same number are
 * one step, and the distinct occupied numbers are compacted into dense
 * ordinals 1..S, so a lone `at=5` is one press. A multi-step element occupies a
 * contiguous range of ordinals, since compaction keeps neighbours adjacent.
 */
const STATE_ATTR = 'data-emiljs-step-state';
const TARGET_ATTR = 'data-emiljs-step-target-state';
const SLIDE_ATTR = 'data-emiljs-step';

export type StepState = 'before' | 'current' | 'after';

export interface StepMember {
  el: HTMLElement;
  /** Dense step ordinal (1-based) at which this element is first revealed. */
  start: number;
  /** How many consecutive steps the element spans (`count`, default 1). */
  width: number;
  /** The element `for` names, resolved within the slide, or null. */
  target: HTMLElement | null;
}

export interface StepPlan {
  /** Members in reveal order (ordinal, then document order). */
  members: StepMember[];
  /** Number of presses: the count of distinct step ordinals. */
  steps: number;
}

function positiveInt(el: HTMLElement, attr: string, min: number) {
  const raw = el.getAttribute(attr);
  if (raw == null || !/^\d+$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= min ? n : undefined;
}

const warnedTargets = new WeakSet<HTMLElement>();

/** Resolve `data-step-for` within the slide; with `warn`, an unresolved target warns once per element. */
function resolveTarget(
  slide: HTMLElement,
  el: HTMLElement,
  warn: boolean,
): HTMLElement | null {
  const selector = el.getAttribute('data-step-for');
  if (!selector) return null;
  let target: HTMLElement | null = null;
  try {
    target = slide.querySelector<HTMLElement>(selector);
  } catch {
    // An unparseable selector names nothing.
  }
  if (!target && warn && !warnedTargets.has(el)) {
    warnedTargets.add(el);
    console.warn(
      `[emiljs] data-step-for="${selector}" matches nothing on its slide.`,
    );
  }
  return target;
}

/**
 * Widths a behavior declared at runtime (`deck.steps.claim`), for an element
 * whose step count is only known once a script has run (a carousel's snap
 * points, a recording's segments). A claim wins over `data-step-count`.
 */
export type StepClaims = WeakMap<HTMLElement, number>;

export function planSlide(
  slide: HTMLElement,
  warn = false,
  claims?: StepClaims,
): StepPlan {
  const els = Array.from(slide.querySelectorAll<HTMLElement>('[data-step]'));
  let next = 1;
  const raw = els.map((el, doc) => {
    const width =
      claims?.get(el) ?? positiveInt(el, 'data-step-count', 1) ?? 1;
    const start = positiveInt(el, 'data-step-at', 0) ?? next;
    next = start + width;
    return { el, start, width, doc };
  });
  const occupied = new Set<number>();
  for (const { start, width } of raw) {
    for (let k = 0; k < width; k++) occupied.add(start + k);
  }
  const ordinals = new Map<number, number>();
  [...occupied]
    .sort((a, b) => a - b)
    .forEach((n, i) => ordinals.set(n, i + 1));
  const members = raw
    .map((m) => ({
      el: m.el,
      start: ordinals.get(m.start)!,
      width: m.width,
      doc: m.doc,
    }))
    .sort((a, b) => a.start - b.start || a.doc - b.doc)
    .map(({ el, start, width }) => ({
      el,
      start,
      width,
      target: resolveTarget(slide, el, warn),
    }));
  return { members, steps: occupied.size };
}

/** Number of presses a slide has. */
export function stepCount(slide: HTMLElement, claims?: StepClaims): number {
  return planSlide(slide, false, claims).steps;
}

/** Where a member stands at deck step `step`: not yet shown, showing (any step of its range), or past. */
export function stepState(member: StepMember, step: number): StepState {
  if (step < member.start) return 'before';
  if (step < member.start + member.width) return 'current';
  return 'after';
}

/** Progress through a member's own range: 0 before, 1..width inside, width after. */
export function stepLocal(member: StepMember, step: number): number {
  return Math.max(0, Math.min(step - member.start + 1, member.width));
}

/**
 * Inline custom properties are stamped onto author elements, which may already
 * carry a `style` attribute. The original attribute string is remembered so a
 * clear restores it exactly, unless something else rewrote it in between.
 */
const styleStash = new WeakMap<
  HTMLElement,
  { original: string | null; stamped: string | null }
>();

function stampProps(el: HTMLElement, props: Record<string, string>): void {
  if (!styleStash.has(el)) {
    styleStash.set(el, { original: el.getAttribute('style'), stamped: null });
  }
  for (const [name, value] of Object.entries(props)) {
    el.style.setProperty(name, value);
  }
  styleStash.get(el)!.stamped = el.getAttribute('style');
}

function unstampProps(el: HTMLElement, names: string[]): void {
  const stash = styleStash.get(el);
  styleStash.delete(el);
  if (stash && el.getAttribute('style') === stash.stamped) {
    if (stash.original === null) el.removeAttribute('style');
    else el.setAttribute('style', stash.original);
    return;
  }
  for (const name of names) el.style.removeProperty(name);
  if (el.getAttribute('style') === '') el.removeAttribute('style');
}

/**
 * Stamp a slide with its step state (SPEC A44): the slide carries the deck
 * step, each step element its `before | current | after` state and local
 * progress, and a `for` target mirrors its gate's state. Only the live deck
 * controllers pass `warn`, so editor re-renders do not repeat the warnings.
 */
export function applyStep(
  slide: HTMLElement,
  step: number,
  warn = false,
): void {
  stampPlan(slide, planSlide(slide, warn), step);
}

/** Stamp a slide from a plan that was already computed (the deck controllers pass one planned with claims). */
export function stampPlan(
  slide: HTMLElement,
  { members, steps }: StepPlan,
  step: number,
): void {
  for (const el of slide.querySelectorAll(`[${TARGET_ATTR}]`)) {
    el.removeAttribute(TARGET_ATTR);
  }
  slide.setAttribute(SLIDE_ATTR, String(step));
  stampProps(slide, {
    '--emiljs-step': String(step),
    '--emiljs-steps': String(steps),
  });
  for (const member of members) {
    const state = stepState(member, step);
    member.el.setAttribute(STATE_ATTR, state);
    stampProps(member.el, {
      '--emiljs-step-local': String(stepLocal(member, step)),
    });
    member.target?.setAttribute(TARGET_ATTR, state);
  }
}

/** Remove every stamp from a slide, so it is back to the static artifact (no stamps means everything shows). */
export function clearSteps(slide: HTMLElement): void {
  if (slide.hasAttribute(SLIDE_ATTR)) {
    slide.removeAttribute(SLIDE_ATTR);
    unstampProps(slide, ['--emiljs-step', '--emiljs-steps']);
  }
  for (const el of slide.querySelectorAll<HTMLElement>(`[${STATE_ATTR}]`)) {
    el.removeAttribute(STATE_ATTR);
    unstampProps(el, ['--emiljs-step-local']);
  }
  for (const el of slide.querySelectorAll(`[${TARGET_ATTR}]`)) {
    el.removeAttribute(TARGET_ATTR);
  }
}

/**
 * A copy of `slide` frozen at step `step`: stamped as the live slide would be,
 * and inert, since no behavior runs on it. The presenter's previews and the
 * one-page-per-step PDF both use it, so there is one implementation. It does
 * not know steps a script claimed (`deck.steps.claim`), so a slide whose width
 * only a script knows is stamped from its declared width.
 */
export function snapshotSlide(slide: HTMLElement, step: number): HTMLElement {
  const copy = slide.cloneNode(true) as HTMLElement;
  // A copy of a live slide carries its stamps; start from the static markup.
  clearSteps(copy);
  applyStep(copy, step);
  return copy;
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
