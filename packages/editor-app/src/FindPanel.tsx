/**
 * Deck-wide find and replace (issue #143): a floating panel over the editor.
 * Matching and splicing live in `@emiljs/editor`'s `search` module and operate
 * on each slide's block text; replacements are written back through the
 * deck's own `editSlide`/`editSlides` seam, so undo, save and round-tripping
 * are the same as for any other edit, and "Replace all" is one undo step.
 *
 * Selecting a match navigates to its slide and selects its block. It must be
 * mounted after `EditorCanvas`: that clears the selection in an effect when
 * the slide changes, and this panel's effect has to run after it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DEFAULT_FIND_OPTIONS,
  compileQuery,
  findInDeck,
  findSlideEl,
  replaceMatches,
  type FindMatch,
  type FindOptions,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';

export interface FindRequest {
  /** Show the replace row. */
  replace: boolean;
  /** Bumped on every request, so asking again refocuses the query field. */
  nonce: number;
}

const FIND_HIGHLIGHT = 'find-match';

/** A range over the `rank`th match of `re` in an element's rendered text, clamped to the last one. */
function nthMatchRange(root: Element, re: RegExp, rank: number): Range | null {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push(n as Text);
  }
  const text = nodes.map((n) => n.data).join('');
  const hits = [...text.matchAll(re)].filter((m) => m[0] !== '');
  const hit = hits[Math.min(rank, hits.length - 1)];
  if (!hit) return null;
  const locate = (offset: number): [Text, number] | null => {
    let seen = 0;
    for (const node of nodes) {
      if (offset <= seen + node.length) return [node, offset - seen];
      seen += node.length;
    }
    return null;
  };
  const start = locate(hit.index);
  const end = locate(hit.index + hit[0].length);
  if (!start || !end) return null;
  const range = document.createRange();
  range.setStart(...start);
  range.setEnd(...end);
  return range;
}

/** A line trimmed around the match, with the match split out for highlighting. */
function snippet(match: FindMatch): [string, string, string] {
  const before = match.lineText.slice(0, match.start);
  const after = match.lineText.slice(match.end);
  return [
    before.length > 24 ? `…${before.slice(-24)}` : before,
    match.text,
    after.length > 40 ? `${after.slice(0, 40)}…` : after,
  ];
}

