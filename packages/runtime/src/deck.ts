/**
 * The deck controller. `enhance()` upgrades a static `.emiljs` container to deck
 * mode and takes over; `destroy()` restores the exact Stage 0 static artifact
 * (DESIGN 5.2). Every mutation is tracked and reversed, so the runtime is
 * provably non-load-bearing.
 */
import { CONTROL_CLASS, CURRENT_ATTR, TRANSITION_ATTR } from './attrs.js';
import { videoClips } from './behaviors/video.js';
import { getLiveRegion, getSlides, prefersReducedMotion } from './dom.js';
import { DEFAULT_BINDINGS, resolveKey } from './keyboard.js';
import { activateMedia, mediaHorizon } from './media.js';
import {
  go as navGo,
  goToStep as navGoToStep,
  next as navNext,
  nextStep as navNextStep,
  prev as navPrev,
  prevStep as navPrevStep,
  INITIAL_NAV,
  type NavConfig,
  type NavState,
} from './nav.js';
import { openPresenter, type Presenter } from './presenter.js';
import { StepController } from './steps/controller.js';
import { warnLegacyFragments } from './steps/plan.js';
import type {
  StepCause,
  StepChange,
  StepDirection,
  StepsApi,
} from './steps/types.js';
import { runExtensions } from './extensions.js';
import { injectStyle, RUNTIME_STYLE_ID } from './style.js';
import { enhanceTabsets } from './tabs.js';
import { AutoTimer } from './timed.js';
import type {
  DeckEvent,
  DeckEventPayload,
  EmilDeck,
  Handler,
  RuntimeOptions,
} from './types.js';

export class Deck implements EmilDeck {
  private readonly slides: HTMLElement[];
  private readonly live: HTMLElement | null;
  private readonly doc: Document;
  private readonly viewDistance: number;
  private readonly mediaDistance: number;
  private readonly loop: boolean;
  private readonly syncHash: boolean;

  private state: NavState = INITIAL_NAV;
  private readonly handlers = new Map<DeckEvent, Set<Handler>>();
  private readonly controller: StepController;
  /** The latest change the step controller made, for the event payloads. */
  private lastChange: StepChange | null = null;
  readonly steps: StepsApi;

  // Captured for a byte-equal restore on destroy.
  private readonly originalMode: string | null;
  private readonly originalLive: string;
  private readonly createdStyle: boolean;

  private keydownListener: ((e: KeyboardEvent) => void) | null = null;
  private timer: AutoTimer | null = null;
  private control: HTMLButtonElement | null = null;
  private hashListener: (() => void) | null = null;
  private originalHash = '';
  private undoTabs: (() => void) | null = null;
  private presenter: Presenter | null = null;
  private readonly presenterEnabled: boolean;

  constructor(
    private readonly root: HTMLElement,
    opts: RuntimeOptions = {},
  ) {
    this.slides = getSlides(root);
    this.live = getLiveRegion(root);
    this.doc = root.ownerDocument;
    this.viewDistance = Math.max(1, opts.viewDistance ?? 1);
    this.mediaDistance = Math.max(0, opts.mediaDistance ?? 1);
    this.loop = opts.loop ?? false;
    this.syncHash = opts.hash ?? false;
    this.presenterEnabled = opts.presenter ?? true;

    this.originalMode = root.getAttribute('data-mode');
    this.originalLive = this.live?.textContent ?? '';
    this.createdStyle = !this.doc.getElementById(RUNTIME_STYLE_ID);

    const instant = opts.instant ?? false;
    this.controller = new StepController({
      root,
      refresh: () => this.refreshSteps(),
      reducedMotion: () => instant || prefersReducedMotion(),
      behaviors: [videoClips],
    });
    this.steps = this.controller.api;

    injectStyle(this.doc);
    warnLegacyFragments(root);
    root.setAttribute('data-mode', 'deck');
    const transition = instant ? false : (opts.transition ?? 'fade');
    if (transition) root.setAttribute(TRANSITION_ATTR, transition);

    // A hidden first slide (SPEC A33) is never shown: start on the first
    // slide that is.
    if (this.slides[0]?.hasAttribute('data-emiljs-hidden')) {
      this.state = navNext(INITIAL_NAV, this.navConfig());
    }

    if (this.syncHash) {
      this.originalHash = this.location()?.hash ?? '';
      const target = this.targetFromHash();
      if (target) {
        this.state = navGoToStep(
          this.state,
          this.navConfig(),
          target.index,
          target.step,
        );
      }
      this.attachHash();
    }

    this.undoTabs = enhanceTabsets(root);
    this.attachKeyboard();
    this.render('ready', 'restore', 'none');

    if (typeof opts.autoplay === 'number' && opts.autoplay > 0) {
      this.setupAutoplay(opts.autoplay);
    }
  }

