/**
 * M7.c — in-place text editing (editor.md §3, ROADMAP Stage 7). Renders one
 * text field per top-level block anchor (contract SPEC A12) in a slide, and
 * writes an edit back by splicing the block's line range in the slide's
 * source and handing the result to `@emiljs/react`'s `editSlide` (the same
 * body write-back M4.c already provides) -- never regex-patching.
 *
 * Renders as `children` of `<Deck>` (react.md §2): inside the deck context,
 * outside the `.emiljs` contract container.
 *
 * By default every block in the slide gets a field. Passing `anchor` scopes
 * the editor to that one block instead (a single-block "edit mode" a caller
 * can swap in on a double-click, e.g. from `DragResizeOverlay`'s
 * `onEditRequest`); `onDone` fires once the commit-on-blur write-back runs,
 * so the caller can leave edit mode.
 */
import { useEmilDeck } from '@emiljs/react';
import { blockText, replaceBlockText } from './blocks.js';

export interface BlockTextEditorProps {
  /** Slide index to edit; defaults to the deck's current nav index. */
  index?: number;
  /** Restrict editing to a single block anchor instead of every block in the slide. */
  anchor?: string;
  /** Called after the field blurs and any write-back has been committed. */
  onDone?: () => void;
}

export function BlockTextEditor({
  index,
  anchor,
  onDone,
}: BlockTextEditorProps): React.JSX.Element {
  const { deck, index: navIndex, editSlide } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const slide = deck.slides[activeIndex];

  if (!slide) {
    throw new Error(`BlockTextEditor: no slide at index ${activeIndex}`);
  }

  const blocks =
    anchor != null
      ? slide.blocks.filter((block) => block.anchor === anchor)
      : slide.blocks;

  return (
    <form
      aria-label="Slide block text"
      onSubmit={(e) => e.preventDefault()}
      style={{ display: 'grid', gap: '0.5rem' }}
    >
      {blocks.map((block) => (
        <label key={`${slide.id}-${block.anchor}`}>
          {`Block ${block.anchor}`}
          <textarea
            autoFocus={anchor != null}
            defaultValue={blockText(slide.source, block)}
            onBlur={(e) => {
              const next = replaceBlockText(
                slide.source,
                block,
                e.target.value,
              );
              if (next !== slide.source) editSlide(activeIndex, next);
              onDone?.();
            }}
          />
        </label>
      ))}
    </form>
  );
}
