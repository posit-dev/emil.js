/**
 * The React-idiomatic deck-mode controller. It is the declarative parallel to
 * `@emiljs/runtime`'s imperative `Deck` class: it drives the *same* shared
 * navigation state machine (`navGo`/`navNext`/… from `@emiljs/runtime`) and
 * applies deck-mode DOM with the *same* helpers (`injectStyle`,
 * `applyFragmentStep`, `activateMedia`, …), so behavior cannot drift (DESIGN
 * 5.5). React owns the container element; the slide bodies are injected HTML, so
 * fragments/media are applied imperatively over a ref, exactly as the vanilla
 * runtime does.
 *
 * On teardown it restores the exact static artifact (data-mode, live region,
 * injected stylesheet, current markers, revealed fragments), which also makes
 * it correct under React StrictMode's mount→unmount→mount double-invoke.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { RefObject } from 'react';
import {
  activateMedia,
  applyFragmentStep,
  AutoTimer,
  CURRENT_ATTR,
  DEFAULT_BINDINGS,
  fragmentCount,
  getLiveRegion,
  getSlides,
  injectStyle,
  mediaHorizon,
  navGo,
  navGoToStep,
  navNext,
  navNextStep,
  navPrev,
  navPrevStep,
  openPresenter,
  resolveKey,
  revealAllFragments,
  RUNTIME_STYLE_ID,
  TRANSITION_ATTR,
  INITIAL_NAV,
  type NavConfig,
  type NavState,
  type Presenter,
  type RuntimeOptions,
} from '@emiljs/runtime';

export interface DeckController {
  state: NavState;
  total: number;
  steps: number;
  go(index: number): void;
  goToStep(index: number, step: number): void;
  next(): void;
  prev(): void;
  nextStep(): void;
  prevStep(): void;
  /** Whether autoplay is configured (drives rendering the pause control). */
  autoplayActive: boolean;
  paused: boolean;
  toggleAutoplay(): void;
  /** Open the presenter view (speaker notes, next-slide preview, timer), or bring it forward. */
  openPresenter(): void;
}

