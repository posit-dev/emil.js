/**
 * M7.c — in-place text editing (editor.md §3, ROADMAP Stage 7, issues
 * #57/#129). Passing `anchor` (a single-block "edit mode" a caller can swap
 * in on a double-click, e.g. from `DragResizeOverlay`'s `onEditRequest`)
 * makes the block's own *already-rendered* DOM node directly
 * `contentEditable`, in place -- there is no separate overlay field, no
 * duplicate text: the user edits the exact element the slide displays, with
 * real bold/italic/links, at its exact on-canvas position/size/font, for
 * free, because it's the same node.
 *
 * On blur (or the editor unmounting for any other reason -- there's no
 * separate cancel path yet, matching issue #130), the edited element's
 * `outerHTML` is converted to Markdown (`elementToMarkdown`, `richText.ts`,
 * built on `turndown`) and spliced into the block's line range in the
 * slide's source (`replaceBlockText`, contract SPEC A12) -- never
 * regex-patching -- then handed to `@emiljs/react`'s `editSlide` (M4.c's
 * write-back). The edited element's own tag (`h1`-`h6`, `p`, `ul`/`ol`,
 * `blockquote`) drives Turndown's Markdown prefix/structure, so no manual
 * `#`/`-`/`>` reconstruction is needed for a plain block.
 *
 * A block wrapped in a fenced div (issue #117: a drag/resize position
 * wrapper, SPEC A13, or an author-written container like `::: {.panes}`)
 * renders as a bare `<div>` at its anchor, which Turndown has no rule for --
 * feeding it the wrapper's own `outerHTML` would silently drop the `:::`
 * syntax and any attributes on it (e.g. the block's position). When that
 * wrapper has exactly one element child, this makes *that child* the
 * contentEditable node instead (still the real rendered node, still in
 * place) and reconstructs the wrapper's opening fence line around the
 * converted Markdown (`wrapBlockText`) so the wrapper itself is never
 * touched. A wrapper with zero or multiple children (ambiguous which part
 * is "the text") falls back to plain-text editing of the wrapper's own raw
 * Markdown source instead of rich HTML -- still the same real node, in
 * place, just not rich for that rare shape.
 *
 * Renders as `children` of `<Deck>` (react.md §2): inside the deck context,
 * outside the `.emiljs` contract container. In anchor mode this component
 * renders nothing of its own (`null`) -- all the work is an imperative
 * effect over the real slide DOM (`rootEl`, via `useEmilDeck`), the same
 * pattern `DragResizeOverlay` uses for its live drag styling.
 *
 * `caretPoint` (the double-click's own viewport coordinates, threaded
 * through from `DragResizeOverlay`'s `onEditRequest`) places the caret
 * where the user actually clicked (`placeCaretAt`, via
 * `caretRangeFromPoint`/`caretPositionFromPoint`) instead of always
 * jumping to the end of the text.
 */
import { useLayoutEffect } from 'react';
import type { BlockAnchor } from '@emiljs/core';
import { useEmilDeck } from '@emiljs/react';
import {
  blockText,
  isFencedWrapper,
  replaceBlockText,
  wrapBlockText,
} from './blocks.js';
import { getElementKind } from './elementKind.js';
import { findSlideEl } from './useBlockBoxes.js';
import { elementToMarkdown } from './richText.js';

export interface BlockTextEditorProps {
  /** Slide index to edit; defaults to the deck's current nav index. */
  index?: number;
  /** Restrict editing to a single block anchor instead of every block in the slide. */
  anchor?: string;
  /**
   * The double-click's own viewport coordinates (e.g. from
   * `DragResizeOverlay`'s `onEditRequest`), so the caret lands where the
   * user actually clicked instead of jumping to the end of the text.
   */
  caretPoint?: { x: number; y: number } | null;
  /** Called once the edit has committed (on blur, or any other exit). */
  onDone?: () => void;
}

/**
 * Places the caret at `point` (viewport coordinates) if it resolves to a
 * position inside `el`, falling back to the end of `el`'s content
 * otherwise -- no `point`, a point outside `el` (e.g. clicking a resize
 * handle rather than the text itself), or an engine that supports neither
 * `caretRangeFromPoint` (WebKit/Blink) nor `caretPositionFromPoint`
 * (the standard, Firefox/newer Chromium) offline.
 */
