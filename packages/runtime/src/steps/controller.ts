/**
 * The step controller: it owns step state and cancellation so a behavior only
 * says what a step looks like (see `types.ts`). One controller serves a deck;
 * the vanilla `Deck` and the React hook both drive it through the same three
 * calls (`commit`, `leave`, `destroy`), so they cannot drift.
 *
 * Every change goes through `commit`. It diffs each (behavior, element) pair
 * against what was last applied, supersedes the in-flight work of the pairs
 * that changed, lets `before` read the untouched DOM, stamps the state, then
 * calls `apply` for the pairs that changed and `settle` once per behavior.
 */
import { prefersReducedMotion } from '../dom.js';
import {
  planSlide,
  stampPlan,
  stepLocal,
  stepState,
  clearSteps,
  type StepClaims,
  type StepPlan,
} from './plan.js';
import type {
  StepAnimateOptions,
  StepBehavior,
  StepBehaviorMember,
  StepCause,
  StepChange,
  StepContext,
  StepDirection,
  StepMemberView,
  StepState,
  StepsApi,
} from './types.js';

const BUSY_ATTR = 'data-emiljs-steps-busy';

/** The `data-step-*` keys the runtime owns; everything else under the prefix is the author's payload. */
const STRUCTURAL = new Set(['at', 'count', 'for', 'reveal']);

export interface StepControllerOptions {
  root: HTMLElement;
  /**
   * Re-run the current slide after the plan changed under it (`rescan`,
   * `claim`, a late `define`). The host clamps its step and calls `commit`.
   */
  refresh(slide?: HTMLElement): void;
  /** Overridable for tests; defaults to the `prefers-reduced-motion` media query. */
  reducedMotion?: () => boolean;
  /**
   * Behaviors registered at construction, before any slide is applied, so a
   * shipped behavior takes effect on the first render with no second pass.
   */
  behaviors?: StepBehavior[];
}

interface MemberRuntime {
  behavior: StepBehavior;
  el: HTMLElement;
  /** What `apply` was last called with, or undefined when it never was. */
  last?: { state: StepState; local: number };
  abort?: AbortController;
  cleanup?: () => void;
  snapshot?: unknown;
  anims: Map<Element, Map<string, Animation>>;
}

interface Job {
  behavior: StepBehavior;
  member: StepBehaviorMember;
  rt: MemberRuntime;
  view: { state: StepState; local: number };
  changed: boolean;
}

function payloadOf(el: HTMLElement): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const { name, value } of Array.from(el.attributes)) {
    if (!name.startsWith('data-step-')) continue;
    const key = name.slice('data-step-'.length);
    if (!key || STRUCTURAL.has(key)) continue;
    payload[key.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())] =
      value;
  }
  return payload;
}

function matches(el: HTMLElement, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
}

export class StepController {
  readonly api: StepsApi;
  private readonly behaviors: StepBehavior[] = [];
  private readonly claims: StepClaims = new WeakMap();
  private readonly runtimes = new WeakMap<
    StepBehavior,
    WeakMap<HTMLElement, MemberRuntime>
  >();
  /** The runtimes of each live slide, so leaving it can cancel them. */
  private readonly bySlide = new WeakMap<HTMLElement, Set<MemberRuntime>>();
  private readonly lastSteps = new WeakMap<HTMLElement, number>();
  private readonly live = new Set<HTMLElement>();
  private readonly pending = new Set<object>();
  private waiters: Array<() => void> = [];
  private destroyed = false;
  private committing = false;
  private refreshQueued = false;

  constructor(private readonly opts: StepControllerOptions) {
    this.behaviors.push(...(opts.behaviors ?? []));
    this.api = {
      define: (behavior) => {
        this.behaviors.push(behavior);
        this.requestRefresh();
      },
      rescan: (slide) => this.requestRefresh(slide),
      claim: (el, count) => {
        if (!el.hasAttribute('data-step')) {
          console.warn('[emiljs] steps.claim needs a [data-step] element.');
          return;
        }
        if (count == null) this.claims.delete(el);
        else if (Number.isInteger(count) && count >= 1) {
          this.claims.set(el, count);
        } else {
          console.warn('[emiljs] steps.claim needs a positive integer count.');
          return;
        }
        this.requestRefresh();
      },
      idle: () =>
        this.pending.size === 0
          ? Promise.resolve()
          : new Promise<void>((resolve) => this.waiters.push(resolve)),
    };
  }

