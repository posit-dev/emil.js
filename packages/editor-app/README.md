# `@emiljs/editor-app`

The canvas-based slide editor app (slides-editor-app-architecture plan, Phase 2): assembles `@emiljs/editor`'s building blocks (`SlidePropertyEditor`, `BlockTextEditor`, `DragResizeOverlay`) into a selection-driven editing UI over a live `@emiljs/react` deck, with slide navigation and a live view of `@emiljs/core.extractAssetRefs`' folder-deck asset scan. Storage (reading/writing an actual folder) is Phase 3's job; this app only holds the in-memory document model, seeded from a hardcoded source string.

## Run it (web)

```sh
pnpm --filter @emiljs/editor-app dev
```

Open the printed URL. Click a block to select it (drag its dashed box to move, its corner handles to resize), double-click a selected block to edit its text in place, or edit a slide's `class`/`variant`/`background` in the side panel. For an image background, the Background panel's "Adjust position and size" button lets you drag the image to move it and drag its corner handles to resize it (free by default; hold Shift to lock the aspect ratio, like an image block), with a Reset framing button; Done or Escape exits. Escape or the Deselect button clears the current selection. With a slide thumbnail focused in the left filmstrip: Up/Down move to (and select) the previous/next slide, Cmd/Ctrl+C/X/V copy, cut and paste a slide (pasted after the focused one, in-app only), Cmd/Ctrl+D duplicates it, Delete/Backspace removes it (never the last remaining slide), and Alt+Up/Down moves it. In the Elements tab, the Arrange buttons (Bring to front, Bring forward, Send backward, Send to back) restack the selected block, and Alt+Up/Down on a focused row moves it one step (Alt+Shift+Up/Down jumps to the back/front); stacking is just source order, so this reorders the blocks in the slide's Markdown. Tab/Shift+Tab jump edit mode straight to the next/previous unfilled placeholder in the slide (e.g. after inserting a layout skeleton via Add layout), wrapping around at either end; Enter on a single-line placeholder commits and advances the same way. An unfilled image placeholder is the exception to "double-click to edit text" -- there's no text to edit, so double-clicking it (or clicking it again once already selected) opens a file picker to fill it directly, the same as dropping or pasting an image onto it or using the contextual Image toolbar's "Add image" button; "Add element"'s own Image entry opens that same file picker immediately, inserting the picked image as a new block, rather than inserting an empty placeholder to fill in later; its Video entry (offered only when a deck folder is open) does the same for a video file, copying it into `assets/` and inserting a raw `<video ... controls>` block. Whenever the open deck folder already has other image assets in it, every one of those "pick an image" paths offers a thumbnail library of the existing assets first, so an author can reuse one instead of re-importing a file they already have; "Import new file..." (or having no assets yet) falls through to the native OS file dialog exactly as before. The Image toolbar's alt-text field is a normal labelled text box, committing on blur, not a prompt dialog; it auto-focuses the instant a placeholder you just filled gets its image, since that's the natural next thing to fill in. The same toolbar's Opacity slider sets the block's opacity (SPEC A13); there's no on-canvas opacity handle, so this top-menu-area control is the only way to adjust it. Its Flip horizontal/Flip vertical toggle buttons set the block's `flip` (SPEC A13) the same way -- no on-canvas mirror handle either, so toggling either (or both, for `flip=both`) is likewise only available here.

## Run it (desktop, Phase 3)

Requires a Rust toolchain (`cargo`/`rustc`) in addition to the workspace's usual pnpm/Node setup.

```sh
pnpm --filter @emiljs/editor-app tauri dev
```

