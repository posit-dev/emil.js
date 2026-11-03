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
 * Image is special-cased, not a `TEMPLATES` entry: picking it offers the
 * deck folder's existing image assets first (`ImagePicker.tsx`'s
 * `useImagePicker`, issue #162), falling back to the native file picker
 * immediately (same import/`data:`-URL-fallback copy as `EditorCanvas`'s
 * drag/drop/paste, issue #151/#163) when there's nothing to choose from --
 * rather than inserting a placeholder block the author has to separately
 * fill in afterwards, there's no reason to interpose an empty placeholder
 * step when a real image is already pickable.
 *
 * Video (issue #159) is likewise special-cased and only offered when a deck
 * folder is open: it opens the native file picker, copies the pick into
 * `assets/` (a `data:` URL for a video is impractically large, so there's no
 * folder-less fallback like Image has), and appends a raw
 * `<video src="assets/..." controls></video>` block (SPEC A21). Audio is not
 * offered: the sanitize allowlist has no `audio` tag yet.
 *
 * Code block is also left out for now (not yet wired up in this iteration).
 *
 * Block anchors are recomputed sequentially (`b0`, `b1`, ... SPEC A12) on
 * every write-back, so an append's new anchor is always `b${count}` for
 * however many blocks existed before the insert -- no need to wait for a
 * reparse to know which anchor to select.
 */
import { useEffect, useRef, useState } from 'react';
import {
  findSlideEl,
  insertIntoChild,
  isSlideLocked,
  structuralChildren,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';
import { OPEN_ADD_ELEMENT_EVENT } from './CanvasContextMenu.js';
import { readAsDataUrl } from './imageBlock.js';
import { useImagePicker } from './ImagePicker.js';
import { BarItem } from './overflow/bar.js';
import type { StorageAdapter } from './storage/adapter.js';
import { importImageFile } from './storage/tauriAdapter.js';

/** Marks the menu's container so `EditorCanvas`'s click-outside handler leaves the selection alone (issue #369). */
export const ADD_ELEMENT_MENU_ATTR = 'data-add-element-menu';

interface ElementTemplate {
  label: string;
  icon: string;
  markdown: string;
}

// Heading/Paragraph insert as placeholder blocks (contract SPEC A25) rather
// than literal boilerplate text: the inserted block is genuinely empty, so
// the attribute's "empty content only" rule (`@emiljs/core`'s
// `processAttributeTokens`) applies and the author gets placeholder chrome
// (grayed prompt, auto-select-all, clear-on-first-edit -- `BlockTextEditor`)
// instead of literal text they have to select and delete. List/Table stay
// literal: a list/table needs real structural content (at least one item/
// row) to be valid Markdown at all, so there's no "empty" state for a single
// `placeholder` attribute to describe. Image isn't here at all -- see the
// module doc comment.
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
  { label: 'List', icon: '☰', markdown: '- Item 1\n- Item 2\n- Item 3' },
  {
    label: 'Table',
    icon: '▦',
    markdown: '| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |',
  },
];

// Split primitives (#79/#246, contract A14): fenced divs styled as flexbox by
// `@emiljs/themes`. Unlike `TEMPLATES` they take a size, so picking one
// expands a row of size options instead of inserting immediately.
// `fence(n)` is the colon count for nesting depth `n` (outermost longest,
// since a fence only nests inside a longer one).
function fence(depth: number): string {
  return ':'.repeat(3 + depth);
}

function splitChildren(
  kind: 'column' | 'row',
  count: number,
  depth: number,
  text: (i: number) => string,
): string {
  const f = fence(depth);
  return Array.from(
    { length: count },
    (_, i) => `${f} {.${kind}}\n${text(i)}\n${f}`,
  ).join('\n\n');
}

export function columnsMarkdown(count: number): string {
  return `${fence(1)} {.columns}\n${splitChildren('column', count, 0, (i) => `Column ${i + 1}`)}\n${fence(1)}`;
}

export function rowsMarkdown(count: number): string {
  return `${fence(1)} {.rows}\n${splitChildren('row', count, 0, (i) => `Row ${i + 1}`)}\n${fence(1)}`;
}

/** Rows of columns: `.rows` > `.row` > `.columns` > `.column`. */
export function gridMarkdown(rowCount: number, colCount: number): string {
  const rows = Array.from({ length: rowCount }, (_, r) => {
    const cols = splitChildren(
      'column',
      colCount,
      0,
      (c) => `Cell ${r + 1}.${c + 1}`,
    );
    return `${fence(2)} {.row}\n${fence(1)} {.columns}\n${cols}\n${fence(1)}\n${fence(2)}`;
  }).join('\n\n');
  return `${fence(3)} {.rows}\n${rows}\n${fence(3)}`;
}

interface SplitTemplate {
  label: string;
  icon: string;
  options: { label: string; markdown: string }[];
}

const SPLITS: SplitTemplate[] = [
  {
    label: 'Columns',
    icon: '◫',
    options: [2, 3, 4].map((n) => ({
      label: `${n} columns`,
      markdown: columnsMarkdown(n),
    })),
  },
  {
    label: 'Rows',
    icon: '⬒',
    options: [2, 3, 4].map((n) => ({
      label: `${n} rows`,
      markdown: rowsMarkdown(n),
    })),
  },
  {
    label: 'Grid',
    icon: '⊞',
    options: [
      [2, 2],
      [2, 3],
      [3, 3],
    ].map(([r, c]) => ({
      label: `${r}×${c} grid`,
      markdown: gridMarkdown(r!, c!),
    })),
  },
];

const ITEM_STYLE: React.CSSProperties = {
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
};

export function AddElementMenu({
  menuEl,
  onSelectChange,
  adapter,
  selected = null,
  selectedChild = null,
}: {
  /** Portal target in the menu bar's rightmost slot (`MenuBar`'s `endRef`). */
  menuEl: HTMLDivElement | null;
  onSelectChange: (anchor: string | null) => void;
  /** The open deck folder's storage adapter, if any -- somewhere to copy a picked image file into (mirrors `EditorCanvas`'s drag/drop/paste import; falls back to a `data:` URL without one). */
  adapter?: StorageAdapter | null;
  /** Issue #369: with a `.column`/`.row` child selected (`selected` wrapper anchor + `selectedChild` index), inserts land inside it instead of at the end of the slide. */
  selected?: string | null;
  selectedChild?: number | null;
}): React.JSX.Element | null {
  const { deck, index, rootEl, insertBlock, editSlide } = useEmilDeck();
  const [open, setOpen] = useState(false);
  const [expandedSplit, setExpandedSplit] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pendingScrollAnchorRef = useRef<string | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);
  const { dialog: imageLibraryDialog, request: requestImage } =
    useImagePicker(adapter);

  // Issue #371: the canvas context menu's "Add element" item.
  useEffect(() => {
    const onOpen = (): void => setOpen(true);
    window.addEventListener(OPEN_ADD_ELEMENT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_ADD_ELEMENT_EVENT, onOpen);
  }, []);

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

  const targetBlock =
    slide && selected != null && selectedChild != null
      ? slide.blocks.find((b) => b.anchor === selected)
      : undefined;
  const targetChild = targetBlock
    ? structuralChildren(slide!.source, targetBlock)[selectedChild!]
    : undefined;

  // `.rows` is sized to the full slide height (`100cqh`), so nesting it (or a
  // grid, which is rows) inside a column/row would overflow it; only Columns
  // is offered inside a child.
  const availableSplits = targetChild
    ? SPLITS.filter((s) => s.label === 'Columns')
    : SPLITS;

  function handleInsert(markdown: string): void {
    if (!slide) return;
    if (targetBlock && targetChild) {
      // Inside an existing column/row: the wrapper stays selected, and the
      // child with it, so the author can keep adding.
      editSlide(
        index,
        insertIntoChild(slide.source, targetBlock, targetChild, markdown),
      );
      setOpen(false);
      setExpandedSplit(null);
      return;
    }
    const anchor = `b${slide.blocks.length}`;
    insertBlock(index, markdown);
    onSelectChange(anchor);
    pendingScrollAnchorRef.current = anchor;
    setOpen(false);
    setExpandedSplit(null);
  }

  async function handleImagePick(file: File): Promise<void> {
    const src = adapter
      ? await importImageFile(adapter, file, file.type)
      : await readAsDataUrl(file);
    // `<...>`-wrapped (CommonMark's angle-bracket destination form), same as
    // `EditorCanvas`'s drop/paste insert: a bare, unwrapped destination can't
    // contain a space.
    handleInsert(`![](<${src}>)`);
  }

  async function handleVideoPick(file: File): Promise<void> {
    if (!adapter) return;
    const src = await importImageFile(adapter, file, file.type);
    // Raw HTML (SPEC A21: no Markdown syntax for media). Double-quoted
    // attribute, so a `"` in the filename is escaped.
    handleInsert(
      `<video src="${src.replaceAll('"', '&quot;')}" controls></video>`,
    );
  }

  return (
    <BarItem id="add-element" order={60} keep={60} target={menuEl}>
      <div
        ref={containerRef}
        {...{ [ADD_ELEMENT_MENU_ATTR]: '' }}
        style={{ position: 'relative' }}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={!slide || isSlideLocked(slide)}
          title={
            slide && isSlideLocked(slide) ? 'This slide is locked' : undefined
          }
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
              background: 'var(--ed-surface)',
              border: '1px solid var(--ed-border)',
              borderRadius: '8px',
              boxShadow: 'var(--ed-shadow-menu)',
              zIndex: 10,
            }}
          >
            {TEMPLATES.map((template) => (
              <button
                key={template.label}
                type="button"
                role="menuitem"
                onClick={() => handleInsert(template.markdown)}
                style={ITEM_STYLE}
              >
                <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>
                  {template.icon}
                </span>
                <span style={{ fontSize: '0.75rem' }}>{template.label}</span>
              </button>
            ))}
            {availableSplits.map((split) => (
              <button
                key={split.label}
                type="button"
                role="menuitem"
                aria-haspopup="true"
                aria-expanded={expandedSplit === split.label}
                onClick={() =>
                  setExpandedSplit((v) =>
                    v === split.label ? null : split.label,
                  )
                }
                style={ITEM_STYLE}
              >
                <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>
                  {split.icon}
                </span>
                <span style={{ fontSize: '0.75rem' }}>{split.label}</span>
              </button>
            ))}
            {availableSplits
              .filter((s) => s.label === expandedSplit)
              .map((split) => (
                <div
                  key={split.label}
                  role="group"
                  aria-label={`${split.label} size`}
                  style={{
                    gridColumn: '1 / -1',
                    display: 'flex',
                    gap: '0.25rem',
                    justifyContent: 'center',
                  }}
                >
                  {split.options.map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      role="menuitem"
                      onClick={() => handleInsert(option.markdown)}
                      style={{ ...ITEM_STYLE, fontSize: '0.75rem' }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              ))}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                requestImage({
                  onChoose: (path) => handleInsert(`![](<${path}>)`),
                  onImportNew: () => imageFileInputRef.current?.click(),
                });
              }}
              style={ITEM_STYLE}
            >
              <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>
                ▣
              </span>
              <span style={{ fontSize: '0.75rem' }}>Image</span>
            </button>
            {adapter && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  videoFileInputRef.current?.click();
                }}
                style={ITEM_STYLE}
              >
                <span aria-hidden="true" style={{ fontSize: '1.1rem' }}>
                  ▶
                </span>
                <span style={{ fontSize: '0.75rem' }}>Video</span>
              </button>
            )}
          </div>
        )}

        <input
          ref={imageFileInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handleImagePick(file);
          }}
        />
        <input
          ref={videoFileInputRef}
          type="file"
          accept="video/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handleVideoPick(file);
          }}
        />
        {imageLibraryDialog}
      </div>
    </BarItem>
  );
}
