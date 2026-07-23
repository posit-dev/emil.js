# @emiljs/react

The official [emil.js](../../README.md) React renderer. React is a **renderer**, not the core runtime (DESIGN 5.5): it targets the same HTML contract as the vanilla `@emiljs/core` emitter and is provably behavior-compatible with it via the shared `@emiljs/contract` conformance oracle. It exists to get incremental DOM reconciliation on live edits, and is the host for the direct-manipulation editor.

## Usage

```tsx
import { Deck } from '@emiljs/react';

// From Markdown source...
<Deck source={markdown} mode="deck" />

// ...or a pre-parsed Deck (from @emiljs/core.parse)
<Deck source={deck} />
```

`react` and `react-dom` are peer dependencies. The renderer reuses `@emiljs/core`'s parser and Markdown rendering; only the structural DOM emission is React-native, so the two renderers cannot drift.

## Parity

The package's load-bearing guarantee is DOM parity with the vanilla emitter. `test/conformance.test.tsx` server-renders `<Deck>` and runs it through the shared `@emiljs/contract` conformance oracle: for every fixture in every mode, the React DOM equals the vanilla DOM under the contract normalizer.

## Deck mode

`<Deck mode="deck">` upgrades the container to an interactive deck, driving the **same** navigation state machine and DOM helpers as `@emiljs/runtime` (no reimplementation). `useEmilDeck()` exposes the current index/step/total and the nav controls to descendants:

```tsx
function Controls() {
  const { index, total, next, prev } = useEmilDeck();
  return <button onClick={next} disabled={index === total - 1}>Next</button>;
}
```

`scroll`/`print` modes stay the static artifact. Keyboard nav uses `KeyboardEvent.key` (layout-safe), transitions are gated behind `prefers-reduced-motion`, autoplay is pausable (WCAG 2.2.2), and unmounting restores the byte-exact static DOM.

## Status

- **M4.a (done):** static render parity + SSR/SSG (server render to the static artifact).
- **M4.b (done):** deck-mode behavior + a11y parity (`useEmilDeck`, nav/fragments/transitions/timed) via logic shared with `@emiljs/runtime`.
- **M4.c:** live-edit reconciliation (`onChange`, single-slide subtree reconcile).