export function FindPanel({
  request,
  onClose,
  onSelectChange,
}: {
  request: FindRequest | null;
  onClose: () => void;
  onSelectChange: (anchor: string | null) => void;
}): React.JSX.Element | null {
  const { deck, index, rootEl, go, editSlide, editSlides } = useEmilDeck();
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [showReplace, setShowReplace] = useState(false);
  const [options, setOptions] = useState<FindOptions>(DEFAULT_FIND_OPTIONS);
  const [active, setActive] = useState(0);
  const queryRef = useRef<HTMLInputElement | null>(null);
  const [pending, setPending] = useState<{
    slide: number;
    anchor: string;
  } | null>(null);

  useEffect(() => {
    if (!request) return;
    setShowReplace(request.replace);
    queryRef.current?.focus();
    queryRef.current?.select();
  }, [request]);

  const invalid =
    query !== '' && options.regex && compileQuery(query, options) === null;
  const matches = useMemo(
    () => findInDeck(deck.slides, query, options),
    [deck, query, options],
  );
  const current =
    matches.length === 0 ? -1 : Math.min(active, matches.length - 1);

  // Select the block once the canvas has landed on the match's slide.
  useEffect(() => {
    if (pending && pending.slide === index) {
      onSelectChange(pending.anchor);
      setPending(null);
    }
  }, [pending, index, onSelectChange]);

  // Highlight the current match on the canvas (CSS Custom Highlight API, so
  // the slide's DOM is untouched). The rendered text differs from the source
  // (`**` and `# ` are gone), so the match is found again in the block's text
  // as the nth hit, n being its rank among that block's source matches.
  const currentMatch = current >= 0 ? matches[current] : undefined;
  const highlightKey = currentMatch
    ? `${currentMatch.slide}:${currentMatch.anchor}:${
        matches
          .slice(0, current)
          .filter(
            (m) =>
              m.slide === currentMatch.slide &&
              m.anchor === currentMatch.anchor,
          ).length
      }`
    : null;
  useEffect(() => {
    const registry = typeof CSS !== 'undefined' ? CSS.highlights : undefined;
    if (
      !registry ||
      !request ||
      !currentMatch ||
      currentMatch.slide !== index
    ) {
      registry?.delete(FIND_HIGHLIGHT);
      return;
    }
    const re = compileQuery(query, options);
    const slide = deck.slides[currentMatch.slide];
    const frame = requestAnimationFrame(() => {
      const sectionEl = slide ? findSlideEl(rootEl, slide.id) : null;
      const blockEl = sectionEl?.querySelector(
        `[data-emiljs-anchor="${currentMatch.anchor}"]`,
      );
      if (!re || !blockEl) return;
      const rank = Number(highlightKey!.split(':')[2]);
      const range = nthMatchRange(blockEl, re, rank);
      if (range) registry.set(FIND_HIGHLIGHT, new Highlight(range));
      else registry.delete(FIND_HIGHLIGHT);
    });
    return () => {
      cancelAnimationFrame(frame);
      registry.delete(FIND_HIGHLIGHT);
    };
    // `highlightKey` already captures which match is current.
  }, [highlightKey, index, deck, rootEl, query, options, request]);

  if (!request) return null;

  function reveal(n: number): void {
    const match = matches[n];
    if (!match) return;
    setActive(n);
    setPending({ slide: match.slide, anchor: match.anchor });
    go(match.slide);
  }

  function step(delta: number): void {
    if (matches.length === 0) return;
    reveal((Math.max(current, 0) + delta + matches.length) % matches.length);
  }

  function replaceCurrent(): void {
    const match = matches[current];
    if (!match) return;
    const slide = deck.slides[match.slide]!;
    editSlide(
      match.slide,
      replaceMatches(slide.source, [match], replacement, options),
    );
    // The match list is recomputed from the edited deck; the next match now
    // sits at the same position, so the cursor stays put.
  }

  function replaceAll(): void {
    const edits: { index: number; source: string }[] = [];
    const bySlide = new Map<number, FindMatch[]>();
    for (const match of matches) {
      bySlide.set(match.slide, [...(bySlide.get(match.slide) ?? []), match]);
    }
    for (const [slideIndex, slideMatches] of bySlide) {
      const before = deck.slides[slideIndex]!.source;
      const source = replaceMatches(before, slideMatches, replacement, options);
      // A slide whose matches are all locked comes back unchanged: no edit.
      if (source !== before) edits.push({ index: slideIndex, source });
    }
    if (edits.length > 0) editSlides(edits);
  }

  function toggle(key: keyof FindOptions): void {
    setOptions((o) => ({ ...o, [key]: !o[key] }));
    setActive(0);
  }

  const status = invalid
    ? 'Invalid pattern'
    : query === ''
      ? ''
      : matches.length === 0
        ? 'No results'
        : `${current + 1} of ${matches.length}`;

  // Portaled to `body`: the canvas viewport pans on a native `wheel` listener
  // (and `preventDefault`s it), which would also catch a scroll over a panel
  // rendered inside it, moving the slide and blocking the results list's own
  // scrolling.
  return createPortal(
    <div
      className="find-panel"
      role="search"
      aria-label="Find in deck"
      onKeyDown={(e) => {
        // Keep typing away from the deck's own key handling.
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="find-panel__row">
        <input
          ref={queryRef}
          type="text"
          aria-label="Find"
          aria-invalid={invalid}
          placeholder="Find"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              step(e.shiftKey ? -1 : 1);
            }
          }}
        />
        <span className="find-panel__status" aria-live="polite">
          {status}
        </span>
        <button
          type="button"
          aria-label="Previous match"
          disabled={matches.length === 0}
          onClick={() => step(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          aria-label="Next match"
          disabled={matches.length === 0}
          onClick={() => step(1)}
        >
          ↓
        </button>
        <button type="button" aria-label="Close find" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="find-panel__row">
        <button
          type="button"
          aria-pressed={options.caseSensitive}
          title="Match case"
          onClick={() => toggle('caseSensitive')}
        >
          Aa
        </button>
        <button
          type="button"
          aria-pressed={options.wholeWord}
          title="Whole word"
          onClick={() => toggle('wholeWord')}
        >
          ab
        </button>
        <button
          type="button"
          aria-pressed={options.regex}
          title="Regular expression"
          onClick={() => toggle('regex')}
        >
          .*
        </button>
        <button
          type="button"
          aria-expanded={showReplace}
          onClick={() => setShowReplace((v) => !v)}
        >
          Replace
        </button>
      </div>
      {showReplace && (
        <div className="find-panel__row">
          <input
            type="text"
            aria-label="Replace with"
            placeholder="Replace with"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                replaceCurrent();
              }
            }}
          />
          <button
            type="button"
            disabled={matches.length === 0 || !!matches[current]?.locked}
            title={
              matches[current]?.locked
                ? 'This match is in a locked element'
                : undefined
            }
            onClick={replaceCurrent}
          >
            Replace
          </button>
          <button
            type="button"
            disabled={matches.every((match) => match.locked)}
            onClick={replaceAll}
          >
            Replace all
          </button>
        </div>
      )}
      {matches.length > 0 && (
        <ul className="find-panel__results" aria-label="Results">
          {matches.map((match, n) => {
            const [before, hit, after] = snippet(match);
            return (
              <li key={`${match.slide}:${match.line}:${match.start}`}>
                <button
                  type="button"
                  aria-current={n === current}
                  onClick={() => reveal(n)}
                >
                  <span className="find-panel__slide">{match.slide + 1}</span>
                  <span>
                    {before}
                    <mark>{hit}</mark>
                    {after}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>,
    document.body,
  );
}
