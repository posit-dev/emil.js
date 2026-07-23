---
'@emiljs/react': minor
'@emiljs/runtime': minor
---

Stage 4 (M4.b): deck-mode behavior + a11y parity for `@emiljs/react`.

- `@emiljs/runtime`: extract the DOM-free navigation state machine (`go`/`next`/`prev`/`nextStep`/`prevStep` over `{index, step}`) into `nav.ts`; the vanilla `Deck` now delegates its transitions to it (behavior unchanged). Expose the shared behavior primitives (nav machine, `resolveKey`, `applyFragmentStep`/`fragmentCount`, `activateMedia`/`mediaHorizon`, `injectStyle`/`RUNTIME_CSS`, `AutoTimer`, DOM/attr helpers) so other renderers drive the same logic instead of reimplementing it.
- `@emiljs/react`: `mode="deck"` activates an interactive deck via `useDeckController` — the declarative parallel to the vanilla `Deck`, driving the same nav machine and DOM helpers over a container ref. Adds `useEmilDeck()` for descendant access to index/step/total and nav controls. Keyboard nav (`KeyboardEvent.key`), fragment stepping, media horizon, live-region announcements, pausable autoplay (WCAG 2.2.2), and CSS-gated reduced motion all match the runtime. `Slide` is memoized so navigation re-renders no slide subtree. Unmount restores the byte-exact static artifact and is verified under React StrictMode.