This opens the same web app in a native Tauri window (`src-tauri/`) with three extra toolbar buttons: **Open folder** (native folder picker; reads that folder's `deck.md` via `@emiljs/core.parse` and lists its referenced assets), **Save** (writes the current in-memory deck back to that folder's `deck.md` via `@emiljs/core.serialize`), and **Check assets** (diffs the deck's asset references against the folder's actual files, surfacing any broken reference or orphaned file in a dialog). All three buttons only appear under the desktop shell (`isTauriRuntime()`); Save and Check assets stay disabled until a folder is open, and Save also stays disabled while there is nothing to save. A status label next to Save reads "Saved", "Unsaved changes", "Saving..." or "Save failed", and the window title carries the file, its folder and a marker while changes are unsaved. Undoing back to the saved state clears the marker. The native **File** menu has **Open Folder** (Cmd/Ctrl+O) and **Save** (Cmd/Ctrl+S). With unsaved changes, **Open folder** asks to **Save**, **Don't save** or **Cancel** before the folder picker opens (with no folder open yet, it asks after picking, and only if the chosen folder has a deck that would replace your edits), and so does closing the window or quitting (Cmd/Ctrl+Q); in a browser tab the browser's own leave-page prompt appears instead. The close and quit prompt is **off in dev builds**, because `tauri dev` re-seeds a disposable scratch folder every launch; run `EMILJS_EDITOR_CLOSE_GUARD=1 pnpm --filter @emiljs/editor-app tauri dev` to turn it on while testing it (release builds always prompt). An **Autosave** checkbox (on by default, remembered across launches) saves 2 seconds after you stop editing, and right away when the window loses focus; with it on, opening another folder, closing and quitting save first and only ask if that fails. Every save first checks the file on disk: if something else changed it since you opened it (an AI skill, git, another editor), nothing is written and a dialog offers **Reload from disk**, **Save as copy** (`deck-copy.md` next to it) or **Overwrite**, and autosave waits until you choose. Writes go through a temporary file and a rename, so a crash mid-save cannot truncate your deck. **Save as...** (Cmd/Ctrl+Shift+S) writes the open deck to a new file chosen in the native save dialog, copying its assets along, and keeps editing that file; it is also how the starter deck gets a home without opening a folder first. **New deck** (Cmd/Ctrl+N) starts a blank deck at a chosen location, asking about unsaved changes first. When the open folder has several decks, a **Deck file** selector in the menu bar switches between them. Not built yet: recent files (#167) and renaming or duplicating a deck file. The plain web build has no folder-scoped storage yet, so it still opens with the hardcoded starter deck. `pnpm --filter @emiljs/editor-app tauri build` produces a native bundle/installer.

Fonts a deck declares in its `fonts:` frontmatter (SPEC A31) render in the canvas: a local `.woff2` is served from the open folder the same way images are, and a `provider: google` font is linked from the provider (so it needs the network in the editor). **Check assets** treats declared font files as referenced (not orphaned) and flags a missing one. There is no font picker or font upload in the UI yet (issues #228 and #161): add fonts by editing the frontmatter.

The storage adapter (`src/storage/`) is a small interface (`listFiles`/`readFile`/`writeFile`) implemented today by `TauriStorageAdapter` (native fs via `@tauri-apps/plugin-fs`/`@tauri-apps/plugin-dialog`, no bespoke Rust commands needed) and, for tests, an in-memory double — a browser-storage adapter (OPFS/File System Access API) is later-phase work per the architecture plan.

## Dev-mode introspection (issue #253)

An AI agent driving `tauri dev` has no way to see what's on screen short of the human relaying it by hand. Set `EMILJS_EDITOR_INTROSPECT` to start a small local HTTP server alongside the app:

```sh
EMILJS_EDITOR_INTROSPECT=1 pnpm --filter @emiljs/editor-app tauri dev
```

It listens on `http://127.0.0.1:4319` and serves:

- `GET /state` — navigation/document state as JSON (`currentIndex`, `slideCount`, `presentMode`, `currentFile`, `sourceMarkdown`, `currentSlideMarkdown`, `dirty`, `saveState`), pushed from `App.tsx` whenever it changes. `currentSlideMarkdown` is just the current slide's own Markdown, precomputed so a consumer never has to split `sourceMarkdown` on `***` (and risk miscounting, or tripping over a literal `***` inside a slide's own content) to figure out "what does this slide say".
- `GET /screenshot/slide` — a PNG of just the active slide's own DOM node (`.emiljs .slide[data-emiljs-current]`), captured in the frontend via `html-to-image`.
- `GET /screenshot/window` — a PNG of the whole app window (chrome included), captured natively via the `xcap` crate.

```sh
curl http://127.0.0.1:4319/state
curl http://127.0.0.1:4319/screenshot/slide -o slide.png
curl http://127.0.0.1:4319/screenshot/window -o window.png
```

This is dev-only in two ways: `src-tauri/src/introspection.rs` is entirely `#[cfg(debug_assertions)]`, so none of it links into a `tauri build` release bundle, and even in a debug build it only starts listening when `EMILJS_EDITOR_INTROSPECT` is set — a plain `tauri dev` session never opens this socket.