function placeCaretAt(
  el: HTMLElement,
  point: { x: number; y: number } | null | undefined,
): void {
  const selection = window.getSelection();
  if (!selection) return;

  const docWithCaretApis = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (
      x: number,
      y: number,
    ) => { offsetNode: Node; offset: number } | null;
  };

  let range: Range | null = null;
  if (point) {
    if (docWithCaretApis.caretRangeFromPoint) {
      range = docWithCaretApis.caretRangeFromPoint(point.x, point.y);
    } else if (docWithCaretApis.caretPositionFromPoint) {
      const pos = docWithCaretApis.caretPositionFromPoint(point.x, point.y);
      if (pos) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    }
  }
  if (!range || !el.contains(range.startContainer)) {
    range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
  }

  selection.removeAllRanges();
  selection.addRange(range);
}

export function BlockTextEditor({
  index,
  anchor,
  caretPoint,
  onDone,
}: BlockTextEditorProps): React.JSX.Element | null {
  const { deck, rootEl, index: navIndex, editSlide } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const maybeSlide = deck.slides[activeIndex];

  if (!maybeSlide) {
    throw new Error(`BlockTextEditor: no slide at index ${activeIndex}`);
  }
  const slide = maybeSlide;

  useLayoutEffect(() => {
    if (anchor == null) return;
    const block = slide.blocks.find((b) => b.anchor === anchor);
    const sectionEl = findSlideEl(rootEl, slide.id);
    const wrapperEl = sectionEl?.querySelector<HTMLElement>(
      `[data-emiljs-anchor="${anchor}"]`,
    );
    if (!block || !wrapperEl) return;

    const wrapped = isFencedWrapper(slide.source, block);
    const singleChild = wrapperEl.children.length === 1;
    const editEl =
      wrapped && singleChild
        ? (wrapperEl.children[0] as HTMLElement)
        : wrapperEl;

    // A <table> is never made contentEditable itself, in any mode: WebKit
    // (Tauri's macOS webview) shows its own native table-resize chrome on any
    // editable table regardless of contenteditable="true" vs "plaintext-only",
    // and a bare text node isn't valid table content -- setting `textContent`
    // on it makes the browser wrap that text in synthetic anonymous
    // table-row/cell boxes per the CSS table layout algorithm, which is where
    // the stray padding above the table came from. So a table's raw Markdown
    // source is edited in a plain `<textarea>` overlaid on its rect instead,
    // never touching the real node's content or contenteditable state.
    if (getElementKind(editEl) === 'table') {
      const rect = editEl.getBoundingClientRect();
      const initialText = wrapped
        ? blockText(slide.source, block).split('\n').slice(1).join('\n')
        : blockText(slide.source, block);

      const textarea = document.createElement('textarea');
      textarea.value = initialText;
      textarea.spellcheck = false;
      Object.assign(textarea.style, {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        resize: 'none',
        boxSizing: 'border-box',
        font: 'inherit',
        zIndex: '2147483647',
      });
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);

      let tableCommitted = false;
      function commitTable(): void {
        if (tableCommitted) return;
        tableCommitted = true;
        const nextInner = textarea.value;
        const nextBlockText = wrapped
          ? wrapBlockText(slide.source, block!, nextInner)
          : nextInner;
        const next = replaceBlockText(slide.source, block!, nextBlockText);
        textarea.remove();
        if (next !== slide.source) editSlide(activeIndex, next);
      }
      function commitTableAndNotify(): void {
        commitTable();
        onDone?.();
      }
      textarea.addEventListener('blur', commitTableAndNotify);
      return () => {
        textarea.removeEventListener('blur', commitTableAndNotify);
        commitTable();
      };
    }

    const rich = !wrapped || singleChild;

    if (rich) {
      editEl.setAttribute('contenteditable', 'true');
    } else {
      // Ambiguous wrapper shape (zero or multiple children): fall back to
      // plain-text editing of the block's raw Markdown source, still on the
      // real node, in place -- just not rich for this rare case.
      editEl.textContent = blockText(slide.source, block);
      editEl.setAttribute('contenteditable', 'plaintext-only');
      if (editEl.contentEditable !== 'plaintext-only') {
        editEl.setAttribute('contenteditable', 'true');
      }
    }

    editEl.focus();
    placeCaretAt(editEl, caretPoint);

    // Snapshot of the editable content as it stood the moment edit mode was
    // entered, so `commit` below can tell a real edit from a bare
    // double-click + blur with zero keystrokes. This has to be a snapshot of
    // `editEl`'s own content (not an `input`-event flag): markdown-it's
    // render-only typographic substitution -- smart quotes, en/em dashes,
    // ellipses (`@emiljs/core`'s `typographer`/`replacements`/`smartquotes`,
    // `render.ts`) -- is already baked into this DOM at render time, before
    // edit mode even starts, so the corruption (issue #261) happens on commit
    // regardless of whether anything was typed. Comparing before/after
    // content here means an unedited session skips the lossy HTML->Markdown
    // conversion entirely, rather than only skipping the write-back after
    // the conversion has already happened.
    const initialContent = rich ? editEl.innerHTML : editEl.textContent;

    // Writes back whatever is currently in `editEl`, but never calls
    // `onDone` -- this also runs from the effect's cleanup (below), which
    // fires on every unmount, including React StrictMode's dev-only
    // synthetic mount/cleanup/remount double-invoke (not just a "real" exit
    // from edit mode). Calling `onDone` (which flips the caller's `editing`
    // state) from there would make that synthetic cleanup permanently exit
    // edit mode the instant it starts, before the user ever typed anything.
    let committed = false;
    function commit(): void {
      if (committed) return;
      committed = true;
      editEl.removeAttribute('contenteditable');
      const currentContent = rich ? editEl.innerHTML : editEl.textContent;
      if (currentContent === initialContent) return;
      const nextInner = rich
        ? elementToMarkdown(editEl)
        : (editEl.textContent ?? '');
      const nextBlockText = wrapped
        ? wrapBlockText(slide.source, block!, nextInner)
        : nextInner;
      const next = replaceBlockText(slide.source, block!, nextBlockText);
      if (next !== slide.source) editSlide(activeIndex, next);
    }

    // The actual "I'm done editing" signal: only fires from a real blur,
    // never from cleanup, so the caller's `editing` state changes exactly
    // once, for a real exit.
    function commitAndNotify(): void {
      commit();
      onDone?.();
    }

    // A heading is single-line by contract; Enter commits instead of
    // inserting a line break (which would have no sensible Markdown meaning
    // inside a heading block).
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Enter' && /^H[1-6]$/.test(editEl.tagName)) {
        e.preventDefault();
        editEl.blur();
      }
    }

    // Pasted rich content (from a browser, a word processor, …) can carry
    // arbitrary HTML/inline styles a Markdown round-trip can't represent
    // cleanly; force plain text instead of letting the browser insert it
    // verbatim.
    function onPaste(e: ClipboardEvent): void {
      e.preventDefault();
      const text = e.clipboardData?.getData('text/plain') ?? '';
      document.execCommand('insertText', false, text);
    }

    editEl.addEventListener('blur', commitAndNotify);
    editEl.addEventListener('keydown', onKeyDown);
    editEl.addEventListener('paste', onPaste);

    return () => {
      editEl.removeEventListener('blur', commitAndNotify);
      editEl.removeEventListener('keydown', onKeyDown);
      editEl.removeEventListener('paste', onPaste);
      // No separate cancel path yet (issue #130): any other exit (Escape,
      // selecting a different block, the caller unmounting this component,
      // React StrictMode's dev-only synthetic double-invoke, …) commits too,
      // rather than silently discarding whatever was typed -- but does NOT
      // call `onDone` (see `commit` above).
      commit();
    };
  }, [anchor, rootEl, slide.id, activeIndex]);

  if (anchor != null) return null;

  function commitField(block: BlockAnchor, value: string): void {
    const next = replaceBlockText(slide.source, block, value);
    if (next !== slide.source) editSlide(activeIndex, next);
    onDone?.();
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
            onBlur={(e) => commitField(block, e.target.value)}
          />
        </label>
      ))}
    </form>
  );
}
