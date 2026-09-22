# `@emiljs/editor-app`

The canvas-based slide editor app (slides-editor-app-architecture plan, Phase 2): assembles `@emiljs/editor`'s building blocks (`SlidePropertyEditor`, `BlockTextEditor`, `DragResizeOverlay`) into a selection-driven editing UI over a live `@emiljs/react` deck, with slide navigation and a live view of `@emiljs/core.extractAssetRefs`' folder-deck asset scan. Storage (reading/writing an actual folder) is Phase 3's job; this app only holds the in-memory document model, seeded from a hardcoded source string.

## Run it

```sh
pnpm --filter @emiljs/editor-app dev
```

Open the printed URL. Click a block to select it (drag its dashed box to move, its corner handles to resize), double-click a selected block to edit its text in place, or edit a slide's `class`/`variant`/`background` in the side panel. Escape or the Deselect button clears the current selection.
