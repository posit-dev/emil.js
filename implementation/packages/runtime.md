# `@emiljs/runtime`

The deck-mode JavaScript enhancement layer. It is vanilla and framework-agnostic (DESIGN 5.5), and it is **pure progressive enhancement**: it enhances a DOM that `@emiljs/core` already emitted, and disabling it returns exactly the Stage 0 static artifact (DESIGN 5.2). Nothing here is load-bearing for rendering, navigation-by-scroll, or print.

**Design basis:** DESIGN 5.2 (deck-mode structure, windowing, two loading distances), 5.4 (flat 1D nav), 5.10 (timed slides), 3 (`KeyboardEvent.key`), 1 (a11y wedge).

**Depends on:** `@emiljs/contract` (types), `@emiljs/core` (build-time types only). **Depended on by:** `@emiljs/cli` (bundles it), `@emiljs/react` (behavior parity target), `quarto-emiljs` (bundles it).

## 1. Responsibilities

Deck-mode behaviors, each a small isolated module with a back-reference to the deck (the controller/DI pattern from reveal, RESEARCH; chosen for testability, not to copy reveal's contract):
- **Windowing runtime:** one container, a windowed set of mounted slides, current ± 1 minimum (DESIGN 5.2).
- **Index-based navigation:** arrows advance the index; the window slides with it (DESIGN 5.2, 5.4 flat 1D).
- **Two loading distances:** slide-mounting window vs. heavy-media horizon, decoupled (DESIGN 5.2).
- **Fragments stepping:** step through a slide's reveals in deck mode; visible by default otherwise (DESIGN 5.2).
- **Transitions:** the appear/disappear step between outgoing and incoming slide (DESIGN 4), gated by `prefers-reduced-motion`.
- **Keyboard nav** on `KeyboardEvent.key`, layout/locale-safe (DESIGN 3, fixing reveal's `keyCode`).
- **Timed / auto-advance** with a11y controls (DESIGN 5.10).
- **Presenter view** (`presenter.ts`, done; sub-module, candidate for extraction, DESIGN 5.9): `S` opens a same-origin popup the runtime writes itself (no message channel, so it works from `file://`), with the current slide, a fragment-aware preview of what the next click shows, the slide's speaker notes (SPEC A42), an elapsed timer and a slide overview. Framework-neutral over a `PresenterHost`, so `@emiljs/react` uses the same module.

## 2. Public API

```ts
export interface EmilDeck {
  mount(root: HTMLElement): void;   // upgrade a static .emiljs container to deck mode
  destroy(): void;                  // revert to the static artifact
  go(index: number): void;
  next(): void; prev(): void;
  nextStep(): void; prevStep(): void;  // fragment-aware
  readonly index: number;
  readonly total: number;
  on(event: DeckEvent, cb: Handler): void;  // ready, slidechange, stepchange, ...
}
export function enhance(root?: HTMLElement, opts?: RuntimeOptions): EmilDeck;

export interface RuntimeOptions {
  viewDistance?: number;      // window floor is current ±1; this widens it (DESIGN 5.2)
  mediaDistance?: number;     // heavy-media horizon, independent (DESIGN 5.2)
  transition?: TransitionName | false;
  autoplay?: Duration | false;  // DESIGN 5.10
  loop?: boolean;
}
```

`enhance()` is the entire entry point: it reads the static DOM, switches `data-mode` to `deck`, and takes over. Calling `destroy()` restores `data-mode="scroll"`. This is the structural guarantee that the runtime is non-load-bearing (DESIGN 5.2).

## 3. Windowing runtime (DESIGN 5.2)

- The deck is one container with slide `div`s as children; at any moment a window around the current index is mounted/active.
- **Invariant (floor, not cap):** always at least prev, current, next mounted. `viewDistance` widens it; it never drops below ±1.
- Navigation is index-based: arrow advances index, new current appears, old disappears, window slides.
- The scroll baseline and print path still hold every slide, so windowing never removes anything from the static artifact or export (DESIGN 5.2).

**Two decoupled horizons:**
- *Slide-mounting window* (cheap structure): mount for correct measurement + transitions.
- *Heavy-media horizon* (tighter): fetch images/video/embeds only within N steps of current (lazy `loading`/`decoding`, deferred `src`/`srcset` swap, a small preload queue ahead of the cursor, release behind). Independent knob from the mounting window.

## 4. Keyboard, transitions, timed

- **Keyboard:** map on `event.key` (`ArrowRight`, `ArrowLeft`, `PageDown`, `Space`, `Home`, `End`, `f`, `Escape`, etc.). No `keyCode` anywhere (the explicit reveal fix, DESIGN 3). Bindings are data-driven so they can be localized/remapped.
- **Transitions:** run between outgoing/incoming current slide; wrapped so `@media (prefers-reduced-motion: reduce)` and the JS `matchMedia` equivalent both disable them (DESIGN 1). Default set kept small (fade/slide); more is opt-in (DESIGN 5.9).
- **Timed (DESIGN 5.10):** drives the same index nav on a timer; document-wide `autoplay` default, per-slide override/opt-out via the frontmatter cascade. **Ships with pause/stop controls by default** (keyboard + visible UI), honors reduced-motion, never traps focus, and manual nav always overrides the timer (WCAG 2.2.2). This is non-negotiable: auto-advance is the incumbents' known a11y weak spot (RESEARCH).

## 5. Core-surface stance (DESIGN 5.9)

Everything here is a candidate to become an extension. Modules are built with isolated entry points (windowing, keyboard, fragments, transitions, timed, presenter) so bundle analysis at end of Stage 1 can tell the core/extension line honestly. Presenter view and timed mode are the first extraction candidates. The windowing runtime + keyboard + fragments are the likely irreducible deck-mode core.

## 6. Milestones

### M1.a — Windowing + index nav
- [ ] `enhance`/`destroy`; upgrade static DOM to deck mode and revert cleanly.
- [ ] Windowing with the current ±1 floor and configurable `viewDistance`.
- **Acceptance:** `destroy()` yields DOM byte-equal to the pre-`enhance` static artifact; navigating any direction has prev/current/next already mounted.

### M1.b — Keyboard + fragments
- [ ] `event.key` bindings; fragment-aware `nextStep`/`prevStep`.
- **Acceptance:** nav works on a simulated non-US (e.g. AZERTY) layout; fragments step in deck mode and are fully visible with JS disabled.

### M1.c — Transitions + reduced-motion
- [ ] Default transition set; reduced-motion gating in both CSS and JS.
- **Acceptance:** with `prefers-reduced-motion: reduce`, no transition animation fires and navigation is instant.

### M1.d — Media horizon
- [ ] Independent heavy-media loading distance.
- **Acceptance:** on a media-heavy deck, initial load fetches only media within the horizon; navigation guarantee (prev/current/next ready) still holds.

### M1.e — Timed mode
- [ ] Autoplay + loop; pause/stop controls (keyboard + UI); focus + reduced-motion behavior.
- **Acceptance:** WCAG 2.2.2 checklist passes; manual nav overrides the timer; the static path (runtime absent) ignores autoplay and stays a readable static artifact.

## 7. Testing

- Behavior parity: the same fixture-driven behavior tests `@emiljs/react` must also pass (DESIGN 5.5), so nav/step/timed semantics are defined once.
- A11y: keyboard-on-non-US-layout, reduced-motion, and timed-mode WCAG checks are required CI checks.
- The "non-load-bearing" property (destroy == static artifact) is an explicit regression test.

## 8. Open questions

- Presenter view: in this package or its own package (DESIGN 5.9). Built as an isolated module here; extract if bundle data or ecosystem fit argues for it.
- `:target`-based CSS-native deep linking (DESIGN 5.2 follow-up): whether the runtime should sync the index to `:target`/hash for shareable deep links; prototype in M1.a.
