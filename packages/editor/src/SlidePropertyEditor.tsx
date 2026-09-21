/**
 * M7.a — selection + property edits (editor.md §3, ROADMAP Stage 7). Selects a
 * slide by its stable `s{n}` id (element-level selection is deferred to M7.c,
 * pending the anchor scheme) and edits its `class`/`variant`/`background`
 * through `@emiljs/react`'s `editSlideConfig`, which round-trips the whole
 * deck through `serialize`/`parse` (DESIGN 3, 5.8: never regex-patching).
 *
 * Renders as `children` of `<Deck>` (react.md §2): inside the deck context,
 * outside the `.emiljs` contract container, so this UI never pollutes the
 * emitted DOM.
 */
import { useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import { formatTokenField, parseTokenField } from './tokens.js';

export interface SlidePropertyEditorProps {
  /** Selected slide index; defaults to the deck's current nav index. */
  index?: number;
}

export function SlidePropertyEditor({
  index,
}: SlidePropertyEditorProps): React.JSX.Element {
  const { deck, index: navIndex, editSlideConfig } = useEmilDeck();
  const [selected, setSelected] = useState<number | null>(null);
  const activeIndex = selected ?? index ?? navIndex;
  const slide = deck.slides[activeIndex];

  if (!slide) {
    throw new Error(`SlidePropertyEditor: no slide at index ${activeIndex}`);
  }

  return (
    <form
      aria-label="Slide properties"
      onSubmit={(e) => e.preventDefault()}
      style={{ display: 'grid', gap: '0.5rem' }}
    >
      <label>
        Slide
        <select
          value={activeIndex}
          onChange={(e) => setSelected(Number(e.target.value))}
        >
          {deck.slides.map((s, i) => (
            <option key={s.id} value={i}>
              {s.id}
            </option>
          ))}
        </select>
      </label>

      <label>
        Class
        <input
          type="text"
          defaultValue={formatTokenField(slide.config.class)}
          key={`class-${slide.id}`}
          onBlur={(e) =>
            editSlideConfig(activeIndex, {
              class: parseTokenField(e.target.value),
            })
          }
        />
      </label>

      <label>
        Variant
        <input
          type="text"
          defaultValue={formatTokenField(slide.config.variant)}
          key={`variant-${slide.id}`}
          onBlur={(e) =>
            editSlideConfig(activeIndex, {
              variant: parseTokenField(e.target.value),
            })
          }
        />
      </label>

      <label>
        Background
        <input
          type="text"
          defaultValue={slide.config.background ?? ''}
          key={`background-${slide.id}`}
          onBlur={(e) =>
            editSlideConfig(activeIndex, {
              background: e.target.value.trim() || undefined,
            })
          }
        />
      </label>
    </form>
  );
}
