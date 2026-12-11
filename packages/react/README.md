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

## CSS

`<Deck>` auto-injects the same always-loaded layer `@emiljs/cli` does (`base.css`, then `@emiljs/themes`'s shared rules + default token values, then its bundled class vocabulary unless the deck's frontmatter sets `vocabulary: false`, issue #74): a client-side effect upserts one `<style id="emiljs-theme-css">` tag in `document.head` on mount, shared across every mounted `<Deck>` on the page. This only runs client-side — `renderToStaticMarkup` never emits it, so the static contract DOM stays byte-identical to the vanilla emitter's (the conformance oracle's load-bearing guarantee).

A `theme:` naming a bundled theme (`dark`, `editorial`, `solarized-dark`, `solarized-light`, `nord`, `catppuccin-latte`, `catppuccin-mocha`; `default` is already in the layer) is applied too: its CSS is embedded at build time and appended after the always-loaded layer in the order listed, last wins, so choosing a theme in the editor's Global style panel restyles the canvas straight away and changing it swaps the layer. A local `.css` path or an npm package specifier is still the consumer's own concern: resolving one needs a filesystem or module read the CLI does at build time in Node, which a browser bundle can't do, so `<Deck>` skips those names. Bring your own bundler and import the resolved theme CSS after the always-loaded layer, same cascade position the CLI uses.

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

In deck mode a `.panel-tabset` (contract A40) gets the same clickable tab bar the vanilla runtime builds, via `@emiljs/runtime`'s `enhanceTabsets` run on each slide's surface. `<Slide tabs={false}>` leaves it static, which is what `<Deck>` does outside deck mode; a slide whose source changes goes back to its first tab.

## Live edits

Editing one slide reconciles only that slide's subtree (siblings are not remounted), because the edit is a structural update that keeps unchanged slides referentially stable across the memoized `Slide` boundary. `editSlide` is exposed on the context; `onChange` surfaces the updated `Deck`, which round-trips through `@emiljs/core.serialize`:

```tsx
function Editor() {
  const { index, editSlide } = useEmilDeck();
  return <textarea onChange={(e) => editSlide(index, e.target.value)} />;
}

<Deck source={md} onChange={(deck) => save(serialize(deck))}>
  <Editor />
</Deck>;
```

Descendants passed as `children` render inside the deck context but outside the `.emiljs` contract container, so editor UI never pollutes the emitted DOM.

`editSlideConfig(index, patch)` writes a per-slide property (`class`/`variant`/`background`/`style`) instead of the body: it merges `patch` into the slide's authored frontmatter (a key set to `undefined` removes it) and re-resolves the whole deck through `serialize`/`parse`, so the cascade (normalization, `defaults` merge) re-runs exactly as a fresh parse would:

```tsx
function ClassEditor() {
  const { index, editSlideConfig } = useEmilDeck();
  return (
    <input onBlur={(e) => editSlideConfig(index, { class: e.target.value })} />
  );
}
```

This is the seam `@emiljs/editor`'s slide-level property editing (Stage 7, M7.a) writes back through.

## Status

- **M4.a (done):** static render parity + SSR/SSG (server render to the static artifact).
- **M4.b (done):** deck-mode behavior + a11y parity (`useEmilDeck`, nav/steps/transitions/timed) via logic shared with `@emiljs/runtime`.
- **M4.c (done):** live-edit reconciliation (`onChange`, single-slide subtree reconcile via `editSlide`).

Stage 4 is complete. The direct-manipulation editor (Stage 7) builds on this renderer, currently via `editSlide` (body) and `editSlideConfig` (per-slide properties).
