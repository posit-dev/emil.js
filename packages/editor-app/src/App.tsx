/**
 * The canvas editor app (plan Phase 2/3): a live @emiljs/react deck with the
 * selection-driven canvas (EditorCanvas).
 *
 * Open folder/Save (Phase 3) only appear under the Tauri desktop shell
 * (`isTauriRuntime`): a plain browser tab has no folder-scoped storage
 * adapter yet (that's a later phase's File System Access API/OPFS work), so
 * the source stays the hardcoded starter deck there, same as before Phase 3.
 *
 * Under `tauri dev` specifically (`import.meta.env.DEV`), a one-time startup
 * effect below empties and re-seeds a fixed, repo-local scratch folder
 * (`__DEV_DECK_FOLDER__`, injected by vite.config.ts) and adopts it as the
 * storage adapter automatically -- so testing drop/paste image import
 * (issues #151/#163) doesn't require clicking "Open folder" every single
 * session, and copied-in files land somewhere inspectable in Finder rather
 * than an ephemeral OS temp dir. Emptied first so a previous run's files
 * never bleed into the next. Production builds never do this.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { mkdir, remove } from '@tauri-apps/plugin-fs';
import type { Deck as DeckModel } from '@emiljs/core';
import {
  DECK_FILENAME,
  getSlideSourceOffsets,
  parse,
  serialize,
} from '@emiljs/core';
import { DocumentThemeEditor, SlidePropertyEditor } from '@emiljs/editor';
import { Deck } from '@emiljs/react';
import './deck-embed.css';
import { AddElementMenu } from './AddElementMenu.js';
import { ContextualToolbar } from './ContextualToolbar.js';
import { EditorCanvas } from './EditorCanvas.js';
import { ElementList } from './ElementList.js';
import { FilmStrip } from './FilmStrip.js';
import { MenuBar } from './MenuBar.js';
import { setAppFullscreen } from './presentMode.js';
import {
  listDeckFiles,
  openDeckFolder,
  saveDeckFolder,
} from './storage/deckFolder.js';
import {
  isTauriRuntime,
  pickBackgroundImage,
  pickFolder,
  TauriStorageAdapter,
} from './storage/tauriAdapter.js';
import { UndoRedoControls } from './UndoRedoControls.js';

// Five slides (rather than #121/#125's original two) so the filmstrip has
// enough thumbnails to meaningfully drag-reorder, plus the Quarto-parity
// content-type slides from examples/reference-deck/deck-content-types.md
// (implementation/CONTENT-TYPES.md), so every landed construct is visible
// and editable in the canvas editor's default demo deck, not just the CLI's
// reference deck.
const INITIAL_SOURCE = `# Welcome to the emil.js canvas editor

Click a block, drag or resize it, or double-click to edit its text.

***

# Second slide

- Try dragging this list

***

# Third slide

Drag a thumbnail in the filmstrip to reorder slides.

***

# Fourth slide

- Reordering writes back through the parser
- The deck's Markdown source updates to match

***

# Fifth slide

Thanks for trying the editor.

***

## Tables

| Left | Center | Right |
| :--- | :---: | ---: |
| a | b | c |
| 1 | 2 | 3 |

***

## Text formatting

This is ~~wrong~~ correct. Water is H~2~O and E = mc^2^.

"Smart quotes" and an em dash -- like this -- and an ellipsis...

***

## Lists

- [x] Ship tables, strikethrough, and typographer
- [x] Ship task lists, definition lists, and sup/sub
- [ ] Ship the math emitter hook (tracked: issue #191)

Term
: A definition list entry.
: A second definition for the same term.

***

## Aside

::: {.aside}
An aside: a fenced div with an \`.aside\` class (SPEC A14 + A5), no new mechanism.
:::

The aside above renders as plain content today; styling it is a themes-package concern.

***

## Callouts

::: {.callout-note}
A callout: same fenced-div mechanism as the aside above, styled as a Quarto-style
callout would be once a theme defines \`.callout-note\`.
:::

***

---
class: smaller
---

# Content overflow

This slide carries a per-slide \`smaller\` class (SPEC A5), the same mechanism
Quarto's \`.smaller\`/\`.scrollable\` classes use. No new mechanism; the bundled
theme doesn't define a \`smaller\` treatment yet.

***

## Media embeds

<video src="assets/sample.mp4" controls>
<source src="assets/sample.webm" type="video/webm">
</video>

<iframe src="assets/embed.html" width="480" height="120">
</iframe>

***

## Columns / rows

:::: {.columns}
::: {.column}
A \`.columns\`/\`.column\` split (issue #79): nested fenced divs (A14), no new
mechanism, styled as a flexbox in \`@emiljs/themes\`.
:::

::: {.column width=30}
An unequal split is authored with \`width\` (A13) on a \`.column\`, reused as its
flex-basis.
:::
::::

***

## Rows

:::::: {.rows}
::::: {.row}
\`.rows\`/\`.row\` is the vertical counterpart (naming/shape follows the user's
own \`quarto-revealjs-rows\`, itself modeled on Quarto's built-in \`.columns\`).
:::::

::::: {.row}
:::: {.columns}
::: {.column}
Either can nest inside the other's child for an arbitrary grid.
:::

::: {.column}
No JS height patch is needed here, unlike reveal.js's version.
:::
::::
:::::
::::::
`;

export function App(): React.JSX.Element {
  const [source, setSource] = useState<string | DeckModel>(INITIAL_SOURCE);
  const [deck, setDeck] = useState<DeckModel>(() => parse(INITIAL_SOURCE));
  const [adapter, setAdapter] = useState<TauriStorageAdapter | null>(null);
  const [currentFile, setCurrentFile] = useState<string>(DECK_FILENAME);
  const [folderPicker, setFolderPicker] = useState<{
    adapter: TauriStorageAdapter;
    files: string[];
  } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [navBarEl, setNavBarEl] = useState<HTMLDivElement | null>(null);
  const [historyEl, setHistoryEl] = useState<HTMLDivElement | null>(null);
  const [contextEl, setContextEl] = useState<HTMLDivElement | null>(null);
  const [menuEndEl, setMenuEndEl] = useState<HTMLDivElement | null>(null);
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [presentMode, setPresentMode] = useState(false);
  const [sidebarView, setSidebarView] = useState<'slides' | 'elements'>(
    'slides',
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const currentLineRef = useRef<HTMLSpanElement | null>(null);
  const devDeckSetupRef = useRef(false);
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Show a transient toast notification; it auto-clears after `durationMs` (issue #225) instead of sticking around forever. */
  const showStatus = useCallback((message: string, durationMs = 4000): void => {
    if (statusTimeoutRef.current !== null) {
      clearTimeout(statusTimeoutRef.current);
    }
    setStatus(message);
    statusTimeoutRef.current = setTimeout(() => {
      statusTimeoutRef.current = null;
      setStatus(null);
    }, durationMs);
  }, []);

  const dismissStatus = useCallback((): void => {
    if (statusTimeoutRef.current !== null) {
      clearTimeout(statusTimeoutRef.current);
      statusTimeoutRef.current = null;
    }
    setStatus(null);
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimeoutRef.current !== null) {
        clearTimeout(statusTimeoutRef.current);
      }
    };
  }, []);

  /** Enter present mode (issue #134): hides the editing chrome and asks the OS/browser for real fullscreen, best-effort. */
  const enterPresentMode = useCallback((): void => {
    setPresentMode(true);
    void setAppFullscreen(true);
  }, []);

  /** Exit present mode back to the editing canvas, restoring the previous (non-fullscreen) window/viewport state. */
  const exitPresentMode = useCallback((): void => {
    setPresentMode(false);
    void setAppFullscreen(false);
  }, []);

  // Escape is the only way out once the menu bar is hidden (issue #134's exit
  // affordance requirement) -- no separate visible exit button, same as any
  // other presenter tool (Keynote, Google Slides, browser fullscreen itself).
  useEffect(() => {
    if (!presentMode) return;
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') exitPresentMode();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presentMode, exitPresentMode]);

  const sourceLines = useMemo(() => serialize(deck).split('\n'), [deck]);
  const currentLine = useMemo(() => {
    const offset = getSlideSourceOffsets(deck)[currentIndex] ?? 0;
    return serialize(deck).slice(0, offset).split('\n').length - 1;
  }, [deck, currentIndex]);

  // Scrolling only works once the modal's `<pre>` is mounted, so it has to
  // run after `showSource` flips true, not when `currentIndex` changes.
  useEffect(() => {
    if (showSource) {
      currentLineRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [showSource]);

  // Dev-only (see module doc comment): empty and re-seed the scratch deck
  // folder, then adopt it, exactly once. No dependency array (this effect
  // runs every render like several in EditorCanvas.tsx) -- `devDeckSetupRef`
  // is what actually makes it one-time; StrictMode's double-invoke in dev
  // would otherwise race two `remove`+`mkdir` calls against each other.
  useEffect(() => {
    if (devDeckSetupRef.current || !import.meta.env.DEV || !isTauriRuntime()) {
      return;
    }
    devDeckSetupRef.current = true;
    void (async () => {
      try {
        await remove(__DEV_DECK_FOLDER__, { recursive: true }).catch(() => {});
        await mkdir(__DEV_DECK_FOLDER__, { recursive: true });
        const devAdapter = new TauriStorageAdapter(__DEV_DECK_FOLDER__);
        await saveDeckFolder(devAdapter, deck);
        setAdapter(devAdapter);
        // Silent on success (this runs on every `tauri dev` launch, so a
        // status message here would just be permanent menu-bar noise); the
        // folder being adopted is already implied by drop/paste working.
      } catch (err) {
        // Surfaced rather than left as a silent unhandled rejection: this
        // whole path only runs under `tauri dev`, so a failure here (e.g. a
        // missing fs permission) should be visible immediately, not
        // discovered indirectly via drop/paste falling back to base64.
        setStatus(
          `Dev scratch folder setup failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    })();
  });

  /** Load `filename` out of `picked` and adopt both as the current folder/deck (issue #226: a folder may hold several sibling decks). */
  async function openFolderFile(
    picked: TauriStorageAdapter,
    filename: string,
  ): Promise<void> {
    setAdapter(picked);
    setCurrentFile(filename);
    const loaded = await openDeckFolder(picked, filename);
    if (loaded) {
      setSource(loaded.deck);
      setDeck(loaded.deck);
      showStatus(`Opened ${filename} in ${picked.root}`);
    } else {
      // No such file in the picked folder yet: keep whatever deck is already
      // open (e.g. the demo deck) and just adopt the folder as somewhere to
      // save it / copy dropped-in assets into.
      showStatus(
        `${picked.root} has no ${filename} yet -- using the current deck`,
      );
    }
  }

  async function handleOpenFolder(): Promise<void> {
    const picked = await pickFolder();
    if (!picked) return;
    const files = await listDeckFiles(picked);
    if (files.length > 1) {
      setFolderPicker({ adapter: picked, files });
      return;
    }
    await openFolderFile(picked, files[0] ?? DECK_FILENAME);
  }

  async function handlePickDeckFile(filename: string): Promise<void> {
    if (!folderPicker) return;
    const { adapter: picked } = folderPicker;
    setFolderPicker(null);
    await openFolderFile(picked, filename);
  }

  async function handleSave(): Promise<void> {
    if (!adapter) return;
    await saveDeckFolder(adapter, deck, currentFile);
    showStatus(`Saved to ${currentFile} in ${adapter.root}`);
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        overflow: 'hidden',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      {!presentMode && (
        <MenuBar
          navBarRef={setNavBarEl}
          historyRef={setHistoryEl}
          contextRef={setContextEl}
          endRef={setMenuEndEl}
        >
          <button type="button" onClick={() => setShowSource(true)}>
            View source
          </button>
          <button type="button" onClick={enterPresentMode}>
            Present
          </button>

          {isTauriRuntime() && (
            <div
              style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}
            >
              <button type="button" onClick={() => void handleOpenFolder()}>
                Open folder
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={!adapter}
              >
                Save
              </button>
            </div>
          )}
        </MenuBar>
      )}

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        {!presentMode && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              width: '160px',
              borderRight: '1px solid #ddd',
            }}
          >
            <div
              role="tablist"
              aria-label="Sidebar view"
              style={{ display: 'flex', borderBottom: '1px solid #ddd' }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={sidebarView === 'slides'}
                onClick={() => setSidebarView('slides')}
                style={{ flex: 1, padding: '0.4rem' }}
              >
                Slides
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sidebarView === 'elements'}
                onClick={() => setSidebarView('elements')}
                style={{ flex: 1, padding: '0.4rem' }}
              >
                Elements
              </button>
            </div>
            <div
              ref={setSidebarEl}
              style={{
                flex: 1,
                padding: '0.5rem',
                overflowY: 'auto',
              }}
            />
          </div>
        )}

        <div
          style={
            presentMode
              ? {
                  position: 'fixed',
                  inset: 0,
                  background: '#000',
                  zIndex: 1000,
                }
              : {
                  flex: 1,
                  padding: '1.5rem',
                  overflow: 'auto',
                }
          }
        >
          {/* No `deck-embed` class in present mode (see deck-embed.css's doc
              comment): the deck now really does own the whole viewport, so
              @emiljs/core's default 100vw/100dvh fit applies instead of the
              editor's shrunk-to-fit-around-the-chrome sizing. */}
          <div className={presentMode ? undefined : 'deck-embed'}>
            <Deck
              source={source}
              mode="deck"
              onChange={(next) => setDeck(next)}
            >
              {!presentMode && (
                <>
                  <EditorCanvas
                    navBarEl={navBarEl}
                    contextEl={contextEl}
                    selected={selected}
                    onSelectChange={setSelected}
                    editing={editing}
                    onEditingChange={setEditing}
                    onIndexChange={setCurrentIndex}
                    adapter={adapter}
                    folderRoot={adapter?.root ?? null}
                  />
                  <FilmStrip
                    sidebarEl={sidebarView === 'slides' ? sidebarEl : null}
                  />
                  <ElementList
                    sidebarEl={sidebarView === 'elements' ? sidebarEl : null}
                    selected={selected}
                    onSelectChange={setSelected}
                  />
                  <AddElementMenu
                    menuEl={menuEndEl}
                    onSelectChange={setSelected}
                  />
                  <UndoRedoControls historyEl={historyEl} />
                  <ContextualToolbar
                    contextEl={contextEl}
                    selected={selected}
                    editing={editing}
                    adapter={adapter}
                  />
                  {navBarEl &&
                    createPortal(
                      <>
                        <DocumentThemeEditor />
                        <SlidePropertyEditor
                          onPickBackgroundImage={
                            adapter
                              ? () => pickBackgroundImage(adapter)
                              : undefined
                          }
                        />
                      </>,
                      navBarEl,
                    )}
                </>
              )}
            </Deck>
          </div>
        </div>
      </div>

      {showSource && (
        <div
          role="dialog"
          aria-label="Deck source"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => setShowSource(false)}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '8px',
              padding: '1.5rem',
              width: 'min(720px, 90vw)',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ fontSize: '1rem', margin: 0 }}>Deck source</h2>
              <button type="button" onClick={() => setShowSource(false)}>
                Close
              </button>
            </div>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                background: '#f5f5f5',
                padding: '1rem',
                borderRadius: '8px',
                fontSize: '0.8rem',
                margin: 0,
                overflow: 'auto',
              }}
            >
              {sourceLines.map((line, i) => (
                <span
                  key={i}
                  ref={i === currentLine ? currentLineRef : undefined}
                  style={{
                    display: 'block',
                    background: i === currentLine ? '#fff3b0' : undefined,
                  }}
                >
                  {line || ' '}
                </span>
              ))}
            </pre>
          </div>
        </div>
      )}

      {folderPicker && (
        <div
          role="dialog"
          aria-label="Choose deck file"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => setFolderPicker(null)}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: '8px',
              padding: '1.5rem',
              width: 'min(480px, 90vw)',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ fontSize: '1rem', margin: 0 }}>
                This folder has several decks -- choose one to open
              </h2>
              <button type="button" onClick={() => setFolderPicker(null)}>
                Cancel
              </button>
            </div>
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                overflow: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.25rem',
              }}
            >
              {folderPicker.files.map((file) => (
                <li key={file}>
                  <button
                    type="button"
                    onClick={() => void handlePickDeckFile(file)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '0.5rem',
                    }}
                  >
                    {file}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {status && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '1.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            background: '#333',
            color: '#fff',
            padding: '0.6rem 1rem',
            borderRadius: '6px',
            fontSize: '0.85rem',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
            zIndex: 1000,
          }}
        >
          <span>{status}</span>
          <button
            type="button"
            onClick={dismissStatus}
            aria-label="Dismiss"
            style={{
              background: 'none',
              border: 'none',
              color: '#fff',
              cursor: 'pointer',
              fontSize: '1rem',
              lineHeight: 1,
              padding: 0,
            }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
