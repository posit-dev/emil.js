/**
 * The canvas editor app (plan Phase 2/3): a live @emiljs/react deck with the
 * selection-driven canvas (EditorCanvas) plus a side panel for slide-level
 * properties (SlidePropertyEditor) and the folder-deck asset scan
 * (@emiljs/core.extractAssetRefs) so the paths a save would need to carry
 * alongside the deck's `.md` are visible while editing.
 *
 * Open folder/Save (Phase 3) only appear under the Tauri desktop shell
 * (`isTauriRuntime`): a plain browser tab has no folder-scoped storage
 * adapter yet (that's a later phase's File System Access API/OPFS work), so
 * the source stays the hardcoded starter deck there, same as before Phase 3.
 *
 * `SlidePropertyEditor` calls `useEmilDeck()`, so it must render as a
 * descendant of `<Deck>` (react.md §2) even though it's visually placed in
 * the sidebar, outside `<Deck>`'s own left-column position: it's rendered as
 * one of `<Deck>`'s `children` (giving it context) and portaled into a
 * sidebar mount point via `createPortal` (giving it the right DOM position).
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { Deck as DeckModel } from '@emiljs/core';
import { extractAssetRefs, parse, serialize } from '@emiljs/core';
import { SlidePropertyEditor } from '@emiljs/editor';
import { Deck } from '@emiljs/react';
import { EditorCanvas } from './EditorCanvas.js';
import { loadDeckFolder, saveDeckFolder } from './storage/deckFolder.js';
import {
  isTauriRuntime,
  pickFolder,
  type TauriStorageAdapter,
} from './storage/tauriAdapter.js';

const INITIAL_SOURCE = `# Welcome to the emil.js canvas editor

Click a block, drag or resize it, or double-click to edit its text.

***

---
class: highlight
background: url(assets/cover.jpg)
---

# Second slide

- Try dragging this list
- Or editing the slide's properties on the right
`;

export function App(): React.JSX.Element {
  const [source, setSource] = useState<string | DeckModel>(INITIAL_SOURCE);
  const [deck, setDeck] = useState<DeckModel>(() => parse(INITIAL_SOURCE));
  const [adapter, setAdapter] = useState<TauriStorageAdapter | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);

  async function handleOpenFolder(): Promise<void> {
    const picked = await pickFolder();
    if (!picked) return;
    const { deck: loaded } = await loadDeckFolder(picked);
    setAdapter(picked);
    setSource(loaded);
    setDeck(loaded);
    setStatus(`Opened ${picked.root}`);
  }

  async function handleSave(): Promise<void> {
    if (!adapter) return;
    await saveDeckFolder(adapter, deck);
    setStatus(`Saved to ${adapter.root}`);
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 320px',
        gap: '1.5rem',
        padding: '1.5rem',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        alignItems: 'start',
      }}
    >
      <div>
        <h1 style={{ fontSize: '1.1rem' }}>emil.js editor</h1>

        {isTauriRuntime() && (
          <div
            style={{
              display: 'flex',
              gap: '0.5rem',
              alignItems: 'center',
              padding: '0.5rem 0',
            }}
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
            {status && <span style={{ color: '#555' }}>{status}</span>}
          </div>
        )}

        <Deck source={source} mode="scroll" onChange={(next) => setDeck(next)}>
          <EditorCanvas />
          {sidebarEl && createPortal(<SlidePropertyEditor />, sidebarEl)}
        </Deck>
      </div>

      <div style={{ display: 'grid', gap: '1rem' }}>
        <section>
          <h2 style={{ fontSize: '1rem' }}>Slide properties</h2>
          <div ref={setSidebarEl} />
        </section>

        <section>
          <h2 style={{ fontSize: '1rem' }}>Folder assets referenced</h2>
          <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
            {extractAssetRefs(deck).map((ref) => (
              <li key={ref}>
                <code>{ref}</code>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 style={{ fontSize: '1rem' }}>Live serialized source</h2>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              background: '#f5f5f5',
              padding: '1rem',
              borderRadius: '8px',
              fontSize: '0.8rem',
              maxHeight: '50vh',
              overflow: 'auto',
            }}
          >
            {serialize(deck)}
          </pre>
        </section>
      </div>
    </div>
  );
}
