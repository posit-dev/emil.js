/**
 * M7.c — in-place text editing (editor.md §3, ROADMAP Stage 7). Renders one
 * text field per top-level block anchor (contract SPEC A12) in a slide, and
 * writes an edit back by splicing the block's line range in the slide's
 * source and handing the result to `@emiljs/react`'s `editSlide` (the same
 * body write-back M4.c already provides) -- never regex-patching.
 *
 * Renders as `children` of `<Deck>` (react.md §2): inside the deck context,
 * outside the `.emiljs` contract container.
 */
import { useEmilDeck } from '@emiljs/react';
import { blockText, replaceBlockText } from './blocks.js';

export interface BlockTextEditorProps {
  /** Slide index to edit; defaults to the deck's current nav index. */
  index?: number;
}

export function BlockTextEditor({
  index,
}: BlockTextEditorProps): React.JSX.Element {
  const { deck, index: navIndex, editSlide } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const slide = deck.slides[activeIndex];

  if (!slide) {
    throw new Error(`BlockTextEditor: no slide at index ${activeIndex}`);
  }

  return (
    <form
      aria-label="Slide block text"
      onSubmit={(e) => e.preventDefault()}
      style={{ display: 'grid', gap: '0.5rem' }}
    >
      {slide.blocks.map((block) => (
        <label key={`${slide.id}-${block.anchor}`}>
          {`Block ${block.anchor}`}
          <textarea
            defaultValue={blockText(slide.source, block)}
            onBlur={(e) => {
              const next = replaceBlockText(
                slide.source,
                block,
                e.target.value,
              );
              if (next !== slide.source) editSlide(activeIndex, next);
            }}
          />
        </label>
      ))}
    </form>
  );
}
