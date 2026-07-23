# `@emiljs/react`

The official React renderer. React is **not** the core runtime (DESIGN 5.5); this is a renderer that targets the same HTML contract as the vanilla core, mirroring reveal's vanilla-core-plus-React-renderer split (RESEARCH). It exists to serve the React-based Quarto collaborative-writer / fast-preview infrastructure, which needs incremental DOM reconciliation on live edits rather than page reloads (DESIGN 5.5), and it is the natural host for the direct-manipulation editor (DESIGN 5.8).

**Design basis:** DESIGN 5.5 (agnostic core + official React renderer), 5.1 (one contract, multiple front-ends), 5.8 (editor host), 1 (a11y parity).

**Depends on:** `@emiljs/contract` (fixtures, types), `@emiljs/core` (shared parser + structure), `@emiljs/runtime` (behavior parity target), `@emiljs/themes` (token resolution). **Depended on by:** `@emiljs/editor`; consumed by `quarto-emiljs` for live preview.

## 1. Responsibilities

1. Render a parsed `Deck` (from `@emiljs/core`) to the **identical contract DOM** the vanilla emitter produces (DESIGN 5.5), so both renderers are interchangeable onto the contract.
2. Own the DOM and get reconciliation on live edits for free (the reason a React *renderer* exists, DESIGN 5.5): editing a slide re-reconciles rather than reloading.
3. Reproduce `@emiljs/runtime` deck-mode behavior (nav, fragments, transitions, timed) with a11y parity, so a React-hosted deck behaves identically to a vanilla one.

## 2. Public API

```tsx
export function Deck({ source, mode, options, onChange }: DeckProps): JSX.Element;
export function useEmilDeck(): EmilDeckContext;  // index, total, nav, current step
// Lower-level, for the editor (DESIGN 5.8):
export function Slide({ slide }: { slide: Slide }): JSX.Element;
```

`source` is Markdown (parsed via `@emiljs/core.parse`) or a pre-parsed `Deck`. `onChange` surfaces write-back edits (feeds the editor, which re-serializes through `@emiljs/core.serialize`, DESIGN 5.8).

## 3. The parity constraint (DESIGN 5.5)

The accepted cost of DESIGN 5.5 is two renderers that must stay behavior- and a11y-compatible. This package does not get to invent DOM or behavior:
- **DOM parity:** the React output must match the vanilla emitter against the shared `@emiljs/contract` fixtures (byte-comparable modulo framework-inert attributes). This is the single most important test in the package.
- **Behavior parity:** nav/step/timed semantics come from the same fixture-driven behavior tests `@emiljs/runtime` passes.
- **A11y parity:** the same axe-core + keyboard + reduced-motion checks.
- React uses the shared parser (`@emiljs/core`), not a reimplementation, avoiding the drift reveal's React `Markdown` component has (it reimplements marked, RESEARCH). Only *emission* is React-native; *parsing* is shared.

## 4. Milestones (Stage 4)

### M4.a — Static render parity (done)
- [x] Render `Deck` to contract DOM; pass the `@emiljs/contract` fixture suite.
- **Acceptance (met):** for every shared fixture in every mode, React DOM == vanilla DOM under the contract normalizer (`packages/react/test/conformance.test.tsx`). Structural mapping is shared via `@emiljs/core/render.ts` (single source of truth); the normalizer canonicalizes `style` values so the string emitter and React's style-object serialization compare equal. SSR/SSG (react.md §6) is the same `renderToStaticMarkup` path.

### M4.b — Behavior parity (done)
- [x] Deck-mode nav, fragments, transitions, timed via React state; reduced-motion gating.
- **Acceptance (met):** the deck-mode behavior suite (`packages/react/test/behavior.test.tsx`) mirrors `@emiljs/runtime`'s `deck.test.ts` against the React deck and passes identically (nav/clamp/loop, `KeyboardEvent.key`, fragment stepping, media horizon, live-region announce). The **DOM-free `nav.ts` state machine** is extracted from `@emiljs/runtime` and driven by both renderers (§6 resolved); React reuses runtime's DOM helpers/stylesheet/timer rather than reimplementing them. Reduced motion stays CSS-gated (assertion on the injected stylesheet); teardown restores the byte-exact static artifact and holds under React StrictMode's mount→unmount→mount double-invoke.

### M4.c — Live-edit reconciliation (done)
- [x] `onChange`/re-render path; reconcile a single-slide edit without remount.
- **Acceptance (met):** `editSlide(index, source)` (via `useEmilDeck()`) applies a structural update — only the edited slide is a new object — so the memoized `Slide`s keep identity and React reconciles just that slide's subtree in place; `packages/react/test/reconcile.test.tsx` proves sibling DOM nodes (and sentinels stamped on them) survive an edit elsewhere. `onChange` surfaces a `Deck` whose `serialize` output re-parses identically (`serialize∘parse` idempotent). Editor UI mounts via the `children` slot (inside the deck context, outside the `.emiljs` container).

## 5. Testing

- Fixture parity (the shared oracle) is the required gate.
- Behavior + a11y parity suites shared with `@emiljs/runtime`.
- StrictMode/teardown correctness (reveal's React wrapper needed a deferred-teardown guard, RESEARCH: learn from it).

## 6. Open questions

- ~~How much deck-mode behavior to share as framework-neutral logic vs. reimplement in React idiom~~ **Resolved (M4.b):** the pure `{index, step}` state machine is extracted from `@emiljs/runtime` into a DOM-free `nav.ts` that both renderers drive; the vanilla `Deck` and React's `useDeckController` also share runtime's DOM helpers, stylesheet, and timer, so only the orchestration idiom (imperative class vs. React effects) differs.
- SSR/SSG story for React output (static-first still applies): the React renderer should be able to emit the same static artifact at build time, not only hydrate. Prototype in M4.a.
