/**
 * The React-idiomatic deck-mode controller. It is the declarative parallel to
 * `@emiljs/runtime`'s imperative `Deck` class: it drives the *same* shared
 * navigation state machine (`navGo`/`navNext`/… from `@emiljs/runtime`) and
 * applies deck-mode DOM with the *same* helpers (`injectStyle`,
 * `applyStep`, `activateMedia`, …), so behavior cannot drift (DESIGN
 * 5.5). React owns the container element; the slide bodies are injected HTML, so
 * steps/media are applied imperatively over a ref, exactly as the vanilla
 * runtime does.
 *
 * On teardown it restores the exact static artifact (data-mode, live region,
 * injected stylesheet, current markers, revealed steps), which also makes
 * it correct under React StrictMode's mount→unmount→mount double-invoke.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RefObject } from 'react';
import {
  activateMedia,
  AutoTimer,
  CURRENT_ATTR,
  DEFAULT_BINDINGS,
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
  prefersReducedMotion,
  resolveKey,
  runExtensions,
  clearSteps,
  RUNTIME_STYLE_ID,
  StepController,
  stepCount,
  TRANSITION_ATTR,
  INITIAL_NAV,
  type NavConfig,
  type DeckEvent,
  type DeckEventPayload,
  type EmilDeck,
  type Handler,
  type NavState,
  type Presenter,
  type RuntimeOptions,
  type StepBehavior,
  type StepCause,
  type StepDirection,
  type StepsApi,
  videoClips,
} from '@emiljs/runtime';

export interface DeckController {
  state: NavState;
  total: number;
  /** Steps on the current slide. */
  steps: number;
  /**
   * Behaviors that run on steps (`define`, `rescan`, `claim`, `idle`), the same
   * API the vanilla deck has as `deck.steps`. Named differently here only
   * because `steps` is already the count.
   */
  stepsApi: StepsApi;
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

  // Deck events for extensions' runtime halves (see the effect before `return`).
  const handlersRef = useRef(new Map<DeckEvent, Set<Handler>>());
  const emitEvent = (event: DeckEvent, payload: DeckEventPayload): void => {
    for (const cb of handlersRef.current.get(event) ?? []) cb(payload);
  };

  // The step controller (behaviors, cancellation) lives in a ref: it is created
  // in a layout effect below, once the container exists, and every behavior
  // and claim registered before then is replayed onto it.
  const controllerRef = useRef<StepController | null>(null);
  const behaviorsRef = useRef<StepBehavior[]>([]);
  const claimsRef = useRef(new Map<HTMLElement, number | null>());
  const bootingRef = useRef(false);
  const jumpRef = useRef(false);
  const prevNavRef = useRef<NavState | null>(null);

  const loop = opts.loop ?? false;
  const mediaDistance = Math.max(0, opts.mediaDistance ?? 1);
  const instant = opts.instant ?? false;
  const transition = instant ? false : (opts.transition ?? 'fade');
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
        if (!s) return 0;
        return controllerRef.current
          ? controllerRef.current.count(s)
          : stepCount(s);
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
    (i: number) => {
      jumpRef.current = true;
      apply((s, c) => navGo(s, c, i));
    },
    [apply],
  );
  const goToStep = useCallback(
    (i: number, step: number) => {
      jumpRef.current = true;
      apply((s, c) => navGoToStep(s, c, i, step));
    },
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
        clearSteps(slide);
      });
      root.removeAttribute(TRANSITION_ATTR);
      if (originalMode === null) root.removeAttribute('data-mode');
      else root.setAttribute('data-mode', originalMode);
      if (live) live.textContent = originalLive;
      if (createdStyle) doc.getElementById(RUNTIME_STYLE_ID)?.remove();
    };
  }, [rootRef, enabled, transition, total, presenterEnabled]);

  // The step controller. Declared before the effect below, so on mount it
  // exists when the first state is reflected. The plan changed under the current
  // slide (a claim, a rescan, a late define): clamp the step to the new count
  // and hand React a new state object, so the reflect effect applies again.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;
    bootingRef.current = true;
    const controller = new StepController({
      root,
      reducedMotion: () => instant || prefersReducedMotion(),
      behaviors: [videoClips],
      refresh: () => {
        if (bootingRef.current) return;
        setState((s) => {
          const slide = getSlides(root)[s.index];
          const count = slide ? controller.count(slide) : 0;
          return { index: s.index, step: Math.min(s.step, count) };
        });
      },
    });
    controllerRef.current = controller;
    for (const behavior of behaviorsRef.current)
      controller.api.define(behavior);
    for (const [el, count] of claimsRef.current)
      controller.api.claim(el, count);
    bootingRef.current = false;
    prevNavRef.current = null;
    return () => {
      controller.destroy();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [rootRef, enabled, instant]);

  // Reflect the current nav state into the DOM (current slide, step,
  // media horizon, live-region announcement) — the analog of Deck.render().
  // The step controller does the stepping, and is told why the state moved:
  // one press on the same slide is a `step`, an explicit jump a `jump`, any
  // other move to a slide an `enter`, and the first reflection a `restore`.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return;
    const controller = controllerRef.current;
    const slides = getSlides(root);
    slides.forEach((slide, i) => {
      if (i === state.index) slide.setAttribute(CURRENT_ATTR, '');
      else {
        slide.removeAttribute(CURRENT_ATTR);
        if (controller) controller.leave(slide);
        else clearSteps(slide);
      }
    });
    const cur = slides[state.index];
    if (cur && controller) {
      const prev = prevNavRef.current;
      const jumped = jumpRef.current;
      jumpRef.current = false;
      let cause: StepCause = 'restore';
      let direction: StepDirection = 'none';
      if (prev) {
        const sameSlide = prev.index === state.index;
        const delta = sameSlide
          ? state.step - prev.step
          : state.index - prev.index;
        direction = delta > 0 ? 'forward' : delta < 0 ? 'backward' : 'none';
        cause = jumped
          ? 'jump'
          : sameSlide
            ? Math.abs(delta) === 1
              ? 'step'
              : delta === 0
                ? 'enter'
                : 'jump'
            : 'enter';
      }
      prevNavRef.current = state;
      controller.commit(cur, state.step, { cause, direction });
      // The deck events extensions listen to (`ready` for the first reflection),
      // the same names and payload fields as the vanilla deck.
      emitEvent(
        !prev
          ? 'ready'
          : prev.index !== state.index
            ? 'slidechange'
            : 'stepchange',
        {
          index: state.index,
          total,
          step: state.step,
          steps: controller.count(cur),
          from: prev ? (prev.index === state.index ? prev.step : 0) : undefined,
          direction,
          cause,
        },
      );
    }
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

  // A stable object that forwards to the live controller and remembers what it
  // was given, so a behavior defined before the container mounts (or across a
  // StrictMode remount) is not lost.
  const stepsApi = useMemo<StepsApi>(
    () => ({
      define(behavior) {
        behaviorsRef.current.push(behavior);
        controllerRef.current?.api.define(behavior);
      },
      rescan(slide) {
        controllerRef.current?.api.rescan(slide);
      },
      claim(el, count) {
        claimsRef.current.set(el, count);
        controllerRef.current?.api.claim(el, count);
      },
      idle() {
        return controllerRef.current?.api.idle() ?? Promise.resolve();
      },
    }),
    [],
  );

  // The runtime halves of the deck's extensions (`opts.extensions`), run once
  // on a deck-shaped adapter over this controller: the same `steps`, `go`, events
  // and cleanup contract as the vanilla `enhance`.
  // Keyed by the extension names, not the array identity, so an inline
  // `extensions: [...]` (a new array each render) or a changing slide count does
  // not tear the extensions down and re-run them; the latest values are read
  // through refs.
  const extensions = opts.extensions;
  const extensionsRef = useRef(extensions);
  extensionsRef.current = extensions;
  const totalRef = useRef(total);
  totalRef.current = total;
  const extensionsKey = extensions?.map((e) => e.name).join('\u0000') ?? '';
  useEffect(() => {
    const list = extensionsRef.current;
    if (!enabled || !list || list.length === 0) return;
    const deckLike: EmilDeck = {
      destroy() {},
      go,
      next,
      prev,
      nextStep,
      prevStep,
      openPresenter: showPresenter,
      closePresenter: () => presenterRef.current?.close(),
      get index() {
        return stateRef.current.index;
      },
      get total() {
        return totalRef.current;
      },
      steps: stepsApi,
      on(event, cb) {
        const set = handlersRef.current.get(event) ?? new Set();
        set.add(cb);
        handlersRef.current.set(event, set);
      },
      off(event, cb) {
        handlersRef.current.get(event)?.delete(cb);
      },
    };
    runExtensions(deckLike, list);
    return () => {
      emitEvent('destroy', {
        index: stateRef.current.index,
        total: totalRef.current,
        step: stateRef.current.step,
        steps: 0,
      });
      handlersRef.current.clear();
    };
  }, [enabled, extensionsKey, stepsApi]);

  return {
    state,
    total,
    steps,
    stepsApi,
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
