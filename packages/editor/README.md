# @emiljs/editor

The direct-manipulation WYSIWYG layer above [`@emiljs/react`](../react/README.md) (DESIGN 5.8, ROADMAP Stage 7): selection, property edits, drag/resize, and in-place text editing, all writing back through `@emiljs/core.parse`/`serialize` to clean `.md` diffs — never regex patching.

## Usage

Mount as `children` of `<Deck>` so the editor UI sits inside the deck context (and can call `useEmilDeck()`) but outside the emitted `.emiljs` contract container:

```tsx
import { Deck } from '@emiljs/react';
import { SlidePropertyEditor } from '@emiljs/editor';

<Deck source={markdown} onChange={(deck) => save(serialize(deck))}>
  <SlidePropertyEditor />
</Deck>;
```

`<SlidePropertyEditor>` selects a slide by its stable `s{n}` id and edits its `class`/`variant`/`background` via `@emiljs/react`'s `editSlideConfig`, which re-resolves the whole deck through `serialize`/`parse` rather than duplicating the cascade logic.

## Status (Stage 7)

- **M7.a — slide-level selection + property edits (in progress):** `SlidePropertyEditor` covers `class`/`variant`/`background` at slide granularity. Element-level selection is deferred to M7.c, pending a contract-level element anchor scheme.
- **M7.c — in-place text editing:** not started; blocked on the element anchor scheme (contract + core).
- **M7.b — drag/resize:** not started; blocked on an authorable canvas-unit position/size model (contract + core + themes).

See `implementation/packages/editor.md` and `implementation/ROADMAP.md` §Stage 7 for the full milestone plan.
