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
import { useRef, useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import {
  CLASS_GROUPS,
  formatTokenField,
  parseTokenField,
  splitKnownAndExtra,
} from './tokens.js';

export interface SlidePropertyEditorProps {
  /** Selected slide index; defaults to the deck's current nav index. */
  index?: number;
}

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

/**
 * The `class` field as a collapsed-by-default dropdown (`<details>`/
 * `<summary>`): a checkbox per bucketed `CLASSES` entry, plus the free-text
 * "Other classes" escape hatch, all in one popover panel so the toolbar row
 * only spends space on the closed summary. Keyed by `slide.id` from the
 * parent so switching slides remounts this component's own `count` state and
 * uncontrolled inputs together, rather than needing an effect to resync them.
 */
function ClassField({
  known,
  extra,
  onCommit,
}: {
  known: string[];
  extra: string[];
  onCommit: (classes: string[] | undefined) => void;
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const extraRef = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState(known.length + extra.length);

  const commit = () => {
    const checked = containerRef.current
      ? Array.from(
          containerRef.current.querySelectorAll<HTMLInputElement>(
            'input[type="checkbox"]:checked',
          ),
          (el) => el.value,
        )
      : [];
    const extraTokens = extraRef.current
      ? (parseTokenField(extraRef.current.value) ?? [])
      : [];
    const merged = [...checked, ...extraTokens];
    setCount(merged.length);
    onCommit(merged.length ? merged : undefined);
  };

  return (
    <details style={{ position: 'relative' }}>
      <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
        Class{count ? ` (${count})` : ''}
      </summary>
      <div
        ref={containerRef}
        style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          zIndex: 100,
          display: 'flex',
          gap: '0.75rem',
          background: '#fff',
          border: '1px solid #ccc',
          borderRadius: '4px',
          padding: '0.5rem',
          marginTop: '0.25rem',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
        }}
      >
        {CLASS_GROUPS.map((group) => (
          <div
            key={group.label}
            style={{ display: 'flex', flexDirection: 'column' }}
          >
            <span style={{ fontSize: '0.7rem', color: '#666' }}>
              {group.label}
            </span>
            {group.classes.map((c) => (
              <label
                key={c}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  whiteSpace: 'nowrap',
                }}
              >
                <input
                  type="checkbox"
                  value={c}
                  defaultChecked={known.includes(c)}
                  onChange={commit}
                />
                {c}
              </label>
            ))}
          </div>
        ))}

        <label style={fieldStyle}>
          Other classes
          <input
            type="text"
            ref={extraRef}
            defaultValue={formatTokenField(extra)}
            onBlur={commit}
          />
        </label>
      </div>
    </details>
  );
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

  const { known: knownClasses, extra: extraClasses } = splitKnownAndExtra(
    slide.config.class,
  );

  return (
    <form
      aria-label="Slide properties"
      onSubmit={(e) => e.preventDefault()}
      style={{
        display: 'flex',
        gap: '0.75rem',
        alignItems: 'flex-start',
        fontSize: '0.85rem',
      }}
    >
      <label style={fieldStyle}>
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

      <ClassField
        key={`class-${slide.id}`}
        known={knownClasses}
        extra={extraClasses}
        onCommit={(classes) => editSlideConfig(activeIndex, { class: classes })}
      />

      <label style={fieldStyle}>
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

      <label style={fieldStyle}>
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
