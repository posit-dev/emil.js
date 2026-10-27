/**
 * Go-to-slide command palette (issue #155): Cmd/Ctrl+K opens a centered
 * search box over the editor. Typing filters the deck's slides by number,
 * title and body (`slideSearch.ts`); arrowing through the results previews each
 * slide on the canvas, Enter keeps the one shown, and Escape (or a click
 * outside) returns to the slide the palette was opened from.
 *
 * Must be mounted inside `<Deck>` (it drives `useEmilDeck().go`). It is a
 * `role="dialog"`, so the shortcut dispatcher already leaves other commands
 * alone while it is open; Cmd/Ctrl+K inside it closes it, like Escape.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEmilDeck } from '@emiljs/react';
import {
  highlightParts,
  queryTerms,
  searchSlides,
  trimSnippet,
} from './slideSearch.js';
import { matchesCommand } from './shortcuts/registry.js';
import './slide-palette.css';

function Highlighted({
  text,
  terms,
}: {
  text: string;
  terms: readonly string[];
}): React.JSX.Element {
  return (
    <>
      {highlightParts(text, terms).map(([part, hit], i) =>
        hit ? <mark key={i}>{part}</mark> : part,
      )}
    </>
  );
}

export function SlidePalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}): React.JSX.Element | null {
  // Mounted only while open, so each opening starts from fresh state.
  return open ? <PaletteBody onClose={onClose} /> : null;
}

function PaletteBody({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { deck, index, go } = useEmilDeck();
  const [query, setQuery] = useState('');
  // Starts on the current slide's row (an empty query lists every slide).
  const [active, setActive] = useState(index);
  const origin = useRef(index);
  const returnFocus = useRef<Element | null>(document.activeElement);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const results = useMemo(
    () => searchSlides(deck.slides, query),
    [deck, query],
  );
  const terms = useMemo(() => queryTerms(query), [query]);
  const current =
    results.length === 0 ? -1 : Math.min(active, results.length - 1);
  const currentSlide = current >= 0 ? results[current]!.index : null;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Preview the highlighted slide on the canvas.
  useEffect(() => {
    if (currentSlide !== null && currentSlide !== index) go(currentSlide);
    // Only a change of highlighted slide should navigate, not `index` itself.
  }, [currentSlide]);

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [current, results]);

  function close(commit: boolean): void {
    if (!commit) go(origin.current);
    onClose();
    const el = returnFocus.current;
    if (el instanceof HTMLElement && el.isConnected) el.focus();
  }

  function move(delta: number): void {
    if (results.length === 0) return;
    setActive((Math.max(current, 0) + delta + results.length) % results.length);
  }

  return createPortal(
    <div
      className="slide-palette__backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close(false);
      }}
    >
      <div
        className="slide-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Go to slide"
        onKeyDown={(e) => {
          // Keep typing away from the deck's own key handling.
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          if (
            e.key === 'Escape' ||
            matchesCommand(e.nativeEvent, 'goToSlide')
          ) {
            e.preventDefault();
            close(false);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            move(1);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            move(-1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            close(true);
          }
        }}
      >
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Go to slide"
          aria-expanded="true"
          aria-controls="slide-palette-results"
          aria-activedescendant={
            current >= 0 ? `slide-palette-option-${current}` : undefined
          }
          placeholder="Go to slide by number, title or text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
        />
        <ul
          ref={listRef}
          id="slide-palette-results"
          role="listbox"
          aria-label="Slides"
        >
          {results.map((hit, n) => (
            <li
              key={hit.index}
              id={`slide-palette-option-${n}`}
              role="option"
              aria-selected={n === current}
              onMouseMove={() => n !== current && setActive(n)}
              onClick={() => {
                setActive(n);
                close(true);
              }}
            >
              <span className="slide-palette__number">{hit.index + 1}</span>
              <span className="slide-palette__text">
                <span className="slide-palette__title">
                  <Highlighted text={hit.title} terms={terms} />
                </span>
                {hit.snippet !== '' && (
                  <span className="slide-palette__snippet">
                    <Highlighted
                      text={trimSnippet(hit.snippet, terms)}
                      terms={terms}
                    />
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <div className="slide-palette__status" aria-live="polite">
          {results.length === 0
            ? 'No matching slides'
            : `${results.length} ${results.length === 1 ? 'slide' : 'slides'}`}
        </div>
      </div>
    </div>,
    document.body,
  );
}
