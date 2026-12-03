/**
 * The "layout" menu (issue #271): a button, portaled to the top menu bar's
 * rightmost slot alongside `AddElementMenu`, that opens a grid of the active
 * theme's named layout skeletons (SPEC A27) as live thumbnails. Picking one
 * inserts that skeleton as a whole new slide immediately after the current
 * one (`useEmilDeck().insertSlideAfter`, a narrow slice of issue #126's
 * fuller add/delete/duplicate-slide feature built just for this).
 *
 * The template deck comes from `templateDeck.ts`: the deck's own
 * `<deck>.template.md` when it has one (issue #345, edited in template mode),
 * else the bundled `default` theme's `default.template.md` layered on top of
 * `@emiljs/themes`'s theme-agnostic `shared.template.md` baseline
 * (`mergeLayoutSkeletons`, issue #279), both static Vite `?raw` imports rather
 * than a runtime `resolveTemplateDeck` (`@emiljs/cli`'s Node-`fs`-based
 * resolver): this app has no theme-switching UI yet (`main.tsx` statically
 * imports `@emiljs/themes/themes/default.css`), so "the active theme" is
 * always `default` here.
 *
 * Each entry's thumbnail is a real rendered `<Slide>` (not a schematic sketch
 * — there is no render-to-image utility in the repo, matching `FilmStrip`'s
 * own precedent), reusing `FilmStrip`'s exact-fit scaling classes
 * (`filmstrip-thumb`/`-scaler`/`-ref`, `filmstrip.css`) rather than
 * duplicating that container-query/transform-scale arithmetic a second time.
 *
 * Keyboard/ARIA (issue #278): a theme can define 20+ named skeletons
 * (PowerPoint's "Bjorn" theme has 23), too many to navigate by Tab alone or
 * describe with `AddElementMenu`'s plain `menu`/`menuitem` roles (audited and
 * found to have no arrow-key handling at all, being sized for a handful of
 * items). The popover uses the ARIA grid pattern (`role="grid"` of
 * `role="row"`s of `role="gridcell"` tiles, each tile itself the focusable
 * widget rather than wrapping a separate button) with roving tabindex: one
 * tile is `tabIndex=0` at a time (`activeIndex`, reset to 0 on open), arrow
 * keys move it via `gridNav.ts`'s pure index math, and moving also moves
 * real DOM focus so the roving tile and the browser's focus never drift
 * apart.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  Deck as DeckModel,
  ExtensionRegistry,
  Slide as SlideModel,
} from '@emiljs/core';
import { containerStyleEntries } from '@emiljs/core';
import { Slide, useEmilDeck } from '@emiljs/react';
import { nextGridIndex, type GridKey } from './gridNav.js';
import { BarItem } from './overflow/bar.js';
import { resolveLayouts } from './templateDeck.js';

const REF_WIDTH = 640;
const COLUMNS = 4;

function isGridKey(key: string): key is GridKey {
  return (
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'Home' ||
    key === 'End'
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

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
  extensions,
  localTemplate,
}: {
  /** Portal target in the menu bar's rightmost slot (`MenuBar`'s `endRef`), shared with `AddElementMenu`. */
  menuEl: HTMLDivElement | null;
  /** The deck's extensions: their layout skeletons sit between the baseline and the theme's own. */
  extensions?: ExtensionRegistry;
  /** The deck's own `<deck>.template.md` (issue #345): when it has a named layout, it is the whole set offered. */
  localTemplate?: DeckModel | null;
}): React.JSX.Element | null {
  const { deck, index, insertSlideAfter } = useEmilDeck();
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // The deck's own template when it has one, else baseline, extensions, theme.
  const templateDeck = useMemo(
    () => resolveLayouts(localTemplate ?? null, extensions),
    [localTemplate, extensions],
  );
  const layouts = useMemo(() => namedLayouts(templateDeck), [templateDeck]);

  // Resets the roving tile to the first one and moves real DOM focus onto it
  // every time the popover opens, so arrow keys work immediately without a
  // prior mouse/Tab interaction establishing which tile is "active".
  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    tileRefs.current[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        setOpen(false);
        return;
      }
      if (!isGridKey(e.key) || layouts.length === 0) return;
      e.preventDefault();
      const next = nextGridIndex(activeIndex, e.key, layouts.length, COLUMNS);
      setActiveIndex(next);
      tileRefs.current[next]?.focus();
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
  }, [open, activeIndex, layouts.length]);

  if (!menuEl) return null;

  const aspect = deck.frontmatter.aspect ?? 1.7778;
  const cStyle = containerStyle(deck);

  function handleInsert(layout: SlideModel): void {
    // Insertion is a one-time copy: the slide must not keep any link back to the
    // layout. `layout-name` is the template's own key (SPEC A27), so it stays
    // behind, and later edits to the template never reach this slide.
    const frontmatter = { ...layout.frontmatter };
    delete frontmatter['layout-name'];
    insertSlideAfter(index, frontmatter, layout.source);
    setOpen(false);
  }

  return (
    <BarItem id="add-layout" order={50} keep={50} target={menuEl}>
      <div ref={containerRef} style={{ position: 'relative' }}>
        <button type="button" onClick={() => setOpen((v) => !v)}>
          Add layout
        </button>
        {open && (
          <div
            role="grid"
            aria-label="Add layout"
            style={{
              position: 'absolute',
              top: '100%',
              right: 0,
              marginTop: '0.25rem',
              display: 'grid',
              gridTemplateColumns: `repeat(${COLUMNS}, 7rem)`,
              gap: '0.5rem',
              padding: '0.5rem',
              background: 'var(--ed-surface)',
              border: '1px solid var(--ed-border)',
              borderRadius: '8px',
              boxShadow: 'var(--ed-shadow-menu)',
              zIndex: 10,
              maxHeight: '70vh',
              overflowY: 'auto',
            }}
          >
            {chunk(layouts, COLUMNS).map((row, rowIndex) => (
              // A plain `display: contents` row wrapper keeps the ARIA grid's
              // required row/gridcell nesting without the row itself
              // participating in the CSS grid track layout above.
              <div role="row" style={{ display: 'contents' }} key={rowIndex}>
                {row.map(({ name, slide }, columnIndex) => {
                  const tileIndex = rowIndex * COLUMNS + columnIndex;
                  return (
                    <button
                      key={name}
                      ref={(el) => {
                        tileRefs.current[tileIndex] = el;
                      }}
                      type="button"
                      role="gridcell"
                      tabIndex={tileIndex === activeIndex ? 0 : -1}
                      aria-label={name}
                      onFocus={() => setActiveIndex(tileIndex)}
                      onClick={() => handleInsert(slide)}
                      className="filmstrip-thumb"
                      style={{
                        aspectRatio: String(aspect),
                        border: '1px solid var(--ed-border)',
                        borderRadius: '4px',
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
                            style={cStyle}
                          >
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
                          background:
                            'color-mix(in srgb, var(--ed-surface) 85%, transparent)',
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
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
    </BarItem>
  );
}
