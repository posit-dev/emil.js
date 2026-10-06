# `@emiljs/editor-app`

The canvas-based slide editor app (slides-editor-app-architecture plan, Phase 2): assembles `@emiljs/editor`'s building blocks (`SlidePropertyEditor`, `BlockTextEditor`, `DragResizeOverlay`) into a selection-driven editing UI over a live `@emiljs/react` deck, with slide navigation and a live view of `@emiljs/core.extractAssetRefs`' folder-deck asset scan. Storage (reading/writing an actual folder) is Phase 3's job; this app only holds the in-memory document model, seeded from a hardcoded source string.

## Run it (web)

```sh
pnpm --filter @emiljs/editor-app dev
```

Open the printed URL. Click a block to select it (drag its dashed box to move, its corner handles to resize), double-click a selected block to edit its text in place, or edit a slide's `class`/`variant`/`background` in the side panel. Escape or the Deselect button clears the current selection. Tab/Shift+Tab jump edit mode straight to the next/previous unfilled placeholder in the slide (e.g. after inserting a layout skeleton via Add layout), wrapping around at either end; Enter on a single-line placeholder commits and advances the same way. An unfilled image placeholder is the exception to "double-click to edit text" -- there's no text to edit, so double-clicking it (or clicking it again once already selected) opens a file picker to fill it directly, the same as dropping or pasting an image onto it or using the contextual Image toolbar's "Add image" button; "Add element"'s own Image entry opens that same file picker immediately, inserting the picked image as a new block, rather than inserting an empty placeholder to fill in later. Whenever the open deck folder already has other image assets in it, every one of those "pick an image" paths offers a thumbnail library of the existing assets first, so an author can reuse one instead of re-importing a file they already have; "Import new file..." (or having no assets yet) falls through to the native OS file dialog exactly as before. The Image toolbar's alt-text field is a normal labelled text box, committing on blur, not a prompt dialog; it auto-focuses the instant a placeholder you just filled gets its image, since that's the natural next thing to fill in. The same toolbar's Opacity slider sets the block's opacity (SPEC A13); there's no on-canvas opacity handle, so this top-menu-area control is the only way to adjust it. Its Flip horizontal/Flip vertical toggle buttons set the block's `flip` (SPEC A13) the same way -- no on-canvas mirror handle either, so toggling either (or both, for `flip=both`) is likewise only available here.

## Run it (desktop, Phase 3)

Requires a Rust toolchain (`cargo`/`rustc`) in addition to the workspace's usual pnpm/Node setup.

```sh
pnpm --filter @emiljs/editor-app tauri dev
```

This opens the same web app in a native Tauri window (`src-tauri/`) with three extra toolbar buttons: **Open folder** (native folder picker; reads that folder's `deck.md` via `@emiljs/core.parse` and lists its referenced assets), **Save** (writes the current in-memory deck back to that folder's `deck.md` via `@emiljs/core.serialize`), and **Check assets** (diffs the deck's asset references against the folder's actual files, surfacing any broken reference or orphaned file in a dialog). All three buttons only appear under the desktop shell (`isTauriRuntime()`); Save and Check assets stay disabled until a folder is open. The plain web build has no folder-scoped storage yet, so it still opens with the hardcoded starter deck. `pnpm --filter @emiljs/editor-app tauri build` produces a native bundle/installer.

The storage adapter (`src/storage/`) is a small interface (`listFiles`/`readFile`/`writeFile`) implemented today by `TauriStorageAdapter` (native fs via `@tauri-apps/plugin-fs`/`@tauri-apps/plugin-dialog`, no bespoke Rust commands needed) and, for tests, an in-memory double — a browser-storage adapter (OPFS/File System Access API) is later-phase work per the architecture plan.

## Dev-mode introspection (issue #253)

An AI agent driving `tauri dev` has no way to see what's on screen short of the human relaying it by hand. Set `EMILJS_EDITOR_INTROSPECT` to start a small local HTTP server alongside the app:

```sh
EMILJS_EDITOR_INTROSPECT=1 pnpm --filter @emiljs/editor-app tauri dev
```

It listens on `http://127.0.0.1:4319` and serves:

- `GET /state` — navigation/document state as JSON (`currentIndex`, `slideCount`, `presentMode`, `currentFile`, `sourceMarkdown`, `currentSlideMarkdown`), pushed from `App.tsx` whenever it changes. `currentSlideMarkdown` is just the current slide's own Markdown, precomputed so a consumer never has to split `sourceMarkdown` on `***` (and risk miscounting, or tripping over a literal `***` inside a slide's own content) to figure out "what does this slide say".
- `GET /screenshot/slide` — a PNG of just the active slide's own DOM node (`.emiljs .slide[data-emiljs-current]`), captured in the frontend via `html-to-image`.
- `GET /screenshot/window` — a PNG of the whole app window (chrome included), captured natively via the `xcap` crate.
- `POST /slide` — a co-writing agent's edit path, prototyped alongside the read-only endpoints above. Body is JSON `{"markdown": "..."}` (replaces the currently-shown slide) or `{"index": 2, "markdown": "..."}` (replaces a specific slide, 0-indexed). The Markdown is spliced into the live deck and re-parsed the same way a manual canvas edit would be (`setDeck`, same undo/redo stack) — it does **not** save to disk; use the app's own Save button/command for that afterwards. Responds `200 {"ok":true}` on success, `422` with an error message if the index is out of range or the result fails to parse, `400` for a malformed request body, or `504` if the frontend doesn't answer within 5s.

```sh
curl http://127.0.0.1:4319/state
curl http://127.0.0.1:4319/screenshot/slide -o slide.png
curl http://127.0.0.1:4319/screenshot/window -o window.png
curl http://127.0.0.1:4319/slide -X POST -H 'Content-Type: application/json' \
  -d '{"markdown": "# New title\n\nNew body text"}'
```

This is dev-only in two ways: `src-tauri/src/introspection.rs` is entirely `#[cfg(debug_assertions)]`, so none of it links into a `tauri build` release bundle, and even in a debug build it only starts listening when `EMILJS_EDITOR_INTROSPECT` is set — a plain `tauri dev` session never opens this socket.
