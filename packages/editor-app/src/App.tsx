/**
 * The canvas editor app (plan Phase 2): a live @emiljs/react deck with the
 * selection-driven canvas (EditorCanvas) plus a side panel for slide-level
 * properties (SlidePropertyEditor) and the folder-deck asset scan
 * (@emiljs/core.extractAssetRefs) so the paths a save would need to carry
 * alongside the deck's `.md` are visible while editing. Storage (reading a
 * folder into this source, writing it back out) is Phase 3's job; this app
 * only holds the in-memory document model.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { extractAssetRefs, parse, serialize } from '@emiljs/core';
import { SlidePropertyEditor } from '@emiljs/editor';
import { Deck } from '@emiljs/react';
import { EditorCanvas } from './EditorCanvas.js';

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
  const [deck, setDeck] = useState<DeckModel>(() => parse(INITIAL_SOURCE));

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
        <Deck
          source={INITIAL_SOURCE}
          mode="scroll"
          onChange={(next) => setDeck(next)}
        >
          <EditorCanvas />
        </Deck>
      </div>

      <div style={{ display: 'grid', gap: '1rem' }}>
        <section>
          <h2 style={{ fontSize: '1rem' }}>Slide properties</h2>
          <SlidePropertyEditor />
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