  /** Number of presses a slide has, including steps behaviors claimed. */
  count(slide: HTMLElement): number {
    return planSlide(slide, false, this.claims).steps;
  }

  private reduced(): boolean {
    return (this.opts.reducedMotion ?? prefersReducedMotion)();
  }

  /**
   * Ask the host to apply the current slide again. A request made from inside a
   * hook (a behavior claiming steps in `prepare`) would re-enter `commit` with a
   * stale job list, so it waits for the change in progress to finish.
   */
  private requestRefresh(slide?: HTMLElement): void {
    if (this.destroyed) return;
    if (!this.committing) {
      this.opts.refresh(slide);
      return;
    }
    if (this.refreshQueued) return;
    this.refreshQueued = true;
    queueMicrotask(() => {
      this.refreshQueued = false;
      if (!this.destroyed) this.opts.refresh(slide);
    });
  }

  // --- pending work, for `idle()` and the busy marker ---

  private track(): () => void {
    const token = {};
    if (this.pending.size === 0) this.opts.root.setAttribute(BUSY_ATTR, '');
    this.pending.add(token);
    return () => {
      if (!this.pending.delete(token) || this.pending.size > 0) return;
      this.opts.root.removeAttribute(BUSY_ATTR);
      const waiting = this.waiters;
      this.waiters = [];
      for (const resolve of waiting) resolve();
    };
  }

  // --- per (behavior, element) runtime ---

  private runtimeFor(
    behavior: StepBehavior,
    el: HTMLElement,
    slide: HTMLElement,
  ): { rt: MemberRuntime; fresh: boolean } {
    let byEl = this.runtimes.get(behavior);
    if (!byEl) this.runtimes.set(behavior, (byEl = new WeakMap()));
    let rt = byEl.get(el);
    if (rt) return { rt, fresh: false };
    rt = { behavior, el, anims: new Map() };
    byEl.set(el, rt);
    let set = this.bySlide.get(slide);
    if (!set) this.bySlide.set(slide, (set = new Set()));
    set.add(rt);
    return { rt, fresh: true };
  }

  private drop(rt: MemberRuntime): void {
    rt.abort?.abort();
    for (const byKey of rt.anims.values()) {
      for (const anim of byKey.values()) anim.cancel();
    }
    rt.anims.clear();
    try {
      rt.cleanup?.();
    } catch (err) {
      console.error('[emiljs] a step behavior cleanup threw', err);
    }
    this.runtimes.get(rt.behavior)?.delete(rt.el);
  }

  // --- the host's three calls ---

  /**
   * Bring `slide` to deck step `step`: supersede, snapshot, stamp, apply,
   * settle. Calling it again with the same step changes nothing but members it
   * has not seen yet.
   */
  commit(
    slide: HTMLElement,
    step: number,
    meta: { cause: StepCause; direction: StepDirection },
  ): StepChange {
    this.committing = true;
    try {
      return this.run(slide, step, meta);
    } finally {
      this.committing = false;
    }
  }

