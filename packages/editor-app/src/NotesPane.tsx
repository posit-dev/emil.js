/**
 * The speaker-notes pane (issue #142, SPEC A42): a textarea under the canvas
 * bound to the current slide's `::: notes` block. The notes stay in the slide's
 * own source, so this reads and writes them through `@emiljs/core`'s
 * `slideNotes`/`setSlideNotes` and the deck's own `editSlide` seam: undo, save
 * and round-tripping are the same as for any other edit.
 *
 * Edits are held in a local draft and committed when the textarea loses focus
 * (and when the slide changes or the pane unmounts), not per keystroke: one
 * edit is then one undo step, as with in-place text editing on the canvas.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { setSlideNotes, slideNotes } from '@emiljs/core';
import { useEmilDeck } from '@emiljs/react';

export function NotesPane({
  notesEl,
}: {
  /** Portal target under the canvas. */
  notesEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { deck, index, editSlide } = useEmilDeck();
  const source = deck.slides[index]?.source ?? '';
  const saved = useMemo(() => slideNotes(source), [source]);
  const [draft, setDraft] = useState(saved);
  const dirty = useRef(false);

  // Follow the stored notes: a different slide, or an edit (undo, say) that
  // changed them from outside the pane, replaces the draft.
  useEffect(() => {
    setDraft(saved);
    dirty.current = false;
  }, [index, saved]);

  // The latest values for the commit that runs on unmount, where closing over
  // them would see stale ones.
  const latest = useRef({ draft, saved, source, index, editSlide });
  latest.current = { draft, saved, source, index, editSlide };

  const commit = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    const { draft, saved, source, index, editSlide } = latest.current;
    if (draft.trim() !== saved) editSlide(index, setSlideNotes(source, draft));
  }, []);

  // Commit on unmount (switching to present mode, closing the deck).
  useEffect(() => commit, [commit]);

  if (!notesEl) return null;

  return createPortal(
    <details className="notes-pane" open>
      <summary>Speaker notes</summary>
      <textarea
        aria-label={`Speaker notes for slide ${index + 1}`}
        placeholder="Notes for this slide, in Markdown. Only you see them."
        rows={4}
        value={draft}
        onChange={(e) => {
          dirty.current = true;
          setDraft(e.target.value);
        }}
        onBlur={commit}
      />
    </details>,
    notesEl,
  );
}
