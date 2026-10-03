/**
 * The "layout" menu (issue #271): a button, portaled to the top menu bar's
 * rightmost slot alongside `AddElementMenu`, that opens a grid of the active
 * theme's named layout skeletons (SPEC A27) as live thumbnails. Picking one
 * inserts that skeleton as a whole new slide immediately after the current
 * one (`useEmilDeck().insertSlideAfter`, a narrow slice of issue #126's
 * fuller add/delete/duplicate-slide feature built just for this).
 *
 * The template deck is the bundled `default` theme's `default.template.md`
 * layered on top of `@emiljs/themes`'s theme-agnostic `shared.template.md`
 * baseline (`mergeLayoutSkeletons`, issue #279), both static Vite `?raw`
 * imports (`examples/showcase-deck/deck.md`'s own `?raw` import in `App.tsx`
 * is the precedent) rather than a runtime `resolveTemplateDeck` (`@emiljs/cli`'s
 * Node-`fs`-based resolver): this app has no theme-switching UI yet
 * (`main.tsx` statically imports `@emiljs/themes/themes/default.css`), so "the
 * active theme" is always `default` here. Swapping this for a real
 * per-document theme lookup is a follow-up once editor-app itself supports
 * choosing a theme; the baseline-merge step itself is not theme-specific and
 * stays as-is once that lands.
 *
 * Each entry's thumbnail is a real rendered `<Slide>` (not a schematic sketch
 * — there is no render-to-image utility in the repo, matching `FilmStrip`'s
 * own precedent), reusing `FilmStrip`'s exact-fit scaling classes
 * (`filmstrip-thumb`/`-scaler`/`-ref`, `filmstrip.css`) rather than
 * duplicating that container-query/transform-scale arithmetic a second time.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Deck as DeckModel, Slide as SlideModel } from '@emiljs/core';
import {
  containerStyleEntries,
  mergeLayoutSkeletons,
  parse,
} from '@emiljs/core';
import { Slide, useEmilDeck } from '@emiljs/react';
import DEFAULT_TEMPLATE_SOURCE from '@emiljs/themes/themes/default.template.md?raw';
import SHARED_TEMPLATE_SOURCE from '@emiljs/themes/shared.template.md?raw';

const REF_WIDTH = 640;

function containerStyle(deck: DeckModel): React.CSSProperties | undefined {
  const entries = containerStyleEntries(deck);
  return entries.length
    ? (Object.fromEntries(entries) as React.CSSProperties)
    : undefined;
}

/** A template deck's slides that are named layout skeletons (SPEC A27) — a slide with no `layout-name` is ordinary, unexceptional content the picker leaves out, per that assertion's own tooling-level rule. */
function namedLayouts(
  templateDeck: DeckModel,
): { name: string; slide: SlideModel }[] {
  return templateDeck.slides.flatMap((slide) => {
    const name = slide.frontmatter?.['layout-name'];
    return typeof name === 'string' ? [{ name, slide }] : [];
  });
}

export function LayoutPicker({
  menuEl,
}: {
  /** Portal target in the menu bar's rightmost slot (`MenuBar`'s `endRef`), shared with `AddElementMenu`. */
  menuEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { deck, index, insertSlideAfter } = useEmilDeck();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const templateDeck = useMemo(
    () =>
      mergeLayoutSkeletons(
        parse(SHARED_TEMPLATE_SOURCE),
        parse(DEFAULT_TEMPLATE_SOURCE),
      ),
    [],
  );
  const layouts = useMemo(() => namedLayouts(templateDeck), [templateDeck]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') setOpen(false);
    }
    function onPointerDown(e: PointerEvent): void {
      const target = e.target as Node | null;
      if (
        containerRef.current &&
        target &&
        containerRef.current.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  if (!menuEl) return null;

  const aspect = deck.frontmatter.aspect ?? 1.7778;
  const cStyle = containerStyle(deck);

  function handleInsert(layout: SlideModel): void {
    insertSlideAfter(index, layout.frontmatter, layout.source);
    setOpen(false);
  }

  return createPortal(
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button type="button" onClick={() => setOpen((v) => !v)}>
        Add layout
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Add layout"
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '0.25rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 7rem)',
            gap: '0.5rem',
            padding: '0.5rem',
            background: '#fff',
            border: '1px solid #ddd',
            borderRadius: '8px',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
            zIndex: 10,
            maxHeight: '70vh',
            overflowY: 'auto',
          }}
        >
          {layouts.map(({ name, slide }) => (
            <button
              key={name}
              type="button"
              role="menuitem"
              aria-label={name}
              onClick={() => handleInsert(slide)}
              className="filmstrip-thumb"
              style={{
                aspectRatio: String(aspect),
                border: '1px solid #ddd',
                borderRadius: '4px',
              }}
            >
              <div
                className="filmstrip-thumb-scaler"
                style={{ width: REF_WIDTH, height: REF_WIDTH / aspect }}
              >
                <div className="filmstrip-thumb-ref">
                  <div className="emiljs" data-mode="scroll" style={cStyle}>
                    <Slide
                      slide={slide}
                      index={0}
                      total={1}
                      deckLang={deck.frontmatter.lang ?? 'en'}
                    />
                  </div>
                </div>
              </div>
              <span
                style={{
                  position: 'absolute',
                  insetInline: 0,
                  bottom: 0,
                  padding: '0.1rem 0.25rem',
                  background: 'rgb(255 255 255 / 85%)',
                  fontSize: '0.7rem',
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {name}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>,
    menuEl,
  );
}
