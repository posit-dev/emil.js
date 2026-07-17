/**
 * The deck controller. `enhance()` upgrades a static `.emiljs` container to deck
 * mode and takes over; `destroy()` restores the exact Stage 0 static artifact
 * (DESIGN 5.2). Every mutation is tracked and reversed, so the runtime is
 * provably non-load-bearing.
 */
import { getLiveRegion, getSlides, prefersReducedMotion } from './dom.js';
import {
  applyFragmentStep,
  fragmentCount,
  revealAllFragments,
} from './fragments.js';
import { DEFAULT_BINDINGS, resolveKey } from './keyboard.js';
import { activateMedia, mediaHorizon } from './media.js';
import { injectStyle, RUNTIME_STYLE_ID } from './style.js';
import { AutoTimer } from './timed.js';
import type {
  DeckEvent,
  DeckEventPayload,
  EmilDeck,
  Handler,
  RuntimeOptions,
} from './types.js';
import { normalizeIndex } from './windowing.js';

const CURRENT_ATTR = 'data-emiljs-current';
const TRANSITION_ATTR = 'data-emiljs-transition';
const CONTROL_CLASS = 'emiljs-autoplay-toggle';

export class Deck implements EmilDeck {
  private readonly slides: HTMLElement[];
  private readonly live: HTMLElement | null;
  private readonly doc: Document;
  private readonly viewDistance: number;
  private readonly mediaDistance: number;
  private readonly loop: boolean;

  private idx = 0;
  private step = 0;
  private readonly handlers = new Map<DeckEvent, Set<Handler>>();

  // Captured for a byte-equal restore on destroy.
  private readonly originalMode: string | null;
  private readonly originalLive: string;
  private readonly createdStyle: boolean;

  private keydownListener: ((e: KeyboardEvent) => void) | null = null;
  private timer: AutoTimer | null = null;
  private control: HTMLButtonElement | null = null;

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

    this.originalMode = root.getAttribute('data-mode');
    this.originalLive = this.live?.textContent ?? '';
    this.createdStyle = !this.doc.getElementById(RUNTIME_STYLE_ID);

    injectStyle(this.doc);
    root.setAttribute('data-mode', 'deck');
    const transition = opts.transition ?? 'fade';
    if (transition) root.setAttribute(TRANSITION_ATTR, transition);

    this.attachKeyboard();
    this.render('ready');

    if (typeof opts.autoplay === 'number' && opts.autoplay > 0) {
      this.setupAutoplay(opts.autoplay);
    }
  }

  get index(): number {
    return this.idx;
  }

  get total(): number {
    return this.slides.length;
  }

  private steps(): number {
    const slide = this.slides[this.idx];
    return slide ? fragmentCount(slide) : 0;
  }

  go(index: number): void {
    const next = normalizeIndex(index, this.total, this.loop);
    if (next === this.idx) return;
    this.idx = next;
    this.step = 0;
    this.timer?.reset(); // manual nav overrides the timer
    this.render('slidechange');
  }

  next(): void {
    if (!this.loop && this.idx === this.total - 1) return;
    this.go(this.idx + 1);
  }

  prev(): void {
    if (!this.loop && this.idx === 0) return;
    this.go(this.idx - 1);
  }

  nextStep(): void {
    if (this.step < this.steps()) {
      this.step += 1;
      this.timer?.reset();
      this.applyStep('stepchange');
    } else {
      this.next();
    }
  }

  prevStep(): void {
    if (this.step > 0) {
      this.step -= 1;
      this.timer?.reset();
      this.applyStep('stepchange');
    } else if (this.loop || this.idx > 0) {
      this.go(this.idx - 1);
      // Land on the previous slide with all its fragments revealed.
      this.step = this.steps();
      this.applyStep('stepchange');
    }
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
    this.control?.remove();
    this.control = null;

    for (const slide of this.slides) {
      slide.removeAttribute(CURRENT_ATTR);
      revealAllFragments(slide);
    }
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
      if (i === this.idx) slide.setAttribute(CURRENT_ATTR, '');
      else {
        slide.removeAttribute(CURRENT_ATTR);
        revealAllFragments(slide);
      }
    });
    this.applyStep(null);
    this.loadMedia();
    this.announce();
    this.emit(event);
  }

  private applyStep(event: DeckEvent | null): void {
    const slide = this.slides[this.idx];
    if (slide) applyFragmentStep(slide, this.step);
    if (event) this.emit(event);
  }

  private loadMedia(): void {
    for (const i of mediaHorizon(this.idx, this.total, this.mediaDistance)) {
      const slide = this.slides[i];
      if (slide) activateMedia(slide);
    }
  }

  private announce(): void {
    if (this.live) {
      this.live.textContent = `Slide ${this.idx + 1} of ${this.total}`;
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
      index: this.idx,
      total: this.total,
      step: this.step,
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