  get index(): number {
    return this.state.index;
  }

  get total(): number {
    return this.slides.length;
  }

  private navConfig(): NavConfig {
    return {
      total: this.total,
      loop: this.loop,
      stepsAt: (i) => {
        const slide = this.slides[i];
        return slide ? this.controller.count(slide) : 0;
      },
      skip: (i) => this.slides[i]?.hasAttribute('data-emiljs-hidden') ?? false,
    };
  }

  private stepTotal(): number {
    return this.navConfig().stepsAt(this.state.index);
  }

  go(index: number): void {
    this.commit(navGo(this.state, this.navConfig(), index), 'jump');
  }

  next(): void {
    this.commit(navNext(this.state, this.navConfig()), 'enter', 'forward');
  }

  prev(): void {
    this.commit(navPrev(this.state, this.navConfig()), 'enter', 'backward');
  }

  nextStep(): void {
    this.commit(navNextStep(this.state, this.navConfig()), 'step', 'forward');
  }

  prevStep(): void {
    this.commit(navPrevStep(this.state, this.navConfig()), 'step', 'backward');
  }

  /**
   * Apply a state produced by the shared navigation machine: no-op on an
   * unchanged state (identity), otherwise reset the timer (manual nav overrides
   * autoplay) and render, emitting `slidechange` when the slide moved and
   * `stepchange` when only the step did. A press that carries on to another
   * slide is an `enter`, not a `step`. Without a `direction` it is read from
   * the move.
   */
  private commit(
    nextState: NavState,
    cause: StepCause,
    direction?: StepDirection,
  ): void {
    if (nextState === this.state) return;
    const prev = this.state;
    const slideChanged = nextState.index !== prev.index;
    const dir: StepDirection =
      direction ??
      ((
        slideChanged ? nextState.index > prev.index : nextState.step > prev.step
      )
        ? 'forward'
        : 'backward');
    this.state = nextState;
    this.timer?.reset();
    if (slideChanged) {
      this.render('slidechange', cause === 'step' ? 'enter' : cause, dir);
    } else this.reconcile('stepchange', cause, dir);
  }

  /** Jump to where a URL hash points. */
  private jumpTo(target: { index: number; step: number }): void {
    this.commit(
      navGoToStep(this.state, this.navConfig(), target.index, target.step),
      'jump',
    );
  }

  /**
   * The plan changed under the current slide (`rescan`, `claim`, a late
   * `define`): clamp the step to the new count, then apply again. Members that
   * did not change are left alone, so this never restarts a transition.
   */
  private refreshSteps(): void {
    const slide = this.slides[this.state.index];
    if (!slide) return;
    const count = this.controller.count(slide);
    if (this.state.step > count) {
      this.state = { index: this.state.index, step: count };
    }
    this.lastChange = this.controller.commit(slide, this.state.step, {
      cause: 'enter',
      direction: 'none',
    });
    this.presenter?.update();
  }

