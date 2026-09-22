/**
 * The canvas editor app (plan Phase 2/3): a live @emiljs/react deck with the
 * selection-driven canvas (EditorCanvas).
 *
 * Open folder/Save (Phase 3) only appear under the Tauri desktop shell
 * (`isTauriRuntime`): a plain browser tab has no folder-scoped storage
 * adapter yet (that's a later phase's File System Access API/OPFS work), so
 * the source stays the hardcoded starter deck there, same as before Phase 3.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { parse } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import './deck-embed.css';
import { EditorCanvas } from './EditorCanvas.js';
import { MenuBar } from './MenuBar.js';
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
`;

export function App(): React.JSX.Element {
  const [source, setSource] = useState<string | DeckModel>(INITIAL_SOURCE);
  const [deck, setDeck] = useState<DeckModel>(() => parse(INITIAL_SOURCE));
  const [adapter, setAdapter] = useState<TauriStorageAdapter | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [navBarEl, setNavBarEl] = useState<HTMLDivElement | null>(null);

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
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <MenuBar navBarRef={setNavBarEl}>
        {isTauriRuntime() && (
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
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
      </MenuBar>

      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div style={{ width: '56px', borderRight: '1px solid #ddd' }} />

        <div
          style={{
            flex: 1,
            padding: '1.5rem',
            overflow: 'auto',
          }}
        >
          <div className="deck-embed">
            <Deck source={source} mode="deck" onChange={(next) => setDeck(next)}>
              <EditorCanvas navBarEl={navBarEl} />
            </Deck>
          </div>
        </div>
      </div>
    </div>
  );
}