  private run(
    slide: HTMLElement,
    step: number,
    meta: { cause: StepCause; direction: StepDirection },
  ): StepChange {
    const plan = planSlide(slide, true, this.claims);
    this.prune(slide, plan);
    this.live.add(slide);

    const from = this.lastSteps.get(slide) ?? 0;
    const members: StepBehaviorMember[] = plan.members.map((m) => ({
      el: m.el,
      start: m.start,
      width: m.width,
      target: m.target,
      payload: payloadOf(m.el),
    }));
    const change: StepChange = {
      slide,
      from,
      to: step,
      direction: meta.direction,
      cause: meta.cause,
      shown: members.filter((m) => m.start <= step && m.start > from),
      hidden: members.filter((m) => m.start > step && m.start <= from),
    };

    const jobs: Job[] = [];
    for (const behavior of this.behaviors) {
      for (const member of members) {
        if (!matches(member.el, behavior.match)) continue;
        const { rt, fresh } = this.runtimeFor(behavior, member.el, slide);
        const view = {
          state: stepState(member, step),
          local: stepLocal(member, step),
        };
        const changed =
          fresh ||
          !rt.last ||
          rt.last.state !== view.state ||
          rt.last.local !== view.local;
        jobs.push({ behavior, member, rt, view, changed });
      }
    }
    const changedJobs = jobs.filter((j) => j.changed);

    // A newer change supersedes the previous one's timers and frames. Running
    // animations stay: they are reversed in place, not cancelled.
    for (const job of changedJobs) {
      job.rt.abort?.abort();
      job.rt.abort = new AbortController();
    }

    for (const job of changedJobs) {
      if (!job.rt.cleanup && job.behavior.prepare && !job.rt.last) {
        const result = this.guard(job, () =>
          job.behavior.prepare!(job.member, this.contextFor(job, change)),
        );
        if (typeof result === 'function') job.rt.cleanup = result;
      }
    }
    for (const job of changedJobs) {
      job.rt.snapshot = job.behavior.before
        ? this.guard(job, () =>
            job.behavior.before!(job.member, change, this.contextFor(job, change)),
          )
        : undefined;
    }

    stampPlan(slide, plan, step);
    this.lastSteps.set(slide, step);

    const ordered =
      change.direction === 'backward' ? [...changedJobs].reverse() : changedJobs;
    for (const job of ordered) {
      job.rt.last = job.view;
      this.guard(job, () =>
        job.behavior.apply(job.member, job.view.state, this.contextFor(job, change)),
      );
    }

    const settled = new Set<StepBehavior>();
    for (const job of changedJobs) {
      if (!job.behavior.settle || settled.has(job.behavior)) continue;
      settled.add(job.behavior);
      const views: StepMemberView[] = jobs
        .filter((j) => j.behavior === job.behavior)
        .map((j) => ({ ...j.member, ...j.view }));
      this.settle(job.behavior, slide, change, views);
    }
    return change;
  }

  /** Leave a slide: remove its stamps and cancel everything it had in flight. */
  leave(slide: HTMLElement): void {
    clearSteps(slide);
    this.lastSteps.delete(slide);
    this.live.delete(slide);
    const set = this.bySlide.get(slide);
    if (set) {
      for (const rt of set) this.drop(rt);
      set.clear();
    }
  }

  destroy(): void {
    this.destroyed = true;
    for (const slide of [...this.live]) this.leave(slide);
    this.opts.root.removeAttribute(BUSY_ATTR);
    this.pending.clear();
    for (const resolve of this.waiters) resolve();
    this.waiters = [];
  }

  /** Forget the runtimes of elements that left the slide (live-edit replaced its content). */
  private prune(slide: HTMLElement, plan: StepPlan): void {
    const set = this.bySlide.get(slide);
    if (!set) return;
    const present = new Set(plan.members.map((m) => m.el));
    for (const rt of [...set]) {
      // `settle` keeps its group runtime on the slide itself.
      if (present.has(rt.el) || rt.el === slide) continue;
      this.drop(rt);
      set.delete(rt);
    }
  }

  private guard<T>(job: Job, run: () => T): T | undefined {
    try {
      return run();
    } catch (err) {
      console.error(
        `[emiljs] the step behavior for "${job.behavior.match}" threw`,
        err,
      );
      return undefined;
    }
  }

  private settle(
    behavior: StepBehavior,
    slide: HTMLElement,
    change: StepChange,
    views: StepMemberView[],
  ): void {
    const { rt } = this.runtimeFor(behavior, slide, slide);
    rt.abort?.abort();
    rt.abort = new AbortController();
    const job: Job = {
      behavior,
      member: {
        el: slide,
        start: 0,
        width: 0,
        target: null,
        payload: {},
      },
      rt,
      view: { state: 'current', local: 0 },
      changed: true,
    };
    try {
      behavior.settle!(change, views, this.contextFor(job, change, true));
    } catch (err) {
      console.error(`[emiljs] the step behavior for "${behavior.match}" threw`, err);
    }
  }