  /**
   * Open the presenter view (speaker notes, next-slide preview, timer), or
   * bring it forward when already open. A blocked popup does nothing.
   */
  openPresenter(): void {
    if (this.presenter?.isOpen) {
      this.presenter.focus();
      return;
    }
    this.presenter = openPresenter(
      {
        root: this.root,
        state: () => this.state,
        config: () => this.navConfig(),
        actions: this,
      },
      { onClose: () => (this.presenter = null) },
    );
  }

  closePresenter(): void {
    this.presenter?.close();
  }

  on(event: DeckEvent, cb: Handler): void {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(cb);
  }

  off(event: DeckEvent, cb: Handler): void {
    this.handlers.get(event)?.delete(cb);
  }

  destroy(): void {
    if (this.keydownListener) {
      this.root.removeEventListener('keydown', this.keydownListener);
      this.keydownListener = null;
    }
    this.timer?.stop();
    this.closePresenter();
    this.control?.remove();
    this.control = null;
    this.detachHash();
    this.undoTabs?.();
    this.undoTabs = null;

    // Restore the static default (SPEC A22): the first slide carries
    // `data-emiljs-current`, not no slide at all.
    this.slides.forEach((slide, i) => {
      if (i === 0) slide.setAttribute(CURRENT_ATTR, '');
      else slide.removeAttribute(CURRENT_ATTR);
      this.controller.leave(slide);
    });
    this.controller.destroy();
    this.root.removeAttribute(TRANSITION_ATTR);

    if (this.originalMode === null) this.root.removeAttribute('data-mode');
    else this.root.setAttribute('data-mode', this.originalMode);

    if (this.live) this.live.textContent = this.originalLive;

    if (this.createdStyle) {
      this.doc.getElementById(RUNTIME_STYLE_ID)?.remove();
    }

    this.emit('destroy');
    this.handlers.clear();
  }

  // --- internals ---

  private render(
    event: DeckEvent,
    cause: StepCause,
    direction: StepDirection,
  ): void {
    this.slides.forEach((slide, i) => {
      if (i === this.state.index) slide.setAttribute(CURRENT_ATTR, '');
      else {
        slide.removeAttribute(CURRENT_ATTR);
        this.controller.leave(slide);
      }
    });
    this.reconcileSlide(cause, direction);
    this.loadMedia();
    this.announce();
    if (event === 'slidechange') this.writeHash();
    this.emit(event);
    this.presenter?.update();
  }

  private location(): Location | undefined {
    return this.doc.defaultView?.location;
  }

