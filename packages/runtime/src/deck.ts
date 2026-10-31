/**
 * The deck controller. `enhance()` upgrades a static `.emiljs` container to deck
 * mode and takes over; `destroy()` restores the exact Stage 0 static artifact
 * (DESIGN 5.2). Every mutation is tracked and reversed, so the runtime is
 * provably non-load-bearing.
 */
import { CONTROL_CLASS, CURRENT_ATTR, TRANSITION_ATTR } from './attrs.js';
import { getLiveRegion, getSlides, prefersReducedMotion } from './dom.js';
import { DEFAULT_BINDINGS, resolveKey } from './keyboard.js';
import { activateMedia, mediaHorizon } from './media.js';
import {
  go as navGo,
  next as navNext,
  nextStep as navNextStep,
  prev as navPrev,
  prevStep as navPrevStep,
  INITIAL_NAV,
  type NavConfig,
  type NavState,
} from './nav.js';
import { openPresenter, type Presenter } from './presenter.js';
import {
  applyStep,
  revealAllSteps,
  stepCount,
  warnLegacyFragments,
} from './steps/plan.js';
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

    injectStyle(this.doc);
    warnLegacyFragments(root);
    root.setAttribute('data-mode', 'deck');
    const transition = opts.transition ?? 'fade';
    if (transition) root.setAttribute(TRANSITION_ATTR, transition);

    // A hidden first slide (SPEC A33) is never shown: start on the first
    // slide that is.
    if (this.slides[0]?.hasAttribute('data-emiljs-hidden')) {
      this.state = navNext(INITIAL_NAV, this.navConfig());
    }

    if (this.syncHash) {
      this.originalHash = this.location()?.hash ?? '';
      const fromHash = this.indexFromHash();
      if (fromHash >= 0) this.state = { index: fromHash, step: 0 };
      this.attachHash();
    }

    this.undoTabs = enhanceTabsets(root);
    this.attachKeyboard();
    this.render('ready');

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
        return slide ? stepCount(slide) : 0;
      },
      skip: (i) => this.slides[i]?.hasAttribute('data-emiljs-hidden') ?? false,
    };
  }

  private steps(): number {
    return this.navConfig().stepsAt(this.state.index);
  }

  go(index: number): void {
    this.commit(navGo(this.state, this.navConfig(), index));
  }

  next(): void {
    this.commit(navNext(this.state, this.navConfig()));
  }

  prev(): void {
    this.commit(navPrev(this.state, this.navConfig()));
  }

  nextStep(): void {
    this.commit(navNextStep(this.state, this.navConfig()));
  }

  prevStep(): void {
    this.commit(navPrevStep(this.state, this.navConfig()));
  }

  /**
   * Apply a state produced by the shared navigation machine: no-op on an
   * unchanged state (identity), otherwise reset the timer (manual nav overrides
   * autoplay) and render, emitting `slidechange` when the slide moved and
   * `stepchange` when only the step did.
   */
  private commit(nextState: NavState): void {
    if (nextState === this.state) return;
    const slideChanged = nextState.index !== this.state.index;
    this.state = nextState;
    this.timer?.reset();
    if (slideChanged) this.render('slidechange');
    else this.applyStep('stepchange');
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
      revealAllSteps(slide);
    });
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

  private render(event: DeckEvent): void {
    this.slides.forEach((slide, i) => {
      if (i === this.state.index) slide.setAttribute(CURRENT_ATTR, '');
      else {
        slide.removeAttribute(CURRENT_ATTR);
        revealAllSteps(slide);
      }
    });
    this.applyStep(null);
    this.loadMedia();
    this.announce();
    if (event === 'slidechange') this.writeHash();
    this.emit(event);
    this.presenter?.update();
  }

  private location(): Location | undefined {
    return this.doc.defaultView?.location;
  }

  /** Index of the slide whose id the URL hash names, or -1. */
  private indexFromHash(): number {
    let id = this.location()?.hash.slice(1) ?? '';
    try {
      id = decodeURIComponent(id);
    } catch {
      // A malformed escape names no slide.
    }
    return id ? this.slides.findIndex((slide) => slide.id === id) : -1;
  }

  /** Reflect the current slide in the URL, without a history entry. */
  private writeHash(): void {
    const win = this.doc.defaultView;
    const id = this.slides[this.state.index]?.id;
    if (!this.syncHash || !win || !id) return;
    const { pathname, search } = win.location;
    win.history.replaceState(
      win.history.state,
      '',
      `${pathname}${search}#${id}`,
    );
  }

  private attachHash(): void {
    const win = this.doc.defaultView;
    if (!win) return;
    this.hashListener = () => {
      const index = this.indexFromHash();
      if (index >= 0) this.go(index);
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

  private applyStep(event: DeckEvent | null): void {
    const slide = this.slides[this.state.index];
    if (slide) applyStep(slide, this.state.step);
    if (event) this.emit(event);
    if (event) this.presenter?.update();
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
    const payload: DeckEventPayload = {
      index: this.state.index,
      total: this.total,
      step: this.state.step,
      steps: this.steps(),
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
  // Reduced motion is honored via CSS (the transition is gated behind
  // prefers-reduced-motion: no-preference); nothing extra needed here.
  void prefersReducedMotion;
  return new Deck(el, opts);
}