  // --- the context a behavior sees ---

  private contextFor(
    job: Job,
    change: StepChange,
    group = false,
  ): StepContext {
    const { rt } = job;
    const reducedMotion = this.reduced();
    const instant = change.cause !== 'step' || reducedMotion;
    const signal = rt.abort!.signal;
    const slide = change.slide;
    const surface = slide.querySelector<HTMLElement>('.emiljs-surface');
    const scale = (): number => {
      if (!surface || !surface.offsetWidth) return 1;
      return surface.getBoundingClientRect().width / surface.offsetWidth || 1;
    };
    // In `settle` there is no member state: a transition follows the direction.
    const forward = group
      ? change.direction !== 'backward'
      : job.view.state !== 'before';

    const guardedTimer = (
      start: (run: () => void) => () => void,
      fn: () => void,
    ): void => {
      if (signal.aborted) return;
      const release = this.track();
      const cancel = start(() => {
        signal.removeEventListener('abort', onAbort);
        release();
        if (!signal.aborted && !this.destroyed) fn();
      });
      const onAbort = () => {
        cancel();
        release();
      };
      signal.addEventListener('abort', onAbort, { once: true });
    };

    return {
      instant,
      direction: change.direction,
      cause: change.cause,
      state: job.view.state,
      local: group ? 0 : job.view.local,
      signal,
      snapshot: rt.snapshot,
      reducedMotion,
      slide,
      surface,
      get scale() {
        return scale();
      },
      toSlide: (rect) => {
        const origin = surface?.getBoundingClientRect();
        const s = scale();
        return {
          x: (rect.left - (origin?.left ?? 0)) / s,
          y: (rect.top - (origin?.top ?? 0)) / s,
          width: rect.width / s,
          height: rect.height / s,
        };
      },
      after: (ms, fn) =>
        guardedTimer((run) => {
          const id = setTimeout(run, ms);
          return () => clearTimeout(id);
        }, fn),
      frame: (fn) =>
        guardedTimer((run) => {
          if (typeof requestAnimationFrame !== 'function') {
            const id = setTimeout(run, 16);
            return () => clearTimeout(id);
          }
          const id = requestAnimationFrame(run);
          return () => cancelAnimationFrame(id);
        }, () => fn(performance.now())),
      animate: (el, keyframes, options = {}) =>
        this.animate(rt, el, keyframes, options, forward, instant),
    };
  }

  private animate(
    rt: MemberRuntime,
    el: Element,
    keyframes: Keyframe[],
    options: StepAnimateOptions,
    forward: boolean,
    instant: boolean,
  ): Animation | null {
    if (typeof el.animate !== 'function') return null;
    const { key = '', ...timing } = options;
    let byKey = rt.anims.get(el);
    if (!byKey) rt.anims.set(el, (byKey = new Map()));
    let anim = byKey.get(key);
    let created = false;
    if (!anim) {
      anim = el.animate(keyframes, {
        fill: 'both',
        easing: 'ease',
        ...timing,
        duration: typeof timing.duration === 'number' ? timing.duration : 200,
      });
      anim.pause();
      anim.currentTime = 0;
      byKey.set(key, anim);
      created = true;
    }
    const end = Number(anim.effect?.getComputedTiming().endTime ?? 0);

    // A transition that never ran has nothing to reverse: going back on a
    // fresh animation is just the before-look.
    if (instant || (created && !forward)) {
      anim.pause();
      anim.playbackRate = 1;
      anim.currentTime = forward ? end : 0;
      return anim;
    }
    if (forward) {
      if (anim.playbackRate < 0) anim.reverse();
      else if (anim.playState !== 'running' && Number(anim.currentTime) < end) {
        anim.play();
      }
    } else if (anim.playbackRate > 0) {
      anim.reverse();
    }
    if (anim.playState === 'running') {
      const release = this.track();
      anim.finished.then(release, release);
    }
    return anim;
  }
}
