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
 *
 * Dropping image files onto the canvas (issue #151) or pasting one from the
 * clipboard (issue #163) both funnel into `insertImages` below: each file's
 * `![](path)` is appended as a block, the same `useEmilDeck().insertBlock`
 * write-back path `AddElementMenu` uses. Multiple files become one
 * `insertBlock` call whose
 * markdown is every image's `![](path)` joined by blank lines -- `insertBlock`
 * always appends as a single line-splice, but blank-line-separated paragraphs
 * reparse into separate block anchors (SPEC A12), so this still yields one
 * block per image without the lost-update risk of calling `insertBlock`
 * (which closes over the pre-insert `deck` snapshot) more than once per tick.
 * Without an open deck folder (`adapter` is only ever set via the Tauri-only
 * "Open folder" action, so it's null for the app's default in-memory demo
 * deck too), there's nowhere on disk to copy the file into -- so instead the
 * image is embedded directly as a base64 `data:` URL in the Markdown
 * (`readAsDataUrl`). That keeps the demo deck (and any unsaved deck) usable
 * without a folder, at the cost of a much larger source string than a real
 * file reference; once a folder is open, `importImageFile` is preferred.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEmilDeck } from '@emiljs/react';
import { isEditableTarget } from '@emiljs/runtime';
import {
  BlockTextEditor,
  DragResizeOverlay,
  findSlideEl,
  nextPlaceholder,
  placeholderEditTarget,
  placeholdersInSlide,
  resetPositionAttrs,
} from '@emiljs/editor';
import { resolveFolderBackgrounds } from './storage/resolveFolderBackgrounds.js';
import { resolveFolderEmbeds } from './storage/resolveFolderEmbeds.js';
import { resolveFolderImages } from './storage/resolveFolderImages.js';
import { importImageFile } from './storage/tauriAdapter.js';
import type { StorageAdapter } from './storage/adapter.js';

function imageFilesFrom(list: FileList | null): File[] {
  if (!list) return [];
  return Array.from(list).filter((file) => file.type.startsWith('image/'));
}

/** A `data:` URL embedding of `file`'s bytes, for use when there's no deck folder to copy it into. */
function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function EditorCanvas({
  navBarEl,
  contextEl,
  selected,
  onSelectChange,
  editing,
  onEditingChange,
  onIndexChange,
  adapter,
  folderRoot,
}: {
  navBarEl: HTMLDivElement | null;
  /** The contextual formatting toolbar's portal target (`ContextualToolbar`'s `contextEl`) -- a click inside it must not count as "outside," the same as `navBarEl`, or every toolbar button would exit edit mode on `pointerdown` before its own click handler ever ran. */
  contextEl?: HTMLDivElement | null;
  /** Controlled selected block anchor, shared with the sidebar's element list. */
  selected: string | null;
  onSelectChange: (anchor: string | null) => void;
  /** Controlled edit-mode flag (selected block is live-`contentEditable`/table-textarea, not just selected), shared with the contextual formatting toolbar. */
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  /** Notified of the current slide index, so ancestors outside `<Deck>` (which can't call `useEmilDeck`) can track it. */
  onIndexChange?: (index: number) => void;
  /** The open deck folder's storage adapter, if any (issues #151/#163 need somewhere to copy dropped/pasted images into). */
  adapter?: StorageAdapter | null;
  /** The open deck folder's absolute root path, if any -- lets rendered `<img>`s resolve against it via Tauri's asset protocol (`resolveFolderImages`). */
  folderRoot?: string | null;
}): React.JSX.Element {
  const { deck, index, total, next, prev, editSlide, rootEl, insertBlock } =
    useEmilDeck();
  const [editPoint, setEditPoint] = useState<{ x: number; y: number } | null>(
    null,
  );
  const pendingScrollAnchorRef = useRef<string | null>(null);

  useEffect(() => {
    onIndexChange?.(index);
  }, [index, onIndexChange]);

  // A different slide's block anchors aren't this slide's; drop a stale
  // selection rather than risk editing/dragging the wrong block.
  useEffect(() => {
    onSelectChange(null);
    onEditingChange(false);
    setEditPoint(null);
  }, [index]);

  // PowerPoint-style placeholder navigation (issue #275): Tab/Shift+Tab jump
  // edit mode straight to the next/previous unfilled placeholder block,
  // wrapping around at either end. `goToPlaceholder` walks the live slide
  // DOM (not `Slide.blocks`, which only has top-level anchors -- a nested
  // `.column` placeholder has no anchor of its own, see placeholderNav.ts)
  // in document order, so it finds nested placeholders too.
  function goToPlaceholder(direction: 1 | -1): void {
    const slide = deck.slides[index];
    if (!slide) return;
    const sectionEl = findSlideEl(rootEl, slide.id);
    if (!sectionEl) return;
    const placeholders = placeholdersInSlide(sectionEl);
    const target = nextPlaceholder(
      placeholders,
      document.activeElement,
      direction,
    );
    const resolved = target && placeholderEditTarget(target);
    if (!resolved) return;
    onSelectChange(resolved.anchor);
    onEditingChange(true);
    setEditPoint(resolved.point);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        onSelectChange(null);
        onEditingChange(false);
        setEditPoint(null);
        return;
      }
      if (e.key === 'Tab') {
        // Don't hijack Tab out of an unrelated input elsewhere in the app
        // (a sidebar field, a toolbar text box) -- only within the slide
        // canvas itself (an editing block, or nothing focused there yet).
        const target = e.target as Element | null;
        if (
          isEditableTarget(target) &&
          !target?.closest('[data-emiljs-anchor]')
        ) {
          return;
        }
        const slide = deck.slides[index];
        if (!slide) return;
        const sectionEl = findSlideEl(rootEl, slide.id);
        if (!sectionEl || placeholdersInSlide(sectionEl).length === 0) return;
        e.preventDefault();
        // If a block is actively being edited, force its commit to happen
        // *now*, synchronously, by blurring it, rather than letting
        // `goToPlaceholder`'s `selected`/`editing` state change trigger it
        // indirectly (via `BlockTextEditor`'s own cleanup effect when its
        // `anchor` prop changes). That indirect path runs the next
        // placeholder's own edit-mode effect in an *earlier* React render
        // pass than the one that commits the just-typed text and
        // regenerates the whole slide's DOM (`dangerouslySetInnerHTML`) --
        // so the next placeholder would get focused, then have its own DOM
        // node immediately replaced out from under it, leaving it
        // unresponsive to typing. Blurring here instead commits inline, in
        // the same synchronous call stack as this keydown handler, so both
        // state changes land in one React batch together, same as the
        // Enter-to-advance path (`onAdvance`) already does via its own
        // `editEl.blur()` call.
        if (target instanceof HTMLElement && target.isContentEditable) {
          target.blur();
        }
        goToPlaceholder(e.shiftKey ? -1 : 1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onSelectChange, onEditingChange, deck, index, rootEl]);

  // Scrolls a just-inserted image block into view once its DOM node exists,
  // same pattern (and same reasoning for running as a dep-less effect) as
  // AddElementMenu's identical scroll-into-view effect.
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

  // Every render regenerates each slide's DOM fresh from its Markdown source
  // (dangerouslySetInnerHTML), so a freshly rendered `<img src="relative.png">`,
  // a slide's `--slide-bg: url(relative.png)` (issue #136's background
  // picker), or a raw `<iframe src="relative.html">`/`<video src="...">`
  // embed (SPEC A21, issue #283) needs re-resolving against the folder root
  // every time, not just once.
  useEffect(() => {
    if (!rootEl || !folderRoot) return;
    void resolveFolderImages(folderRoot, rootEl);
    void resolveFolderBackgrounds(folderRoot, rootEl);
    void resolveFolderEmbeds(folderRoot, rootEl);
  });

  // Copies each dropped/pasted image file into the deck folder and appends
  // one block per image to the current slide, in one `insertBlock` call
  // (see the module doc comment for why: `insertBlock` closes over the
  // pre-call `deck` snapshot, so a second call in the same tick would splice
  // against stale source and lose the first image).
  async function insertImages(files: File[]): Promise<void> {
    if (files.length === 0) return;
    const slide = deck.slides[index];
    if (!slide) return;
    const paths: string[] = [];
    for (const file of files) {
      paths.push(
        adapter
          ? await importImageFile(adapter, file, file.type)
          : await readAsDataUrl(file),
      );
    }
    // `<...>`-wrapped (CommonMark's angle-bracket destination form): a bare,
    // unwrapped destination can't contain a space, so a filename like
    // "Screenshot 2026-09-25 at 12.43.49 PM.png" would otherwise fail to
    // parse as an image at all and render as literal text instead.
    const markdown = paths.map((path) => `![](<${path}>)`).join('\n\n');
    const anchor = `b${slide.blocks.length + paths.length - 1}`;
    insertBlock(index, markdown);
    onSelectChange(anchor);
    pendingScrollAnchorRef.current = anchor;
  }

  // Listens on `window`, not just `rootEl` (the `.emiljs` deck container):
  // the deck is letterboxed inside padded wrapper divs in App.tsx, so a drop
  // landing anywhere in that dead space around the actual slide would miss a
  // `rootEl`-scoped listener entirely, and the browser's *default* action for
  // a dropped file -- navigating to and displaying it, replacing the whole
  // app -- fires unless `preventDefault()` runs on `dragover` for whatever
  // element actually receives the event. Listening window-wide, always
  // preventing default on `dragover`, closes that gap regardless of exactly
  // where over the app the file is dropped.
  useEffect(() => {
    function onDragOver(e: DragEvent): void {
      e.preventDefault();
    }
    function onDrop(e: DragEvent): void {
      e.preventDefault();
      const files = imageFilesFrom(e.dataTransfer?.files ?? null);
      if (files.length === 0) return;
      void insertImages(files);
    }
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  });

  // Pasting into a text field (an in-place block edit, a slide-property
  // input) should behave as normal text paste, not hijack the clipboard for
  // image insertion -- mirrors `Deck`'s own undo/redo keydown guard, which
  // skips the same `isEditableTarget` targets for the same reason.
  useEffect(() => {
    if (!rootEl) return;
    function onPaste(e: ClipboardEvent): void {
      if (isEditableTarget(e.target)) return;
      const files = imageFilesFrom(e.clipboardData?.files ?? null);
      if (files.length === 0) return;
      e.preventDefault();
      void insertImages(files);
    }
    rootEl.addEventListener('paste', onPaste);
    return () => rootEl.removeEventListener('paste', onPaste);
  });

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
      if (contextEl && target && contextEl.contains(target)) return;
      if (target?.closest('[aria-label^="Position "]')) return;
      if (editing && selected != null) {
        if (target?.closest(`[data-emiljs-anchor="${selected}"]`)) return;
      }
      onSelectChange(null);
      onEditingChange(false);
      setEditPoint(null);
    }
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [editing, selected, navBarEl, contextEl, onSelectChange, onEditingChange]);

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
                onSelectChange(null);
                onEditingChange(false);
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
        onSelect={onSelectChange}
        onEditRequest={(anchor, point) => {
          onSelectChange(anchor);
          onEditingChange(true);
          setEditPoint(point);
        }}
        editingAnchor={editing ? selected : null}
      />

      {editing && selected != null && (
        <BlockTextEditor
          index={index}
          anchor={selected}
          caretPoint={editPoint}
          onDone={() => onEditingChange(false)}
          onAdvance={() => goToPlaceholder(1)}
        />
      )}
    </>
  );
}
