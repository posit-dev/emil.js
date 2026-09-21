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

`<BlockTextEditor>` renders one text field per top-level block anchor (contract SPEC A12, `data-emiljs-anchor`) in a slide, and writes an edit back by splicing the block's source line range and handing the result to `@emiljs/react`'s `editSlide` (the same body write-back M4.c already provides):

```tsx
<Deck source={markdown} onChange={(deck) => save(serialize(deck))}>
  <BlockTextEditor />
</Deck>;
```

## Status (Stage 7)

- **M7.a — slide-level selection + property edits (done):** `SlidePropertyEditor` covers `class`/`variant`/`background` at slide granularity.
- **Prereq A — element anchor scheme (done):** contract SPEC A12 (`data-emiljs-anchor`), `@emiljs/core.blockAnchors`.
- **M7.c — in-place text editing (done):** `BlockTextEditor`, at block granularity via the Prereq A anchor scheme.
- **M7.b — drag/resize:** not started; blocked on an authorable canvas-unit position/size model (contract + core + themes, Prereq B).

See `implementation/packages/editor.md` and `implementation/ROADMAP.md` §Stage 7 for the full milestone plan.
