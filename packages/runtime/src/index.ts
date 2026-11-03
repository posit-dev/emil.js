/**
 * `@emiljs/runtime` — the deck-mode enhancement layer. Pure progressive
 * enhancement over the static contract DOM: `enhance()` upgrades a `.emiljs`
 * container to deck mode, `destroy()` restores the Stage 0 static artifact
 * (DESIGN 5.2). Vanilla, framework-agnostic.
 */
import { CONTRACT_VERSION } from '@emiljs/contract';
// Type-only import: the runtime enhances a DOM core already emitted and must
// never pull @emiljs/core runtime code into its bundle (ROADMAP §3).
import type { Mode } from '@emiljs/core';

export const SUPPORTED_CONTRACT_VERSION = CONTRACT_VERSION;

/** Render modes shared with the contract; the runtime drives `deck`. */
export type RuntimeMode = Mode;

export { enhance, Deck } from './deck.js';
export { runExtensions, type RuntimeExtension } from './extensions.js';
export type {
  DeckEvent,
  DeckEventPayload,
  Duration,
  EmilDeck,
  Handler,
  RuntimeOptions,
  TransitionName,
} from './types.js';

// Shared behavior primitives (DESIGN 5.5): the DOM-free navigation state
// machine plus the DOM helpers and stylesheet the vanilla `Deck` uses, exposed
// so `@emiljs/react` drives the identical behavior instead of reimplementing it.
export {
  go as navGo,
  goToStep as navGoToStep,
  next as navNext,
  prev as navPrev,
  nextStep as navNextStep,
  prevStep as navPrevStep,
  INITIAL_NAV,
} from './nav.js';
export type { NavState, NavConfig } from './nav.js';
export { resolveKey, DEFAULT_BINDINGS, isEditableTarget } from './keyboard.js';
export type { KeyAction } from './keyboard.js';
export { windowIndices, normalizeIndex } from './windowing.js';
export {
  planSlide,
  stepCount,
  stepState,
  stepLocal,
  applyStep,
  clearSteps,
  snapshotSlide,
  warnLegacyFragments,
} from './steps/plan.js';
export { expandStepsForPrint } from './steps/print.js';
export { StepController } from './steps/controller.js';
export { videoClips } from './behaviors/video.js';
export type { StepControllerOptions } from './steps/controller.js';
export type {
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
} from './steps/types.js';
export type { StepMember, StepPlan } from './steps/plan.js';
export { activateMedia, mediaHorizon } from './media.js';
export {
  injectStyle,
  RUNTIME_STYLE_ID,
  RUNTIME_CSS,
  STEPS_CSS,
} from './style.js';
export { AutoTimer } from './timed.js';
export { enhanceTabsets } from './tabs.js';
export { openPresenter, DEFAULT_PRESENTER_LABELS } from './presenter.js';
export type {
  Presenter,
  PresenterHost,
  PresenterLabels,
  PresenterOptions,
} from './presenter.js';
export { getSlides, getLiveRegion, prefersReducedMotion } from './dom.js';
export { findOverflow, OVERFLOW_TOLERANCE_PX } from './overflow.js';
export type { OverflowFinding } from './overflow.js';
export { CURRENT_ATTR, TRANSITION_ATTR, CONTROL_CLASS } from './attrs.js';
