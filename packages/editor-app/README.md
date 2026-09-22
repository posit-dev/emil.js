# `@emiljs/editor-app`

The canvas-based slide editor app (slides-editor-app-architecture plan, Phase 2): assembles `@emiljs/editor`'s building blocks (`SlidePropertyEditor`, `BlockTextEditor`, `DragResizeOverlay`) into a selection-driven editing UI over a live `@emiljs/react` deck, with slide navigation and a live view of `@emiljs/core.extractAssetRefs`' folder-deck asset scan. Storage (reading/writing an actual folder) is Phase 3's job; this app only holds the in-memory document model, seeded from a hardcoded source string.

## Run it (web)

```sh
pnpm --filter @emiljs/editor-app dev
```

Open the printed URL. Click a block to select it (drag its dashed box to move, its corner handles to resize), double-click a selected block to edit its text in place, or edit a slide's `class`/`variant`/`background` in the side panel. Escape or the Deselect button clears the current selection.

## Run it (desktop, Phase 3)

Requires a Rust toolchain (`cargo`/`rustc`) in addition to the workspace's usual pnpm/Node setup.

```sh
pnpm --filter @emiljs/editor-app tauri dev
```

This opens the same web app in a native Tauri window (`src-tauri/`) with two extra toolbar buttons: **Open folder** (native folder picker; reads that folder's `deck.md` via `@emiljs/core.parse` and lists its referenced assets) and **Save** (writes the current in-memory deck back to that folder's `deck.md` via `@emiljs/core.serialize`). Both buttons only appear under the desktop shell (`isTauriRuntime()`); the plain web build has no folder-scoped storage yet, so it still opens with the hardcoded starter deck. `pnpm --filter @emiljs/editor-app tauri build` produces a native bundle/installer.

The storage adapter (`src/storage/`) is a small interface (`listFiles`/`readFile`/`writeFile`) implemented today by `TauriStorageAdapter` (native fs via `@tauri-apps/plugin-fs`/`@tauri-apps/plugin-dialog`, no bespoke Rust commands needed) and, for tests, an in-memory double — a browser-storage adapter (OPFS/File System Access API) is later-phase work per the architecture plan.
