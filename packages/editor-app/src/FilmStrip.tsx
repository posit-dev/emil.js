/**
 * The left-sidebar slide navigator (issue #121): one scaled-down preview per
 * slide, click-to-jump via `useEmilDeck().go`, with the current slide
 * highlighted. Renders as `children` of `<Deck>` (react.md §2) so it can read
 * `deck`/`index` and drive navigation, but portals its DOM into the sidebar
 * slot `App.tsx` reserves outside `.emiljs`, the same way `EditorCanvas`
 * portals Prev/Next into `MenuBar`'s slot.
 *
 * Each thumbnail renders the real `<Slide>` (not a screenshot — there is no
 * render-to-image utility in the repo) inside its own `.filmstrip-thumb-ref`
 * > `.emiljs` wrapper (deliberately *not* `deck-embed.css`'s `.deck-embed`:
 * that rule shrinks the slide to 75% of its box and centers the remainder,
 * a look meant to give the live editing canvas visible breathing room —
 * exactly wrong for a filmstrip tile, which should fill edge to edge).
 * `filmstrip.css` gives thumbnails their own exact-fit rule instead.
 *
 * That wrapper is deliberately held at a *fixed* `REF_WIDTH`, not the
 * thumbnail's real (much smaller) box: the theme's `font-size` is
 * `cqw`-relative to the nearest `container-type: size` ancestor
 * (`.filmstrip-thumb-ref`), and the exact-fit `zoom` is *also* `cqw` off
 * that same ancestor. Both scale linearly with that ancestor's width, so
 * letting the thumbnail's true tiny width drive both at once compounds them
 * quadratically — text ends up far smaller than the box shrink alone would
 * suggest (confirmed by measuring rendered glyph size at several widths).
 * Rendering at a fixed `REF_WIDTH` keeps that pair proportioned exactly as
 * the live pane is, and a single separate linear `transform: scale` (in
 * `filmstrip.css`, keyed off the thumbnail's *own* `cqw`) shrinks the
 * already-correct rendering down to the actual thumbnail box — `transform`
 * is a paint-time-only operation, so it can't re-enter that compounding.
 */
import { createPortal } from 'react-dom';
import type { Deck as DeckModel } from '@emiljs/core';
import { containerStyleEntries } from '@emiljs/core';
import { Slide, useEmilDeck } from '@emiljs/react';
import './filmstrip.css';

const REF_WIDTH = 640;

function containerStyle(deck: DeckModel): React.CSSProperties | undefined {
  const entries = containerStyleEntries(deck);
  return entries.length
    ? (Object.fromEntries(entries) as React.CSSProperties)
    : undefined;
}

export function FilmStrip({
  sidebarEl,
}: {
  sidebarEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { deck, index, go } = useEmilDeck();

  if (!sidebarEl) return null;

  const aspect = deck.frontmatter.aspect ?? 1.7778;

  return createPortal(
    <div
      role="list"
      aria-label="Slides"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
    >
      {deck.slides.map((slide, i) => {
        const active = i === index;
        return (
          <button
            key={slide.id}
            type="button"
            role="listitem"
            aria-label={`Slide ${i + 1}`}
            aria-current={active ? 'true' : undefined}
            onClick={() => go(i)}
            className="filmstrip-thumb"
            style={{
              aspectRatio: String(aspect),
              border: active ? '2px solid #3b82f6' : '1px solid #ddd',
            }}
          >
            <div
              className="filmstrip-thumb-scaler"
              style={{ width: REF_WIDTH, height: REF_WIDTH / aspect }}
            >
              <div className="filmstrip-thumb-ref">
                <div
                  className="emiljs"
                  data-mode="scroll"
                  style={containerStyle(deck)}
                >
                  <Slide slide={slide} index={i} total={deck.slides.length} />
                </div>
              </div>
            </div>
          </button>
        );
      })}
    </div>,
    sidebarEl,
  );
}
