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
import { useLayoutEffect, useState } from 'react';
import { nestedTextRegions, type BlockAnchor } from '@emiljs/core';
import { useEmilDeck } from '@emiljs/react';
import {
  blockText,
  isFencedWrapper,
  readTableSizing,
  replaceBlockText,
  setTableSizing,
  wrapBlockText,
} from './blocks.js';
import {
  BLOCK_TYPE_ATTR,
  BLOCK_TYPE_EVENT,
  convertBlockType,
  type BlockType,
} from './blockType.js';
import { getElementKind } from './elementKind.js';
import { useT } from './i18n/index.js';
import { findSlideEl } from './useBlockBoxes.js';
import { elementToMarkdown } from './richText.js';
import {
  cellAlignFromStyle,
  registerActiveTableGrid,
  tableMarkdown,
  unregisterActiveTableGrid,
  type TableAlign,
  type TableGridHandle,
} from './tableGrid.js';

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
  /**
   * Called instead of `onDone` when editing commits via a single-line
   * (heading) block's own Enter-to-commit shortcut -- lets a caller doing
   * Tab-style placeholder navigation (issue #275) advance edit mode straight
   * to the next placeholder rather than just exiting. Never called for a
   * blur/Escape/other exit, only this specific Enter shortcut.
   */
  onAdvance?: () => void;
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

/** Whether `point` (viewport coordinates) falls inside `el`'s box. An element with no box never matches. */
function containsPoint(el: Element, point: { x: number; y: number }): boolean {
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.height > 0 &&
    point.x >= r.left &&
    point.x <= r.right &&
    point.y >= r.top &&
    point.y <= r.bottom
  );
}

/** A resolved in-place edit target: the specific block/element to make editable, and whether it's rich (real HTML/Turndown) or plain-text (SPEC A14's ambiguous-wrapper fallback). */
interface EditTarget {
  block: BlockAnchor;
  editEl: HTMLElement;
  /**
   * `editEl` holds only the content of `block`'s fenced div, so a commit has
   * to put the opening fence line back. False for the plain-text fallback,
   * whose text is the whole block, fence included (issue #609).
   */
  wrapped: boolean;
  rich: boolean;
}

/**
 * A callout's body children paired with their source regions, or `null` when
 * the two do not line up (issue #609). The `.callout-title` element is left
 * out: core generates it, from the type's default title or a `title` attribute
 * (no source region), or from a leading heading (a region, dropped here, whose
 * `#` markers are not in the rendered title and so would be lost by editing
 * that element).
 */
