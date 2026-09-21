/**
 * A playground for @emiljs/editor (Stage 7, M7.a/M7.c/M7.b): a live
 * @emiljs/react deck with SlidePropertyEditor, BlockTextEditor, and
 * DragResizeOverlay mounted as children, plus a live view of the serialized
 * source so every edit's write-back diff is visible immediately. Not part of
 * any package's public surface -- just a hands-on way to try what's built so
 * far.
 */
import { serialize } from '@emiljs/core';
import type { Deck as DeckModel } from '@emiljs/core';
import {
  BlockTextEditor,
  DragResizeOverlay,
  SlidePropertyEditor,
} from '@emiljs/editor';
import { Deck } from '@emiljs/react';
import { useState } from 'react';

const INITIAL_SOURCE = `# Welcome to the emil.js editor demo

Edit this text below, or try the class/variant/background fields.

***

---
class: highlight
---

# Second slide

- Try editing this list
- Or this slide's properties
`;

export function App(): React.JSX.Element {
  const [deck, setDeck] = useState<DeckModel | null>(null);

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) 360px',
        gap: '1.5rem',
        padding: '1.5rem',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        alignItems: 'start',
      }}
    >
      <div>
        <h1 style={{ fontSize: '1.1rem' }}>emil.js editor demo</h1>
        <p style={{ color: '#555' }}>
          Edit a slide&apos;s text or properties below, or drag/resize a block
          directly on the slide. Every change writes back through{' '}
          <code>@emiljs/core.parse</code>/<code>serialize</code> -- watch the
          source panel on the right update.
        </p>

        <Deck
          source={INITIAL_SOURCE}
          mode="scroll"
          onChange={(next) => setDeck(next)}
        >
          <DragResizeOverlay />
          <div
            style={{
              marginTop: '1rem',
              padding: '1rem',
              border: '1px solid #ddd',
              borderRadius: '8px',
              display: 'grid',
              gap: '1rem',
            }}
          >
            <section>
              <h2 style={{ fontSize: '1rem' }}>Slide properties (M7.a)</h2>
              <SlidePropertyEditor />
            </section>
            <section>
              <h2 style={{ fontSize: '1rem' }}>Slide text (M7.c)</h2>
              <BlockTextEditor />
            </section>
            <section>
              <h2 style={{ fontSize: '1rem' }}>Drag/resize (M7.b)</h2>
              <p style={{ color: '#555', margin: 0 }}>
                Drag a dashed box on the slide to move it, or drag a corner
                handle to resize it.
              </p>
            </section>
          </div>
        </Deck>
      </div>

      <div>
        <h2 style={{ fontSize: '1rem' }}>Live serialized source</h2>
        <pre
          style={{
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            background: '#f5f5f5',
            padding: '1rem',
            borderRadius: '8px',
            fontSize: '0.8rem',
            maxHeight: '80vh',
            overflow: 'auto',
          }}
        >
          {deck ? serialize(deck) : INITIAL_SOURCE}
        </pre>
      </div>
    </div>
  );
}
