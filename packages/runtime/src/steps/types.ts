/**
 * The step behavior API. A behavior describes what a step looks like at a
 * given state (`apply`), never a pair of show/hide handlers: the runtime calls
 * it on every path that can change what is visible (a press, a jump, entering a
 * slide, loading a link, a late registration), so state cannot drift and going
 * backward is not a separate thing to write.
 */
import type { StepState } from './plan.js';

export type { StepState };

/** Why a change happened. `step` is one press on the same slide; the others apply instantly. */
export type StepCause = 'step' | 'jump' | 'enter' | 'restore';

export type StepDirection = 'forward' | 'backward' | 'none';

/** A step element as a behavior sees it. */
export interface StepBehaviorMember {
  el: HTMLElement;
  /** Dense step ordinal (1-based) at which the element is first revealed. */
  start: number;
  /** How many consecutive steps it spans. */
  width: number;
  /** The element `data-step-for` names on the same slide, or null. */
  target: HTMLElement | null;
  /** The element's own `data-step-*` attributes, minus the structural keys, with the prefix dropped and camel-cased (`data-step-turn-id` is `turnId`). */
  payload: Record<string, string>;
}

/** A member together with where it stands at the new step. */
export interface StepMemberView extends StepBehaviorMember {
  state: StepState;
  /** 0 before, 1 to `width` inside its range, `width` after. */
  local: number;
}

/** What changed: the same value is on the deck events. */
export interface StepChange {
  slide: HTMLElement;
  /** The step this slide was at before (0 when it was just entered). */
  from: number;
  to: number;
  direction: StepDirection;
  cause: StepCause;
  /** Every step element the change revealed, whether or not a behavior matches it. */
  shown: StepBehaviorMember[];
  /** Every step element the change hid again. */
  hidden: StepBehaviorMember[];
}

export interface StepAnimateOptions extends KeyframeAnimationOptions {
  /** Tells apart several animations on one element for one member. */
  key?: string;
}

export interface StepContext {
  /** True for every cause but a single press, and under reduced motion: do not animate. */
  readonly instant: boolean;
  readonly direction: StepDirection;
  readonly cause: StepCause;
  readonly state: StepState;
  /** The member's progress through its own range (0 in `settle`). */
  readonly local: number;
  /** Aborted when a newer change supersedes this one for the member, and when the slide is left. */
  readonly signal: AbortSignal;
  /** Whatever `before` returned for this member. */
  readonly snapshot: unknown;
  readonly reducedMotion: boolean;
  readonly slide: HTMLElement;
  /** The fixed-basis box inside the slide, or null. Its layout units do not change with the window size. */
  readonly surface: HTMLElement | null;
  /** Rendered pixels per layout pixel of the surface (1 when unscaled). */
  readonly scale: number;
  /** A viewport rectangle (`getBoundingClientRect`) in layout units of the surface. */
  toSlide(rect: DOMRectReadOnly): {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  /** Run `fn` after `ms`, unless superseded first. */
  after(ms: number, fn: () => void): void;
  /** Run `fn` on the next frame, unless superseded first. */
  frame(fn: FrameRequestCallback): void;
  /**
   * The member's transition from its before-look (the first keyframe) to its
   * shown-look (the last). The runtime keeps one animation per element and key
   * and drives its direction from the state: forward unless the state is
   * `before`, so a change of mind mid-flight is `Animation.reverse()`, which
   * continues from where the animation is, with no snap. Instant causes jump to
   * the end. Returns null where there is no Web Animations support.
   */
  animate(
    el: Element,
    keyframes: Keyframe[],
    options?: StepAnimateOptions,
  ): Animation | null;
}

export interface StepBehavior {
  /** A selector for the step elements this behavior drives. */
  match: string;
  /** Once per member, when it is first seen on an entered slide. Return a cleanup. */
  prepare?(
    member: StepBehaviorMember,
    ctx: StepContext,
  ): void | (() => void);
  /**
   * Before the new state is stamped, with the DOM still as it was. Read live
   * geometry or style here and return a snapshot for `apply` (`ctx.snapshot`).
   */
  before?(
    member: StepBehaviorMember,
    change: StepChange,
    ctx: StepContext,
  ): unknown;
  /** The member's look at `state`. Absolute and idempotent: called again with the same state it changes nothing. */
  apply(
    member: StepBehaviorMember,
    state: StepState,
    ctx: StepContext,
  ): void;
  /** Once per change, after every `apply`, for state derived from the whole group (a pan, a carousel index). */
  settle?(
    change: StepChange,
    members: StepMemberView[],
    ctx: StepContext,
  ): void;
}

export interface StepsApi {
  /** Register a behavior, before or after the deck starts. A late one applies to the current slide at once. */
  define(behavior: StepBehavior): void;
  /** Recompute the plan after content was added or removed (a script built new steps). */
  rescan(slide?: HTMLElement): void;
  /**
   * Declare how many steps a step element spans when only a script knows (a
   * carousel's snap points). Pass `null` to drop the claim.
   */
  claim(el: HTMLElement, count: number | null): void;
  /** Resolves when no transition, timer or frame is in flight. */
  idle(): Promise<void>;
}
