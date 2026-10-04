/**
 * The "add element" menu (issue #133): a button, portaled to the top menu
 * bar's rightmost slot, that opens a small icon-grid popover of curated
 * block templates. Picking one always appends its default Markdown as the
 * new *last* block on the current slide (`useEmilDeck().insertBlock`) --
 * issue #133 only asks for the menu action and insertion behavior to exist,
 * not arbitrary-position insertion -- then selects and scrolls the new
 * block into view, sharing the same `selected`/`onSelectChange` state
 * `EditorCanvas`/`ElementList` already drive.
 *
 * Image inserts an *empty* placeholder (SPEC A26, issue #318), the same way
 * Heading/Paragraph do for text: it doesn't need a file picker at insert
 * time, since filling it in afterwards (toolbar click, drag, paste, or the
 * direct click/double-click gesture -- all `EditorCanvas`/`ImageToolbar`,
 * issue #318) is a separate, already-solved concern. Picking an *existing*
 * asset instead of importing a new file is #162's still-open asset-library
 * picker, not this menu's job.
 *
 * Code block is also left out for now (not yet wired up in this iteration).
 *
 * Block anchors are recomputed sequentially (`b0`, `b1`, ... SPEC A12) on
 * every write-back, so an append's new anchor is always `b${count}` for
 * however many blocks existed before the insert -- no need to wait for a
 * reparse to know which anchor to select.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { findSlideEl } from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';

interface ElementTemplate {
  label: string;
  icon: string;
  markdown: string;
}

// Heading/Paragraph/Image insert as placeholder blocks (contract SPEC
// A25/A26) rather than literal boilerplate text: the inserted block is
// genuinely empty, so the attribute's "empty content only" rule
// (`@emiljs/core`'s `processAttributeTokens`) applies and the author gets
// placeholder chrome (grayed prompt, auto-select-all/click-to-fill --
// `BlockTextEditor`/`EditorCanvas`/`ImageToolbar`) instead of literal
// text/an empty image they have to replace by hand. List/Table stay
// literal: a list/table needs real structural content (at least one item/
// row) to be valid Markdown at all, so there's no "empty" state for a single
// `placeholder` attribute to describe.
const TEMPLATES: ElementTemplate[] = [
  {
    label: 'Heading',
    icon: 'H',
    markdown: '## {placeholder="Click to add a heading"}',
  },
  {
    label: 'Paragraph',
    icon: '¶',
    markdown: '{placeholder="Click to add text"}',
  },
  {
    label: 'Image',
    icon: '▣',
    markdown:
      '![Click to add a picture](){placeholder="Click to add a picture"}',
  },
  { label: 'List', icon: '☰', markdown: '- Item 1\n- Item 2\n- Item 3' },
  {
    label: 'Table',
    icon: '▦',
    markdown: '| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |',
  },
];

export function AddElementMenu({
  menuEl,
  onSelectChange,
}: {
  /** Portal target in the menu bar's rightmost slot (`MenuBar`'s `endRef`). */
  menuEl: HTMLDivElement | null;
  onSelectChange: (anchor: string | null) => void;
}): React.JSX.Element | null {
  const { deck, index, rootEl, insertBlock } = useEmilDeck();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const pendingScrollAnchorRef = useRef<string | null>(null);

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

  // Scrolls the newly inserted block into view once its DOM node actually
  // exists. Runs after every render (no deps): by the time an effect fires
  // the whole tree's DOM mutations from that commit -- including the
  // sibling <Slide>'s -- have already landed, unlike a synchronous read
  // during render (see ElementList.tsx's comment on that distinction).
  useEffect(() => {
    const anchor = pendingScrollAnchorRef.current;
    if (!anchor) return;
    const slide = deck.slides[index];
    if (!slide) return;
    const sectionEl = findSlideEl(rootEl, slide.id);
    const el = sectionEl?.querySelector(`[data-emiljs-anchor="${anchor}"]`);
    if (el) {
      pendingScrollAnchorRef.current = null;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });

  if (!menuEl) return null;

  const slide = deck.slides[index];

  function handleInsert(markdown: string): void {
    if (!slide) return;
    const anchor = `b${slide.blocks.length}`;
    insertBlock(index, markdown);
    onSelectChange(anchor);
    pendingScrollAnchorRef.current = anchor;
    setOpen(false);
  }

  return createPortal(
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={!slide}
      >
        Add element
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Add element"
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            marginTop: '0.25rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.25rem',
            padding: '0.5rem',
            background: '#fff',
            border: '1px solid #ddd',
            borderRadius: '8px',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
            zIndex: 10,
          }}
        >
          {TEMPLATES.map((template) => (
            <button
              key={template.label}
              type="button"
              role="menuitem"
              onClick={() => handleInsert(template.markdown)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.5rem',
                minWidth: '4rem',
                border: '1px solid transparent',
                borderRadius: '6px',
                background: 'none',
                cursor: 'pointer',
              }}
            >
              <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>
                {template.icon}
              </span>
              <span style={{ fontSize: '0.75rem' }}>{template.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>,
    menuEl,
  );
}