  /**
   * Where the URL hash points: `#<slide id>`, or `#<slide id>/<step>`. The whole
   * hash is tried as an id first, so an id that contains a slash still works;
   * a step past the slide's last is clamped by the caller.
   */
  private targetFromHash(): { index: number; step: number } | null {
    let raw = this.location()?.hash.slice(1) ?? '';
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // A malformed escape names no slide.
    }
    if (!raw) return null;
    const find = (id: string) => this.slides.findIndex((s) => s.id === id);
    const whole = find(raw);
    if (whole >= 0) return { index: whole, step: 0 };
    const split = /^(.*)\/(\d+)$/.exec(raw);
    if (!split) return null;
    const index = find(split[1]!);
    return index >= 0 ? { index, step: Number(split[2]) } : null;
  }

  /** Reflect the current slide, and step when one is showing, in the URL, without a history entry. */
  private writeHash(): void {
    const win = this.doc.defaultView;
    const id = this.slides[this.state.index]?.id;
    if (!this.syncHash || !win || !id) return;
    const { pathname, search } = win.location;
    const step = this.state.step > 0 ? `/${this.state.step}` : '';
    win.history.replaceState(
      win.history.state,
      '',
      `${pathname}${search}#${id}${step}`,
    );
  }

  private attachHash(): void {
    const win = this.doc.defaultView;
    if (!win) return;
    this.hashListener = () => {
      const target = this.targetFromHash();
      if (target) this.jumpTo(target);
    };
    win.addEventListener('hashchange', this.hashListener);
  }

  private detachHash(): void {
    const win = this.doc.defaultView;
    if (!this.hashListener || !win) return;
    win.removeEventListener('hashchange', this.hashListener);
    this.hashListener = null;
    const { pathname, search, hash } = win.location;
    if (hash !== this.originalHash) {
      win.history.replaceState(
        win.history.state,
        '',
        `${pathname}${search}${this.originalHash}`,
      );
    }
  }

  /** Bring the current slide to the current step through the step controller. */
  private reconcileSlide(cause: StepCause, direction: StepDirection): void {
    const slide = this.slides[this.state.index];
    if (slide) {
      this.lastChange = this.controller.commit(slide, this.state.step, {
        cause,
        direction,
      });
    }
  }

  /** A step change on the same slide: reconcile, keep the hash current, emit. */
  private reconcile(
    event: DeckEvent,
    cause: StepCause,
    direction: StepDirection,
  ): void {
    this.reconcileSlide(cause, direction);
    this.writeHash();
    this.emit(event);
    this.presenter?.update();
  }

  private loadMedia(): void {
    for (const i of mediaHorizon(
      this.state.index,
      this.total,
      this.mediaDistance,
    )) {
      const slide = this.slides[i];
      if (slide) activateMedia(slide);
    }
  }

  private announce(): void {
    if (this.live) {
      this.live.textContent = `Slide ${this.state.index + 1} of ${this.total}`;
    }
  }

  private attachKeyboard(): void {
    const listener = (e: KeyboardEvent) => {
      const action = resolveKey(e, DEFAULT_BINDINGS);
      if (!action) return;
      e.preventDefault();
      switch (action) {
        case 'next':
          this.next();
          break;
        case 'prev':
          this.prev();
          break;
        case 'nextStep':
          this.nextStep();
          break;
        case 'prevStep':
          this.prevStep();
          break;
        case 'first':
          this.go(0);
          break;
        case 'last':
          this.go(this.total - 1);
          break;
        case 'presenter':
          if (this.presenterEnabled) this.openPresenter();
          break;
      }
    };
    this.keydownListener = listener;
    this.root.addEventListener('keydown', listener);
  }

  private setupAutoplay(intervalMs: number): void {
    this.timer = new AutoTimer(intervalMs, () => this.nextStep());
    this.control = this.doc.createElement('button');
    this.control.type = 'button';
    this.control.className = CONTROL_CLASS;
    this.control.textContent = 'Pause';
    this.control.setAttribute('aria-label', 'Pause auto-advance');
    this.control.addEventListener('click', () => this.toggleAutoplay());
    this.root.appendChild(this.control);
    this.timer.start();
  }

  private toggleAutoplay(): void {
    if (!this.timer || !this.control) return;
    if (this.timer.isPaused) {
      this.timer.resume();
      this.control.textContent = 'Pause';
      this.control.setAttribute('aria-label', 'Pause auto-advance');
    } else {
      this.timer.pause();
      this.control.textContent = 'Play';
      this.control.setAttribute('aria-label', 'Resume auto-advance');
    }
  }

  private emit(event: DeckEvent): void {
    const change = event === 'destroy' ? null : this.lastChange;
    const payload: DeckEventPayload = {
      index: this.state.index,
      total: this.total,
      step: this.state.step,
      steps: this.stepTotal(),
      ...(change && {
        from: change.from,
        direction: change.direction,
        cause: change.cause,
        shown: change.shown,
        hidden: change.hidden,
      }),
    };
    for (const cb of this.handlers.get(event) ?? []) cb(payload);
  }
}

/** Upgrade a static `.emiljs` container to deck mode. */
export function enhance(
  root?: HTMLElement | null,
  opts?: RuntimeOptions,
): EmilDeck {
  const el =
    root ?? document.querySelector<HTMLElement>('.emiljs') ?? undefined;
  if (!el) throw new Error('enhance: no .emiljs container found');
  const deck = new Deck(el, opts);
  runExtensions(deck, opts?.extensions);
  return deck;
}