function calloutBody(
  source: string,
  block: BlockAnchor,
  wrapperEl: HTMLElement,
): {
  kids: HTMLElement[];
  regions: ReturnType<typeof nestedTextRegions>;
} | null {
  const kids = (Array.from(wrapperEl.children) as HTMLElement[]).slice(1);
  const lines = source.split('\n');
  const regions = nestedTextRegions(source, block);
  const headingTitle =
    !/[\s{]title=/.test(lines[block.startLine]!) &&
    regions[0] !== undefined &&
    /^\s*#{1,6}(\s|$)/.test(lines[regions[0].startLine]!);
  if (headingTitle) regions.shift();
  return kids.length === regions.length ? { kids, regions } : null;
}

/**
 * Resolves the actual element/line-range to edit for a top-level anchor,
 * descending into a fenced-div wrapper's (SPEC A14) nested content when
 * possible instead of only ever falling back to raw-source editing of the
 * whole wrapper (issue #302: a `.columns` div with two `.column` children
 * hit exactly that fallback, so clicking either placeholder edited the
 * entire wrapper as one literal text blob).
 *
 * - Not a fenced wrapper at all, or a wrapper with exactly one element
 *   child: unchanged from before this fix -- that single child (or the
 *   plain block itself) is the real rendered node, made directly
 *   contentEditable, in place.
 * - A wrapper with more than one element child (ambiguous which part is
 *   "the text"): `caretPoint` (the double-click's own viewport
 *   coordinates) is hit-tested against each direct child's rect to find
 *   which specific one was actually clicked. `nestedTextRegions` (SPEC
 *   A14) gives that child's own line range by re-parsing the wrapper's own
 *   source in isolation -- nested content still carries no
 *   `data-emiljs-anchor` of its own (the DOM contract is unchanged), so the
 *   match is positional: `nestedTextRegions`' array order mirrors
 *   `wrapperEl.children` order, both being the same source/render order.
 *   The resolved child is then itself resolved recursively (it may be a
 *   nested wrapper of its own, e.g. a `.column` wrapping a single
 *   placeholder paragraph), so arbitrarily nested wrappers (e.g. rows
 *   nesting columns) resolve down to the real leaf content.
 * - A callout (issue #609): the same, over its body only (`calloutBody`). A
 *   body of one block is edited wherever the click landed, except on the
 *   title, which is edited as source since that is where its markup is.
 * - No `caretPoint`, no matching child, zero children, or a child-count/
 *   region-count mismatch (should not normally happen): falls back to the
 *   pre-fix behavior, plain-text editing of the whole wrapper's raw
 *   Markdown source.
 */
function resolveEditTarget(
  source: string,
  block: BlockAnchor,
  wrapperEl: HTMLElement,
  caretPoint: { x: number; y: number } | null | undefined,
): EditTarget {
  const wrapped = isFencedWrapper(source, block);
  if (!wrapped) {
    return { block, editEl: wrapperEl, wrapped: false, rich: true };
  }
  if (wrapperEl.firstElementChild?.classList.contains('callout-title')) {
    const body = calloutBody(source, block, wrapperEl);
    if (body) {
      const { kids, regions } = body;
      let i = caretPoint
        ? kids.findIndex((kid) => containsPoint(kid, caretPoint))
        : -1;
      const onTitle =
        caretPoint && containsPoint(wrapperEl.firstElementChild, caretPoint);
      if (i === -1 && kids.length === 1 && !onTitle) i = 0;
      if (i !== -1) {
        const childBlock: BlockAnchor = {
          anchor: block.anchor,
          ...regions[i]!,
        };
        return resolveEditTarget(source, childBlock, kids[i]!, caretPoint);
      }
    }
    return { block, editEl: wrapperEl, wrapped: false, rich: false };
  }
  if (wrapperEl.children.length === 1) {
    return {
      block,
      editEl: wrapperEl.children[0] as HTMLElement,
      wrapped: true,
      rich: true,
    };
  }
  // A tabset (SPEC A40): its children are the generated tab bar and one panel
  // per tab, which never line up with the source regions (heading, paragraph,
  // heading, ...). The panels' own children do, so edit the visible one under
  // the pointer. A hidden panel or heading has no box, so never matches.
  if (wrapperEl.classList.contains('panel-tabset') && caretPoint) {
    const regions = nestedTextRegions(source, block);
    const kids = Array.from(
      wrapperEl.querySelectorAll<HTMLElement>(':scope > .emiljs-tabpanel'),
    ).flatMap((panel) => Array.from(panel.children) as HTMLElement[]);
    if (kids.length === regions.length) {
      const i = kids.findIndex((kid) => containsPoint(kid, caretPoint));
      if (i !== -1) {
        const childBlock: BlockAnchor = {
          anchor: block.anchor,
          ...regions[i]!,
        };
        return resolveEditTarget(source, childBlock, kids[i]!, caretPoint);
      }
    }
  }
  if (wrapperEl.children.length > 1 && caretPoint) {
    const regions = nestedTextRegions(source, block);
    if (regions.length === wrapperEl.children.length) {
      const childIndex = Array.from(wrapperEl.children).findIndex((child) => {
        const r = child.getBoundingClientRect();
        return (
          caretPoint.x >= r.left &&
          caretPoint.x <= r.right &&
          caretPoint.y >= r.top &&
          caretPoint.y <= r.bottom
        );
      });
      if (childIndex !== -1) {
        const childBlock: BlockAnchor = {
          anchor: block.anchor,
          ...regions[childIndex]!,
        };
        const childEl = wrapperEl.children[childIndex] as HTMLElement;
        return resolveEditTarget(source, childBlock, childEl, caretPoint);
      }
    }
  }
  return { block, editEl: wrapperEl, wrapped: false, rich: false };
}

export function BlockTextEditor({
  index,
  anchor,
  caretPoint,
  onDone,
  onAdvance,
}: BlockTextEditorProps): React.JSX.Element | null {
  const { t } = useT();
  const { deck, rootEl, index: navIndex, editSlide } = useEmilDeck();
  const activeIndex = index ?? navIndex;
  const maybeSlide = deck.slides[activeIndex];

  if (!maybeSlide) {
    throw new Error(`BlockTextEditor: no slide at index ${activeIndex}`);
  }
  const slide = maybeSlide;
  // Bumped after a block-type change to re-resolve the edit target (see `onBlockType`).
  const [retarget, setRetarget] = useState(0);

  useLayoutEffect(() => {
    if (anchor == null) return;
    const block = slide.blocks.find((b) => b.anchor === anchor);
    const sectionEl = findSlideEl(rootEl, slide.id);
    const wrapperEl = sectionEl?.querySelector<HTMLElement>(
      `[data-emiljs-anchor="${anchor}"]`,
    );
    if (!block || !wrapperEl) return;

    const target = resolveEditTarget(
      slide.source,
      block,
      wrapperEl,
      caretPoint,
    );
    const { editEl, wrapped, rich } = target;

    // A <table> is never made contentEditable itself, in any mode (issue
    // #193): WebKit (Tauri's macOS webview) shows its own native
    // table-resize chrome on any editable table regardless of
    // contenteditable="true" vs "plaintext-only", and a bare text node isn't
    // valid table content -- setting `textContent` on it makes the browser
    // wrap that text in synthetic anonymous table-row/cell boxes per the CSS
    // table layout algorithm, which is where the stray padding above the
    // table came from. So instead of making the real node editable, a grid
    // of plain `<input>`s is overlaid on top of it (issue #259), one per
    // rendered `<th>`/`<td>`, sized/positioned to match that cell's own rect
    // so the table still *looks* like a table (real font, borders, column
    // widths) while being edited, rather than a raw pipe-table textarea.
    //
    // The grid's own cell-value/alignment state (not the original rendered
    // `<table>`, which is never touched again after this initial read) is
    // what gets serialized on commit (`tableMarkdown`), so structural edits
    // (`TableGridHandle`'s add/delete row/column, alignment -- driven by
    // `@emiljs/editor-app`'s `TableToolbar`, issues #150/#194) can resize the
    // grid itself without needing a matching DOM shape to clone from.
    if (getElementKind(editEl) === 'table') {
      const tableEl = editEl as HTMLTableElement;
      const rect = tableEl.getBoundingClientRect();
      // The slide canvas is laid out at a fixed authoring size (SPEC/base.css
      // `--emiljs-basis`) and CSS-`transform: scale()`'d as a unit to fit the
      // viewport (DESIGN 5.2's "scale-not-reflow"), so the table's *visual*
      // size (`rect`, above) is usually smaller than its own untransformed
      // layout size (`offsetWidth`/`offsetHeight`, which `transform` never
      // affects). This overlay lives outside that scaled container
      // (`position: fixed` on `document.body`), so it has to redo the same
      // scale itself -- sized/laid out in the table's own unscaled
      // dimensions (so the real computed font/padding below need no manual
      // rescaling), then visually shrunk to `rect`'s footprint with a
      // matching `transform: scale()`.
      const scaleX = tableEl.offsetWidth ? rect.width / tableEl.offsetWidth : 1;
      const scaleY = tableEl.offsetHeight
        ? rect.height / tableEl.offsetHeight
        : 1;
      const initialRows = Array.from(tableEl.rows);
      const sampleCell = initialRows[0]?.cells[0] ?? null;
      const cellFont = sampleCell
        ? getComputedStyle(sampleCell).font
        : 'inherit';
      const cellColor = sampleCell
        ? getComputedStyle(sampleCell).color
        : 'inherit';
      const cellPadding = sampleCell
        ? getComputedStyle(sampleCell).padding
        : '0.2em 0.4em';

      let values: string[][] = initialRows.map((row) =>
        Array.from(row.cells).map((cell) => cell.textContent ?? ''),
      );
      let aligns: TableAlign[] = Array.from(initialRows[0]?.cells ?? []).map(
        (cell) => cellAlignFromStyle(cell.style.textAlign),
      );
      const colWidths = Array.from(initialRows[0]?.cells ?? []).map(
        (cell) => (cell as HTMLElement).offsetWidth,
      );
      const rowHeights = initialRows.map(
        (row) => (row as HTMLElement).offsetHeight,
      );
      // Authored `col-widths`/`row-heights` (SPEC A48) on the table's
      // wrapper fence. They are kept one value per column/row while the grid
      // adds and removes them (a count mismatch is a build error), and written
      // back on commit. A list that does not match the table to begin with is
      // left as authored.
      const authored = wrapped
        ? readTableSizing(blockText(slide.source, target.block).split('\n')[0]!)
        : {};
      const authoredCols =
        authored.cols?.length === colWidths.length ? authored.cols : undefined;
      const authoredRows =
        authored.rows?.length === rowHeights.length ? authored.rows : undefined;
      let inputs: HTMLInputElement[][] = [];
      let suppressBlur = false;

      const overlay = document.createElement('div');
      // `EditorCanvas`'s global "clicked outside, exit edit mode" pointerdown
      // listener allowlists clicks inside `[data-emiljs-anchor="<selected>"]`
      // -- normally the real block node itself, but this overlay is a
      // separate element appended to `document.body`, not a descendant of
      // it, so without also carrying the same attribute, clicking any cell
      // other than whichever one already has focus reads as "clicked
      // outside" and immediately exits edit mode instead of moving focus.
      overlay.setAttribute('data-emiljs-anchor', anchor);
      Object.assign(overlay.style, {
        position: 'fixed',
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${tableEl.offsetWidth}px`,
        height: `${tableEl.offsetHeight}px`,
        transform: `scale(${scaleX}, ${scaleY})`,
        transformOrigin: 'top left',
        display: 'grid',
        zIndex: '2147483647',
      });

      function onCellBlur(e: FocusEvent): void {
        if (suppressBlur) return;
        // `blur` doesn't bubble, so every cell gets its own listener rather
        // than one on the overlay; a commit only fires once focus has
        // actually left the whole grid (not just tabbed from one cell to
        // the next), checked via `relatedTarget` (set to the newly-focused
        // cell on a real browser focus change -- absent for a synthetic
        // `blur` with no paired focus change, e.g. in tests, which always
        // commits).
        const next = e.relatedTarget as Node | null;
        if (next && overlay.contains(next)) return;
        commitTableAndNotify();
      }

      // (Re)builds the overlay's `<input>` grid from `values`/`aligns`, one
      // `<input>` per cell, styled off the real table's own font/color/
      // padding and each column's own `text-align` (SPEC A15) so the grid
      // reads as the real table, not a generic form. Called once up front,
      // then again after any structural edit (`TableGridHandle`), since a
      // row/column count change has no single DOM node to patch in place.
      function renderGrid(): void {
        overlay.replaceChildren();
        overlay.style.gridTemplateColumns = colWidths
          .map((w) => `${w}px`)
          .join(' ');
        overlay.style.gridTemplateRows = rowHeights
          .map((h) => `${h}px`)
          .join(' ');
        inputs = values.map((row) =>
          row.map((value, ci) => {
            const input = document.createElement('input');
            input.type = 'text';
            input.value = value;
            input.spellcheck = false;
            Object.assign(input.style, {
              boxSizing: 'border-box',
              width: '100%',
              // A grid item's default automatic minimum size
              // (`min-width: auto`) falls back to its content's intrinsic
              // preferred width for a replaced/form element like `<input>`
              // -- a fixed-width pixel track (`colWidths` above) doesn't
              // shrink it below that, so without this it overflows into
              // neighboring cells whenever a column is narrower than the
              // input's own natural size (most visibly the bold/larger-font
              // header row).
              minWidth: '0',
              height: '100%',
              margin: '0',
              border: 'none',
              background: 'transparent',
              font: cellFont,
              color: cellColor,
              padding: cellPadding,
              textAlign: aligns[ci] ?? 'left',
            });
            input.addEventListener('blur', onCellBlur);
            overlay.appendChild(input);
            return input;
          }),
        );
      }

      function syncValuesFromInputs(): void {
        values = inputs.map((row) => row.map((input) => input.value));
      }

      function refocus(ri: number, ci: number): void {
        const row = inputs[Math.min(ri, inputs.length - 1)];
        row?.[Math.min(ci, row.length - 1)]?.focus();
      }

      /** Runs a structural mutation without the grid's own DOM replacement (`renderGrid`) committing/exiting edit mode via a spurious blur. */
      function mutateGrid(
        focusRow: number,
        focusCol: number,
        mutate: () => void,
      ): void {
        suppressBlur = true;
        syncValuesFromInputs();
        mutate();
        renderGrid();
        refocus(focusRow, focusCol);
        suppressBlur = false;
      }

      // The cell structural commands act relative to: whichever grid cell has
      // focus, else the one that last had it (a toolbar click never moves
      // focus, but a synthetic/blurred state still needs a sensible anchor).
      let lastCell = { ri: 0, ci: 0 };
      function currentCell(): { ri: number; ci: number } {
        for (let ri = 0; ri < inputs.length; ri++) {
          const ci = inputs[ri]!.indexOf(document.activeElement as never);
          if (ci >= 0) lastCell = { ri, ci };
        }
        return lastCell;
      }

      const handle: TableGridHandle = {
        addRow(where = 'below') {
          const { ri, ci } = currentCell();
          // The header row stays first, so "above" it means "below" it.
          const at = where === 'above' && ri > 0 ? ri : ri + 1;
          mutateGrid(at, ci, () => {
            values.splice(at, 0, new Array(values[0]?.length ?? 1).fill(''));
            rowHeights.splice(at, 0, rowHeights[ri] ?? 24);
            authoredRows?.splice(at, 0, authoredRows[ri] ?? 1);
          });
        },
        deleteRow() {
          const { ri, ci } = currentCell();
          if (ri === 0 || values.length <= 1) return; // Always keep the header row.
          mutateGrid(ri - 1, ci, () => {
            values.splice(ri, 1);
            rowHeights.splice(ri, 1);
            authoredRows?.splice(ri, 1);
          });
        },
        addColumn(where = 'right') {
          const { ri, ci } = currentCell();
          const at = where === 'left' ? ci : ci + 1;
          mutateGrid(ri, at, () => {
            values = values.map((row) => [
              ...row.slice(0, at),
              '',
              ...row.slice(at),
            ]);
            aligns.splice(at, 0, 'left');
            colWidths.splice(at, 0, colWidths[ci] ?? 80);
            authoredCols?.splice(at, 0, authoredCols[ci] ?? 1);
          });
        },
        deleteColumn() {
          if ((values[0]?.length ?? 0) <= 1) return; // Always keep at least one column.
          const { ri, ci } = currentCell();
          mutateGrid(ri, Math.max(ci - 1, 0), () => {
            values = values.map((row) => row.filter((_, i) => i !== ci));
            aligns.splice(ci, 1);
            colWidths.splice(ci, 1);
            authoredCols?.splice(ci, 1);
          });
        },
        setAllColumnsAlign(align) {
          mutateGrid(0, 0, () => {
            aligns = aligns.map(() => align);
          });
        },
      };

      // The real `<table>` node is still in the live slide DOM underneath
      // this overlay (never made `contentEditable`, never removed -- see
      // above), so it has to be hidden for as long as the grid is editing
      // it, or its own text would show through the grid's transparent
      // `<input>` backgrounds, doubled up with the grid's own values.
      // `visibility: hidden` (not `display: none`) keeps its layout box, and
      // so the overlay's rect, intact.
      tableEl.style.visibility = 'hidden';

      renderGrid();
      document.body.appendChild(overlay);
      inputs[0]?.[0]?.focus();
      registerActiveTableGrid(overlay, handle);

      let tableCommitted = false;
      function commitTable(): void {
        if (tableCommitted) return;
        tableCommitted = true;
        syncValuesFromInputs();
        const nextInner = tableMarkdown(values, aligns);
        let nextBlockText = wrapped
          ? wrapBlockText(slide.source, target.block, nextInner)
          : nextInner;
        if (wrapped) {
          const [openLine, ...rest] = nextBlockText.split('\n');
          nextBlockText = [
            setTableSizing(openLine!, {
              cols: authoredCols,
              rows: authoredRows,
            }),
            ...rest,
          ].join('\n');
        }
        const next = replaceBlockText(
          slide.source,
          target.block,
          nextBlockText,
        );
        unregisterActiveTableGrid(overlay);
        // Removing the overlay while one of its `<input>`s still has focus
        // (always true for a real exit, since the whole point of this
        // commit is that focus just left the grid) synchronously fires a
        // *real* `blur` on it as a side effect of detaching the node -- not
        // of any further user action -- reentrantly hitting `onCellBlur`
        // before this very call returns. `commitTableAndNotify` below relies
        // on `tableCommitted` (already flipped true above) to recognize that
        // reentrant call as redundant and skip `onDone`.
        overlay.remove();
        if (next !== slide.source) editSlide(activeIndex, next);
      }
      function commitTableAndNotify(): void {
        const alreadyCommitted = tableCommitted;
        commitTable();
        if (!alreadyCommitted) onDone?.();
      }
      return () => {
        unregisterActiveTableGrid(overlay);
        commitTable();
        // A no-op edit (`next === slide.source` above) never triggers a
        // re-render that would recreate this real node, so its visibility
        // has to be restored explicitly rather than relying on the commit
        // to replace it.
        tableEl.style.visibility = '';
      };
    }

    // The rendered content the raw-text fallback replaces with source text, to
    // put back when nothing was edited (nothing re-renders it then).
    const rendered = rich ? null : Array.from(editEl.childNodes);
    if (rich) {
      editEl.setAttribute('contenteditable', 'true');
    } else {
      // Ambiguous wrapper shape (zero children, or multiple children with
      // no caretPoint/matching child to descend into, issue #302): fall
      // back to plain-text editing of the block's raw Markdown source,
      // still on the real node, in place -- just not rich for this rare
      // case.
      editEl.textContent = blockText(slide.source, target.block);
      editEl.setAttribute('contenteditable', 'plaintext-only');
      if (editEl.contentEditable !== 'plaintext-only') {
        editEl.setAttribute('contenteditable', 'true');
      }
    }
    // `DragResizeOverlay` already draws its own dashed selection/edit outline
    // for the selected block (issue #301); without this, the browser's
    // default `contenteditable`-focus ring (solid, differently-colored,
    // tight to the content box) shows up alongside it, most visibly on an
    // empty placeholder (SPEC A25/A26) where there's no real text/image
    // content to otherwise mask it.
    editEl.style.outline = 'none';

    editEl.focus();
    // A placeholder block (SPEC A25) has no real content to place a caret
    // inside of -- select it whole (PowerPoint's "click a placeholder,
    // start typing to replace it" behavior) rather than positioning a caret
    // that would otherwise land at the very start of empty content.
    const isPlaceholder = editEl.hasAttribute('data-emiljs-placeholder');
    if (isPlaceholder) {
      window.getSelection()?.selectAllChildren(editEl);
    } else {
      placeCaretAt(editEl, caretPoint);
    }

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
    //
    // The editable root's own `style` is part of the snapshot: the toolbar's
    // alignment and font-size buttons change only that, never `innerHTML`, and
    // `elementToMarkdown` is what carries them into the source.
    //
    // So is a pending block-type change (`BLOCK_TYPE_ATTR`, issue #215), which
    // is applied to the Markdown below rather than to this DOM node.
    const snapshot = (): string | null =>
      rich
        ? `${editEl.getAttribute('style') ?? ''}|${editEl.getAttribute(BLOCK_TYPE_ATTR) ?? ''}|${editEl.innerHTML}`
        : editEl.textContent;
    const initialContent = snapshot();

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
      // Compared before the outline below is removed: the initial snapshot was
      // taken with it set, and it's part of `style`.
      const unchanged = snapshot() === initialContent;
      const pendingType = editEl.getAttribute(
        BLOCK_TYPE_ATTR,
      ) as BlockType | null;
      editEl.removeAttribute('contenteditable');
      editEl.removeAttribute(BLOCK_TYPE_ATTR);
      editEl.style.removeProperty('outline');
      if (unchanged) {
        if (rendered) editEl.replaceChildren(...rendered);
        return;
      }
      const markdown = rich
        ? elementToMarkdown(editEl)
        : (editEl.textContent ?? '');
      const nextInner =
        rich && pendingType
          ? convertBlockType(markdown, pendingType)
          : markdown;
      const nextBlockText = wrapped
        ? wrapBlockText(slide.source, target.block, nextInner)
        : nextInner;
      const next = replaceBlockText(slide.source, target.block, nextBlockText);
      if (next !== slide.source) editSlide(activeIndex, next);
    }

    // The actual "I'm done editing" signal: only fires from a real blur,
    // never from cleanup, so the caller's `editing` state changes exactly
    // once, for a real exit.
    function commitAndNotify(): void {
      commit();
      if (advanceRequested && onAdvance) onAdvance();
      else onDone?.();
    }

    // A heading is single-line by contract; Enter commits instead of
    // inserting a line break (which would have no sensible Markdown meaning
    // inside a heading block). When a caller wired up placeholder navigation
    // (`onAdvance`, issue #275), this doubles as "confirm and move to the
    // next placeholder" -- there's no sensible "insert a line break" meaning
    // for Enter in a single-line block anyway, so advancing instead of just
    // exiting matches PowerPoint's placeholder-filling flow.
    let advanceRequested = false;
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Enter' && /^H[1-6]$/.test(editEl.tagName)) {
        e.preventDefault();
        advanceRequested = true;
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

    // Placeholder status (SPEC A25) clears on the very first keystroke, not
    // on blur/commit -- the prompt chrome (a CSS `::before`, driven by
    // `data-emiljs-placeholder-text`; never a real text node `editEl` itself
    // holds) has to disappear the moment the author starts typing, matching
    // PowerPoint, rather than lingering underneath/alongside what they type
    // until they click away.
    function onInput(): void {
      if (!editEl.hasAttribute('data-emiljs-placeholder')) return;
      editEl.removeAttribute('data-emiljs-placeholder');
      editEl.removeAttribute('data-emiljs-placeholder-text');
    }

    // Focus moving to a toolbar control that needs to be focused itself (the
    // font-size number box) is not "done editing": anything marked
    // `data-emiljs-keep-editing` keeps edit mode open. The commit then happens
    // on the real exit (outside click, another block, unmount), same as for
    // any other path that doesn't blur this element.
    function onBlur(e: FocusEvent): void {
      const next = e.relatedTarget;
      if (next instanceof Element && next.closest('[data-emiljs-keep-editing]'))
        return;
      commitAndNotify();
    }

    editEl.addEventListener('blur', onBlur);
    editEl.addEventListener('keydown', onKeyDown);
    editEl.addEventListener('paste', onPaste);
    editEl.addEventListener('input', onInput);

    // A block-type change (issue #215) from the toolbar: commit it now, then
    // bump `retarget` so this effect re-runs against the rewritten block and
    // focuses it, rather than leaving edit mode (which would unmount the
    // toolbar and flicker).
    function onBlockType(): void {
      commit();
      setRetarget((n) => n + 1);
    }
    editEl.addEventListener(BLOCK_TYPE_EVENT, onBlockType);

    return () => {
      editEl.removeEventListener(BLOCK_TYPE_EVENT, onBlockType);
      editEl.removeEventListener('blur', onBlur);
      editEl.removeEventListener('keydown', onKeyDown);
      editEl.removeEventListener('paste', onPaste);
      editEl.removeEventListener('input', onInput);
      // No separate cancel path yet (issue #130): any other exit (Escape,
      // selecting a different block, the caller unmounting this component,
      // React StrictMode's dev-only synthetic double-invoke, …) commits too,
      // rather than silently discarding whatever was typed -- but does NOT
      // call `onDone` (see `commit` above).
      commit();
    };
    // `caretPoint`'s own x/y (not `anchor`) is what distinguishes two
    // placeholders nested in the same top-level wrapper (e.g. two `.column`
    // placeholders sharing one `.columns` anchor) -- Tab-navigating between
    // them (issue #275) keeps `anchor` unchanged, so without these in the
    // dependency list this effect wouldn't re-run to resolve the new target.
  }, [
    anchor,
    rootEl,
    slide.id,
    activeIndex,
    caretPoint?.x,
    caretPoint?.y,
    retarget,
  ]);

  if (anchor != null) return null;

  function commitField(block: BlockAnchor, value: string): void {
    const next = replaceBlockText(slide.source, block, value);
    if (next !== slide.source) editSlide(activeIndex, next);
    onDone?.();
  }

  return (
    <form
      aria-label={t('blockText.label')}
      onSubmit={(e) => e.preventDefault()}
      style={{ display: 'grid', gap: '0.5rem' }}
    >
      {slide.blocks.map((block) => (
        <label key={`${slide.id}-${block.anchor}`}>
          {t('blockText.block', { anchor: block.anchor })}
          <textarea
            defaultValue={blockText(slide.source, block)}
            onBlur={(e) => commitField(block, e.target.value)}
          />
        </label>
      ))}
    </form>
  );
}