export function useDeckController(
  rootRef: RefObject<HTMLElement | null>,
  total: number,
  enabled: boolean,
  opts: RuntimeOptions,
): DeckController {
  const [state, setState] = useState<NavState>(INITIAL_NAV);
  const [paused, setPaused] = useState(false);

  const loop = opts.loop ?? false;
  const mediaDistance = Math.max(0, opts.mediaDistance ?? 1);
  const transition = opts.transition ?? 'fade';
  const autoplayMs =
    typeof opts.autoplay === 'number' && opts.autoplay > 0 ? opts.autoplay : 0;

  const navConfig = useCallback((): NavConfig => {
    const root = rootRef.current;
    const slides = root ? getSlides(root) : [];
    return {
      total,
      loop,
      stepsAt: (i) => {
        const s = slides[i];
        return s ? fragmentCount(s) : 0;
      },
      skip: (i) => slides[i]?.hasAttribute('data-emiljs-hidden') ?? false,
    };
  }, [rootRef, total, loop]);

  const apply = useCallback(
    (producer: (s: NavState, c: NavConfig) => NavState) =>
      setState((s) => producer(s, navConfig())),
    [navConfig],
  );

  const go = useCallback(
    (i: number) => apply((s, c) => navGo(s, c, i)),
    [apply],
  );
  const goToStep = useCallback(
    (i: number, step: number) => apply((s, c) => navGoToStep(s, c, i, step)),
    [apply],
  );
  const next = useCallback(() => apply(navNext), [apply]);
  const prev = useCallback(() => apply(navPrev), [apply]);
  const nextStep = useCallback(() => apply(navNextStep), [apply]);
  const prevStep = useCallback(() => apply(navPrevStep), [apply]);

  // Latest nav actions in a ref so the setup/keyboard effect never re-subscribes.
  const actionsRef = useRef({ go, next, prev, nextStep, prevStep });
  actionsRef.current = { go, next, prev, nextStep, prevStep };

  const timerRef = useRef<AutoTimer | null>(null);

  // The presenter view reads the latest nav state through a ref, so the popup
  // (a window outside React) always sees the current position.
  const stateRef = useRef(state);
  stateRef.current = state;
  const presenterRef = useRef<Presenter | null>(null);
  const presenterEnabled = opts.presenter ?? true;
  const showPresenter = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    if (presenterRef.current?.isOpen) {
      presenterRef.current.focus();
      return;
    }
    presenterRef.current = openPresenter(
      {
        root,
        state: () => stateRef.current,
        config: navConfig,
        actions: {
          go: (i) => actionsRef.current.go(i),
          next: () => actionsRef.current.next(),
          prev: () => actionsRef.current.prev(),
          nextStep: () => actionsRef.current.nextStep(),
          prevStep: () => actionsRef.current.prevStep(),
        },
      },
      { onClose: () => (presenterRef.current = null) },
    );
  }, [rootRef, navConfig]);
  const presenterKeyRef = useRef(showPresenter);
  presenterKeyRef.current = showPresenter;

  // Setup + teardown: upgrade to deck mode, listen for keys; restore the static
  // artifact on cleanup (byte-for-byte, so StrictMode re-mount is safe).
  useEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;
    const doc = root.ownerDocument;
    const originalMode = root.getAttribute('data-mode');
    const createdStyle = !doc.getElementById(RUNTIME_STYLE_ID);
    const live = getLiveRegion(root);
    const originalLive = live?.textContent ?? '';

    injectStyle(doc);
    root.setAttribute('data-mode', 'deck');
    if (transition) root.setAttribute(TRANSITION_ATTR, transition);

    const onKey = (e: KeyboardEvent) => {
      const action = resolveKey(e, DEFAULT_BINDINGS);
      if (!action) return;
      e.preventDefault();
      const a = actionsRef.current;
      switch (action) {
        case 'next':
          a.next();
          break;
        case 'prev':
          a.prev();
          break;
        case 'nextStep':
          a.nextStep();
          break;
        case 'prevStep':
          a.prevStep();
          break;
        case 'first':
          a.go(0);
          break;
        case 'last':
          a.go(total - 1);
          break;
        case 'presenter':
          if (presenterEnabled) presenterKeyRef.current();
          break;
      }
    };
    root.addEventListener('keydown', onKey);

    return () => {
      root.removeEventListener('keydown', onKey);
      presenterRef.current?.close();
      // Restore the static default (SPEC A22): the first slide carries
      // `data-emiljs-current`, not no slide at all.
      getSlides(root).forEach((slide, i) => {
        if (i === 0) slide.setAttribute(CURRENT_ATTR, '');
        else slide.removeAttribute(CURRENT_ATTR);
        revealAllFragments(slide);
      });
      root.removeAttribute(TRANSITION_ATTR);
      if (originalMode === null) root.removeAttribute('data-mode');
      else root.setAttribute('data-mode', originalMode);
      if (live) live.textContent = originalLive;
      if (createdStyle) doc.getElementById(RUNTIME_STYLE_ID)?.remove();
    };
  }, [rootRef, enabled, transition, total, presenterEnabled]);

  // Reflect the current nav state into the DOM (current slide, fragment step,
  // media horizon, live-region announcement) — the analog of Deck.render().
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;
    const slides = getSlides(root);
    slides.forEach((slide, i) => {
      if (i === state.index) slide.setAttribute(CURRENT_ATTR, '');
      else {
        slide.removeAttribute(CURRENT_ATTR);
        revealAllFragments(slide);
      }
    });
    const cur = slides[state.index];
    if (cur) applyFragmentStep(cur, state.step);
    for (const i of mediaHorizon(state.index, total, mediaDistance)) {
      const s = slides[i];
      if (s) activateMedia(s);
    }
    const live = getLiveRegion(root);
    if (live) live.textContent = `Slide ${state.index + 1} of ${total}`;
    presenterRef.current?.update();
  }, [rootRef, enabled, state, total, mediaDistance]);

  // Autoplay (WCAG 2.2.2: pausable). The timer restarts on any state change
  // below, so manual navigation always overrides the auto-advance cadence.
  useEffect(() => {
    if (!enabled || !autoplayMs || paused) return;
    const timer = new AutoTimer(autoplayMs, () =>
      actionsRef.current.nextStep(),
    );
    timerRef.current = timer;
    timer.start();
    return () => {
      timer.stop();
      timerRef.current = null;
    };
  }, [enabled, autoplayMs, paused]);

  useEffect(() => {
    timerRef.current?.reset();
  }, [state]);

  const toggleAutoplay = useCallback(() => setPaused((p) => !p), []);

  const steps = navConfig().stepsAt(state.index);

  return {
    state,
    total,
    steps,
    go,
    goToStep,
    next,
    prev,
    nextStep,
    prevStep,
    autoplayActive: autoplayMs > 0,
    paused,
    toggleAutoplay,
    openPresenter: showPresenter,
  };
}
