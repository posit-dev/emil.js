/**
 * Assembles @emiljs/editor's building blocks into one selection-driven
 * canvas: clicking a block selects it (DragResizeOverlay's controlled
 * `selected`/`onSelect`), double-clicking a selected block swaps in
 * BlockTextEditor for just that block (`onEditRequest`), and Escape or the
 * Deselect button clears the selection. Slide navigation uses
 * `useEmilDeck`'s `next`/`prev`, the same nav state `@emiljs/runtime` drives
 * in deck mode.
 *
 * Renders as `children` of `<Deck>` (react.md §2), so it can read/write the
 * deck via `useEmilDeck` alongside the components it renders.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEmilDeck } from '@emiljs/react';
import {
  BlockTextEditor,
  DragResizeOverlay,
  resetPositionAttrs,
} from '@emiljs/editor';

export function EditorCanvas({
  navBarEl,
}: {
  navBarEl: HTMLDivElement | null;
}): React.JSX.Element {
  const { deck, index, total, next, prev, editSlide } = useEmilDeck();
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editPoint, setEditPoint] = useState<{ x: number; y: number } | null>(
    null,
  );

  // A different slide's block anchors aren't this slide's; drop a stale
  // selection rather than risk editing/dragging the wrong block.
  useEffect(() => {
    setSelected(null);
    setEditing(false);
    setEditPoint(null);
  }, [index]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        setSelected(null);
        setEditing(false);
        setEditPoint(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // A block's own handle reports its anchor via DragResizeOverlay's
  // onSelect/beginDrag; anywhere else (the rest of the slide, or the
  // letterboxed background around it) has no such handle, so a pointerdown
  // that doesn't land on one means the user clicked outside every element.
  // While editing, a click inside the block's own (now contentEditable) DOM
  // node is a normal "place the cursor"/"select text" click, not a click
  // outside -- it must not exit edit mode, or BlockTextEditor's cleanup
  // would immediately un-edit the element the instant the user tries to
  // click into it (#129).
  useEffect(() => {
    function onPointerDown(e: PointerEvent): void {
      const target = e.target as Element | null;
      if (navBarEl && target && navBarEl.contains(target)) return;
      if (target?.closest('[aria-label^="Position "]')) return;
      if (editing && selected != null) {
        if (target?.closest(`[data-emiljs-anchor="${selected}"]`)) return;
      }
      setSelected(null);
      setEditing(false);
      setEditPoint(null);
    }
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [editing, selected, navBarEl]);

  return (
    <>
      {navBarEl &&
        createPortal(
          <>
            <button type="button" onClick={prev} disabled={index === 0}>
              Prev slide
            </button>
            <span>
              Slide {index + 1} / {total}
            </span>
            <button type="button" onClick={next} disabled={index === total - 1}>
              Next slide
            </button>
            <button
              type="button"
              onClick={() => {
                setSelected(null);
                setEditing(false);
                setEditPoint(null);
              }}
              disabled={selected == null}
            >
              Deselect
            </button>
            <button
              type="button"
              onClick={() => {
                const block = deck.slides[index]?.blocks.find(
                  (b) => b.anchor === selected,
                );
                if (!block) return;
                const slide = deck.slides[index]!;
                const next = resetPositionAttrs(slide.source, block);
                if (next !== slide.source) editSlide(index, next);
              }}
              disabled={selected == null}
            >
              Reset position
            </button>
          </>,
          navBarEl,
        )}

      <DragResizeOverlay
        index={index}
        selected={selected}
        onSelect={setSelected}
        onEditRequest={(anchor, point) => {
          setSelected(anchor);
          setEditing(true);
          setEditPoint(point);
        }}
        editingAnchor={editing ? selected : null}
      />

      {editing && selected != null && (
        <BlockTextEditor
          index={index}
          anchor={selected}
          caretPoint={editPoint}
          onDone={() => setEditing(false)}
        />
      )}
    </>
  );
}
