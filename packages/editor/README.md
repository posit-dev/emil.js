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

`<SlidePropertyEditor>` selects a slide by its stable `s{n}` id and edits its `class`/`variant`/`background` via `@emiljs/react`'s `editSlideConfig`, which re-resolves the whole deck through `serialize`/`parse` rather than duplicating the cascade logic. Its Variant dropdown lists the bundled starter set, and takes a `variants` prop for more (issue #552): `useLoadedVariants()` reads the variants the CSS loaded in the page styles (the bundled theme `<Deck>` injects, and any stylesheet the host loads), and follows a stylesheet being added or changed. `loadedVariants()` and `loadedCss()` are the one-shot forms.

`<BlockTextEditor>` renders one text field per top-level block anchor (contract SPEC A12, `data-emiljs-anchor`) in a slide, and writes an edit back by splicing the block's source line range and handing the result to `@emiljs/react`'s `editSlide` (the same body write-back M4.c already provides):

```tsx
<Deck source={markdown} onChange={(deck) => save(serialize(deck))}>
  <BlockTextEditor />
</Deck>;
```

`<DragResizeOverlay>` renders a drag handle and four corner resize handles over each block of a slide, in canvas units. Dragging moves a block, resizing a corner handle resizes it; both commit once, on pointer release, via `setPositionAttrs`, which wraps the block in a fenced div (issue #117) carrying `left`/`top`/`width`/`height` (contract SPEC A13, Prereq B) on its own opening fence line — rather than planting them inside the block's own content — and writes back through `editSlide`, never on every pointer move. An already-fenced block (from a previous drag or authored directly) is not re-wrapped; its wrapper's own attributes are patched in place instead:

```tsx
<Deck source={markdown} onChange={(deck) => save(serialize(deck))}>
  <DragResizeOverlay />
</Deck>;
```

When you open `<CropOverlay>`, `readCropAttr` reads the image's existing crop from its fenced div (SPEC A13). Both `crop=25,0,25,0` and `crop="25, 0, 25, 0"` keep the middle half of the image. On confirm, `setCropAttr` writes the unquoted form or removes the attribute for an uncropped image, preserving tabs and escaped quotes in neighboring attributes. It keeps extra precision when rounding to two decimal places would hide the entire image.

A block carrying `hidden=true` is hidden (`setHiddenAttr`/`readHiddenAttr`, issue #173, same token homes as `locked=true`; a slide's `hidden: true`, SPEC A33, is read with `isSlideHidden`): core renders it `visibility: hidden` so it keeps its space, and an editor should draw it as a dimmed ghost so it can still be selected (`@emiljs/editor-app` does). A block carrying `locked=true` is locked (`setLockedAttr`/`readLockedAttr`, issue #172; the token sits on its fence, or in the trailing `{...}` of an ATX heading or a plain paragraph; every other block, display math included, is wrapped in a fence, and `findInDeck` marks a match in a locked block so `replaceMatches` skips it): the overlay still selects it but never starts a drag, shows no resize/rotate handles, ignores double-click edit requests and leaves it out of group moves. Consumers should also refuse to edit or delete a locked block (`@emiljs/editor-app` does). Handy for brand elements in a template. A slide with `locked: true` in its frontmatter (SPEC A32, `isSlideLocked`/`isBlockLocked`) treats every block as locked, and `SlidePropertyEditor` makes its other fields read-only (the lock itself is toggled from `@emiljs/editor-app`'s filmstrip menu).

A block with no prior position attributes gets them established from its current in-flow rendered position on first drag/resize. The slide's viewport rect is measured once per gesture (cached for its whole duration) and again on layout changes (`ResizeObserver`, window resize/scroll) — never per pointer-move frame, since that would force a synchronous reflow.

## Localizing the editor UI

The editor's own labels (field names, button text, accessible names) come from a locale catalog, separate from the deck's own language. English is built in and is the fallback for any key a locale lacks; Danish (`da`) is bundled as the first translation. Wrap the editor in `I18nProvider` to pick a locale; without one everything renders in English:

```tsx
import { I18nProvider, negotiateLocale } from '@emiljs/editor';

<I18nProvider locale={negotiateLocale(navigator.languages)}>
  <Deck source={markdown}>
    <SlidePropertyEditor />
  </Deck>
</I18nProvider>;
```

`useT()` returns `{ t, tn }` for your own components, and `registerMessages(locale, catalog)` adds keys or a whole language (`{name}` placeholders, `key.one`/`key.other` plural forms). To translate the editor into a new language, copy `src/i18n/da.ts`, translate the keys you can (a missing key falls back to English), and register it in `src/i18n/index.tsx`.

## Status (Stage 7)

- **M7.a — slide-level selection + property edits (done):** `SlidePropertyEditor` covers `class`/`variant`/`background` at slide granularity.
- **Prereq A — element anchor scheme (done):** contract SPEC A12 (`data-emiljs-anchor`), `@emiljs/core.blockAnchors`.
- **M7.c — in-place text editing (done):** `BlockTextEditor`, at block granularity via the Prereq A anchor scheme. In a tabset it edits the block under the pointer in the visible panel (like `.columns`), and `DragResizeOverlay` forwards a press on a tab button to it, so tabs stay clickable under the block handle. In a callout it edits the body block under the pointer; a click on the callout's title edits the callout's Markdown source instead, since the title is generated.
- **Prereq B — canvas-unit position/size model (done):** contract SPEC A13 (inline `left`/`top`/`width`/`height` attributes), `@emiljs/core`/`@emiljs/themes` emission.
- **M7.b — drag/resize (done):** `DragResizeOverlay`, writing back through `setPositionAttrs`/`editSlide`.

See `implementation/packages/editor.md` and `implementation/ROADMAP.md` §Stage 7 for the full milestone plan.
