---
'@emiljs/react': minor
---

Stage 4 (M4.c): live-edit reconciliation for `@emiljs/react`, completing the stage.

- The deck is held as state seeded from `source` and re-seeded only when the `source` prop identity changes, so in-component edits are not clobbered.
- `editSlide(index, source)` (exposed via `useEmilDeck()`) applies a structural update: a new `slides` array in which only the edited slide is a new object. Because `Slide` is memoized, unchanged slides keep referential identity and React reconciles **only the edited slide's subtree** in place, with no sibling remount.
- `onChange` surfaces the updated `Deck`, which round-trips through `@emiljs/core.serialize` (feeds the Stage 7 editor's write-back path).
- `<Deck>` accepts `children`, rendered inside the deck context but outside the `.emiljs` contract container, so editor UI can consume `useEmilDeck()` without polluting the emitted DOM.
