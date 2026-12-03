# `@emiljs/editor-app`

The canvas-based slide editor app (slides-editor-app-architecture plan, Phase 2): assembles `@emiljs/editor`'s building blocks (`SlidePropertyEditor`, `BlockTextEditor`, `DragResizeOverlay`) into a selection-driven editing UI over a live `@emiljs/react` deck, with slide navigation and a live view of `@emiljs/core.extractAssetRefs`' folder-deck asset scan. Storage (reading/writing an actual folder) is Phase 3's job; this app only holds the in-memory document model, seeded from a hardcoded source string.

## Run it (web)

```sh
pnpm --filter @emiljs/editor-app dev
```

Open the printed URL. A browser tab starts with the built-in starter deck (the showcase deck, `examples/showcase-deck/deck.md`) and has no folder access, so it cannot open or save decks: use the desktop app for that.

**How to use the editor is documented in the user guide**, the **Editor** section of the docs site ([emilhvitfeldt.github.io/emil.js/editor](https://emilhvitfeldt.github.io/emil.js/editor/index.html), sources in `docs/editor/`). It covers the window, selecting, moving, resizing and rotating (with the modifier keys), editing text, slides and layouts, adding elements, backgrounds, rulers, grid and guides, speaker notes and presenting, and files and saving. This README is for contributors, so it does not repeat the guide. Keep the two in step: a new editor action, gesture, shortcut or toolbar control updates the guide page, the shortcut and gesture tables below, and any screenshot of the UI it changes (see [User guide and screenshots](#user-guide-and-screenshots)).

Where the interaction code lives:

- **Selecting, moving, resizing, rotating, snapping, marquee:** `@emiljs/editor`'s `DragResizeOverlay` (`packages/editor/src/`), with the pure geometry in `geometry.ts` and `snap.ts`. It writes `left`/`top`/`width`/`height`/`rotate` attributes back to the Markdown. The editor app's `EditorCanvas.tsx` owns the selection, the context menu, keyboard nudging, align and distribute, and copy, cut and paste.
- **Text editing and the formatting toolbar:** `BlockTextEditor` and `richText.ts` in `@emiljs/editor`; `TextFormatToolbar.tsx`, `TableToolbar.tsx` and `ImageToolbar.tsx` here.
- **The top bar and its overflow menus:** `MenuBar.tsx` and `overflow/`. The bar has three fixed sections (styling, contextual toolbar, actions), so selecting a block never moves anything in it, and whatever does not fit moves into that section's **...** menu.
- **Sidebar, filmstrip and Elements tab:** `SidebarDock.tsx`, `FilmStrip.tsx`, `ElementList.tsx`. The Elements rows carry lock (`locked=true`), hide (`hidden=true`) and arrange controls; stacking is source order. A row's kind comes from `labelFor()`, which reads the block's live DOM (a `BlockAnchor` has no type): tag, bundled class, `data-ext-*` marker or shape, with a plain `<div>` named by its first child. Speaker notes and empty step gates keep their row in the DOM but hidden, because drag-reorder and focus index rows by block position. A new bundled construct that renders as a `<div>` needs an entry in `ElementList.tsx`'s `CLASS_LABELS` (and `TYPE_ICONS`), or it is listed as a container.
- **Template mode (issue #345):** the `Slides | Template` switch in `App.tsx` (`switchTo`, `handleEditTarget`). `deck` in `App` is always the main deck; `templateDeck` is the deck's `<deck>.template.md` (`null` until it exists), with its own `useDocumentPersistence` (autosave, conflict check), so the save state, dirty guards and Save As cover both files. The canvas shows the template under the deck's frontmatter (`withDeckLook`) and `restoreTemplateFrontmatter` puts the template's own back on every change; `<Deck>` is remounted on a switch (own undo history per side). `templateDeck.ts` resolves the layouts (a local template replaces the bundled ones, as `resolveTemplateDeck` does in the CLI), `layoutNames.ts` has the name rules, `FilmStrip` takes `layoutMode` (name row, inline rename, unique names on Add/Copy/paste) and `onSaveAsLayout`, and `TemplateDialogs.tsx` has the create and save-as dialogs. `*.template.md` is left out of `listDeckFiles`. Inserting a layout (`LayoutPicker.handleInsert`) is a one-time copy: `layout-name` is dropped from the inserted slide's frontmatter, so slides keep no link to the template and never follow later edits to it.
- **Zoom and pan:** `CanvasViewport.tsx` (25% to 400%, a plain scroll pans, Cmd/Ctrl and scroll zooms, Space and drag pans). With focus in the source pane (`SourcePane.tsx`), the same Cmd/Ctrl+= / - / 0 change its text size instead (`sourceFontSize.ts`, 9 to 32 px, saved as the `source-font-size` preference). **Rulers, grid, guides:** `GridAndRulers.tsx` and `CanvasGuides.tsx`; their settings and the guides are saved per folder in `.emiljs/editor.json` (`storage/viewSettings.ts`, `storage/guides.ts`), never in `deck.md`.
- **Find, Go to slide, speaker notes, source pane:** `FindPanel.tsx`, `SlidePalette.tsx`, `NotesPane.tsx`, `SourcePane.tsx`. The source pane highlights only the `***` separators and the YAML chunks (`sourceHighlight.ts` classifies lines; the pane paints them in a backdrop behind its transparent, read-only textarea).
- **Images and assets:** `ImagePicker.tsx` and `ImageLibraryDialog.tsx` (the thumbnail library of a folder's existing images), `dropPlacement.ts` (where a dropped file lands), `storage/resolveFolder*.ts`.
- **Present mode:** `presentMode.ts`; the presenter view (the deck's `S` key) is not offered while editing and has not been tried in the Tauri shell, whose webview may not allow the popup.

## Run it (desktop, Phase 3)

Requires a Rust toolchain (`cargo`/`rustc`) in addition to the workspace's usual pnpm/Node setup.

```sh
pnpm --filter @emiljs/editor-app tauri dev
```

**The editor reads the built packages**, not their sources: `@emiljs/themes` (its CSS, `vocabulary.css`) and `@emiljs/react` (which embeds the theme CSS as `generated/themeCss.ts`, and the CLI embeds it too) resolve to `dist`. After changing theme CSS, run `pnpm build` (or `pnpm --filter @emiljs/themes build` then `pnpm --filter @emiljs/react build`) before `tauri dev` will show it. A stale `dist` can show an old rule next to a new one, for example a placeholder prompt drawn twice.

This opens the same web app in a native Tauri window (`src-tauri/`), whose menu bar carries the actions a browser tab shows as toolbar buttons (see [Native menu structure](#native-menu-structure-issue-362)). The desktop app is the one that reads and writes deck folders (`storage/tauriAdapter.ts`) and is what the guide's [Files and saving](https://emilhvitfeldt.github.io/emil.js/editor/files.html) page describes: open, new, save, save as, autosave, the changed-on-disk dialog, zip export and import, check assets, check overflow, recents and the launch screen.

What is specific to developing it:

- `tauri dev` skips the launch screen and the restore of the last deck and opens a disposable scratch folder (`dev-deck/`, seeded from the showcase deck and re-seeded every launch), as before. An installed build shows the launch screen.
- The close and quit prompt for unsaved changes is **off in dev builds**, because the scratch folder is disposable. Run `EMILJS_EDITOR_CLOSE_GUARD=1 pnpm --filter @emiljs/editor-app tauri dev` to turn it on while testing it (release builds always prompt). In a browser tab the browser's own leave-page prompt appears instead.
- Every save checks the file on disk first (a conflict opens `ConflictDialog.tsx`) and writes through a temporary file and a rename.
- Not built yet: dropping a folder on the window, and renaming or duplicating a deck file. The plain web build has no folder-scoped storage yet.
- `pnpm --filter @emiljs/editor-app tauri build` produces a native bundle and installer.

Fonts a deck declares in its `fonts:` frontmatter (SPEC A31) render in the canvas: a local `.woff2` is served from the open folder the same way images are, and a `provider: google` font is linked from the provider (so it needs the network in the editor). **Check assets** lists unreferenced files with a confirmed **Delete unused files** action (`StorageAdapter.deleteFile`), and treats declared font files as referenced (not orphaned) and flags a missing one. There is no font picker or font upload in the UI yet (issues #228 and #161): add fonts by editing the frontmatter.

A deck shows highlighted code (on by default, `shiki: false` opts out) in the canvas, the filmstrip and present mode (`src/deckHighlight.ts`). The editor uses the embedded highlighter (the same fixed set of languages and two themes as the single-file build), loaded on demand so a deck with no fenced code never fetches it; `shiki-aliases` apply, but `shiki-langs` grammar files are not read, so those languages stay plain blocks. Changing `shiki` or `shiki-style` re-renders the slides, which remounts the deck (like the present-mode toggle, so undo history resets).

The storage adapter (`src/storage/`) is a small interface (`listFiles`/`readFile`/`writeFile`) implemented today by `TauriStorageAdapter` (native fs via `@tauri-apps/plugin-fs`/`@tauri-apps/plugin-dialog`, no bespoke Rust commands needed) and, for tests, an in-memory double — a browser-storage adapter (OPFS/File System Access API) is later-phase work per the architecture plan.

## Native menu structure (issue #362)

The desktop menu bar is built in `src-tauri/src/main.rs` (`build_menu`). Items are plain actions (a click emits the item's `editor-*` id as an app event, which the owner listens for through `useMenuEvents`) or **choice submenus**:

| Menu      | Entries                                                                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| File      | New Deck..., Open Folder..., **Open Recent** (submenu), **Switch Deck** (submenu), Save, Save As..., Autosave (checkmark), Export PDF..., Export Zip..., Import Zip..., Check Assets..., Check Assets..., Check Overflow... |
| Edit      | Undo, Redo, Cut, Copy, Paste, Select All, Find..., Find and Replace..., Deselect, Reset Position                                                            |
| View      | Zoom In, Zoom Out, Actual Size, Show Slides, Show Elements, Toggle Sidebar, View Source, Present, Appearance, Keyboard Shortcuts                                        |
| Slide     | Previous Slide, Next Slide                                                                                                                                  |

A choice submenu is a pick among a small, dynamic set of options, so its entries come from the frontend rather than being fixed in Rust. Today these are **Open Recent** (the recent decks, with **Clear Recents** under a separator) and **Switch Deck** (the decks in the open folder, the current one checked). Each is one `ChoiceMenuSpec` in `main.rs` (its name, title, click event, the disabled placeholder shown while it has no entries, and optional fixed footer items). The shared pieces are:

- `set_choice_menu(name, items)`, the one command that rebuilds a submenu. The frontend calls it through `useChoiceMenu(name, items)` (`src/nativeMenu.ts`) whenever the list changes. An item is `{ label, checked? }`, where `checked` makes it a checkmark item. An empty list shows the placeholder ("No Recent Decks", "No Other Decks"); `null` means the list has not loaded yet and pushes nothing.
- A click emits the spec's event (`editor-open-recent`, `editor-switch-deck`) with the entry's index, which the frontend resolves against the list it last pushed. Footer items emit their own id like any other item, and take a registry accelerator when `src/shortcuts/registry.ts` gives them one.

To add a choice submenu, add a `ChoiceMenuSpec`, a `choice_menu` call in `build_menu` (and its entry in `NativeMenu.choices`), the name to `ChoiceMenuName`, and a `useChoiceMenu` call plus a `useMenuEvents` handler where the list lives. **New Deck** and **Export** are single items for now because there is only one starting point (a blank deck) and one export format (zip); they are the next candidates once a second option exists.

## Keyboard shortcuts (issue #373)

Every shortcut is one entry in `src/shortcuts/registry.ts`: its label, scope, bindings (`Mod+Shift+Z`, where `Mod` is Cmd on macOS and Ctrl elsewhere) and the native menu item that carries it. That table drives everything that mentions a shortcut: the single `keydown` dispatcher (`src/shortcuts/dispatcher.ts`), the hover and focus hints and `aria-keyshortcuts` (`Tooltip`), the bindings shown right-aligned in the context menus, the cheat sheet (`ShortcutsDialog`, opened with `?`), and the desktop menu's accelerators (`src-tauri/src/accelerators.rs`, generated).

To add a shortcut: add a command to `COMMANDS`, register its handler with `useCommandHandlers({ <id>: (e) => ... })` in the component that owns it (return `false` to decline a key that does not apply right now), and, if it has a menu item, regenerate the Rust table with `UPDATE_ACCELERATORS=1 pnpm --filter @emiljs/editor-app exec vitest run test/nativeAccelerators.test.ts` and look the accelerator up in `main.rs` with `menu_item`. The registry test fails if two commands in the same scope share a binding.

Pointer gestures and the modifier keys that change them are one table in `src/shortcuts/gestures.ts` (the cheat sheet's **Mouse and trackpad** section, and the guide's Shortcuts and gestures page). The gesture itself is implemented where the pointer is handled, so this table drives nothing: add a row when you add a gesture or a modifier on one.

## UI language (issue #169)

The app's own UI strings are localized through `@emiljs/editor`'s i18n layer (see its README). The shell's keys live in `src/i18n.tsx` (English plus Danish) and are registered into the same locales as the editor's, so `useT()` from that file resolves both. The language is the `locale` app preference: `auto` (the default) follows the browser or OS language list and falls back to English, and a tag such as `da` pins it. There is no picker yet. New UI text should go through `t()` with a key in `appEn` rather than a string literal; the command registry labels, the native menu and most components are not converted yet.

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

## User guide and screenshots

The user guide is the **Editor** section of the docs site (`docs/editor/`). Its screenshots are generated from this app, then committed:

```sh
pnpm docs:shots   # from the repository root; needs the workspace built and Chromium
```

- `docs-shots/` holds the shots (`*.shots.ts`, Playwright), the helpers (`lib.ts`: `shot`, `annotate` for numbered badges anchored to elements, `dragAndHold` for mid-gesture captures) and `manifest.ts`, the list of every image by name. A shot can only be taken under a name in the manifest.
- They run against `vite build --mode docs`, a build of this app whose starter deck is `docs-shots/deck/deck.md` (not the showcase deck), with its own assets. Nothing of that exists in a normal build.
- `docs-shots/sync.mjs` copies the images into `docs/editor/images/` and rewrites one only when its pixels really changed, so a rerun on an unchanged UI leaves `git status` clean.
- Generate the images on your own machine and commit the changed ones. CI's `gates` job runs the shots into a temp directory as a smoke test (a broken selector fails the PR), and `test/docsShots.test.ts` checks that every shot is committed, every image a page shows exists, and every image has alt text.

When you change a part of the UI that a screenshot shows, rerun `pnpm docs:shots` and commit the result. `docs/README.md` has the longer notes.
