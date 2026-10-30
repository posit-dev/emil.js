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
 * clipboard (issue #163) both funnel into `insertImages` below: each file not
 * used to fill an existing placeholder (see the #318 paragraph below) gets
 * its `![](path)` appended as a block, via `@emiljs/core`'s `insertBlock`
 * (aliased `insertBlockInSource` here) -- the same pure line-splice
 * `useEmilDeck`'s own `insertBlock` wraps for `AddElementMenu`, called
 * directly here (rather than through the hook) so its string result can be
 * threaded through the placeholder-fill edits below and committed in one
 * `editSlide` call. Multiple files become one combined edit whose appended
 * markdown is every image's `![](path)` joined by blank lines --
 * blank-line-separated paragraphs reparse into separate block anchors (SPEC
 * A12), so this still yields one block per image without the lost-update
 * risk of computing more than one edit against a stale snapshot.
 * Without an open deck folder (`adapter` is only ever set via the Tauri-only
 * "Open folder" action, so it's null for the app's default in-memory demo
 * deck too), there's nowhere on disk to copy the file into -- so instead the
 * image is embedded directly as a base64 `data:` URL in the Markdown
 * (`readAsDataUrl`). That keeps the demo deck (and any unsaved deck) usable
 * without a folder, at the cost of a much larger source string than a real
 * file reference; once a folder is open, `importImageFile` is preferred.
 *
 * Issue #318: before appending new blocks, `insertImages` first fills any
 * unfilled top-level image placeholder(s) (SPEC A26) already on the slide,
 * in document order, the same write-back `ImageToolbar`'s own "Add image"
 * action uses (`writeImageBlock`) -- so a drop/paste completes a layout
 * skeleton's picture region in place instead of leaving it empty and
 * appending the image somewhere else on the slide. Only *top-level*
 * placeholders (ones with their own `data-emiljs-anchor`) are eligible: one
 * nested inside a `.columns`/`.column` wrapper (issue #302) has no block of
 * its own to rewrite in isolation, so it's left for the append path, same as
 * before. Any files left over once every eligible placeholder is filled
 * still get appended as new blocks, exactly as before.
 *
 * Issue #318 also wires a more direct fill gesture for an image placeholder
 * specifically, instead of requiring the contextual Image toolbar's own "Add
 * image" button: double-clicking it, or clicking it again once it's already
 * selected (`DragResizeOverlay`'s `onClick`, a plain click distinct from the
 * first click that selects it), opens `ImagePicker.tsx`'s shared
 * library-or-file-dialog flow straight away via
 * `openPlaceholderFilePicker`/`fillPlaceholderFile`/`fillPlaceholderWithPath`
 * below -- skipping `BlockTextEditor`'s usual text-edit mode entirely, since
 * there's no text to edit on an image.
 *
 * Issue #162: that same flow offers the deck folder's existing image assets
 * first, falling back to the native file dialog only when there's nothing to
 * choose from (no adapter, or no assets yet).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { insertBlock as insertBlockInSource } from '@emiljs/core';
import { useEmilDeck } from '@emiljs/react';
import { isEditableTarget } from '@emiljs/runtime';
import {
  alignBoxes,
  type AlignAction,
  BlockTextEditor,
  BackgroundOverlay,
  blockText,
  type Box,
  CropOverlay,
  distributeBoxes,
  type DistributeAxis,
  DragResizeOverlay,
  type Rect,
  findSlideEl,
  nextPlaceholder,
  placeholderEditTarget,
  placeholdersInSlide,
  isBlockLocked,
  isSlideLocked,
  offsetPositionAttrs,
  readPositionStyle,
  rectToBox,
  replaceBlockText,
  resetPositionAttrs,
  setPositionAttrs,
  structuralChildEls,
} from '@emiljs/editor';
import {
  CANVAS_CONTEXT_MENU_CLASS,
  CanvasContextMenu,
  OPEN_ADD_ELEMENT_EVENT,
  type CanvasMenuItem,
} from './CanvasContextMenu.js';
import { ADD_ELEMENT_MENU_ATTR } from './AddElementMenu.js';
import { ChildSelectionOutline } from './ChildSelection.js';
import { ChildSplitter } from './ChildSplitter.js';
import { arrangeTarget, type ArrangeAction } from './ElementList.js';
import {
  readAsDataUrl,
  readImageBlock,
  writeImageBlock,
} from './imageBlock.js';
import { dropBox, imageAspect, pointInRect } from './dropPlacement.js';
import { CanvasGuides, useGuideDrag } from './CanvasGuides.js';
import { GRID_STEPS, GridOverlay, Rulers } from './GridAndRulers.js';
import { DeselectIcon, ResetPositionIcon } from './icons.js';
import { BarItem } from './overflow/bar.js';
import { useImagePicker } from './ImagePicker.js';
import { useGuides } from './storage/guides.js';
import { useViewSettings } from './storage/viewSettings.js';
import { useSlideRect } from './useSlideRect.js';
import { resolveFolderBackgrounds } from './storage/resolveFolderBackgrounds.js';
import { resolveFolderEmbeds } from './storage/resolveFolderEmbeds.js';
import { resolveFolderImages } from './storage/resolveFolderImages.js';
import {
  useChoiceMenu,
  useMenuChecked,
  useMenuEnabled,
  useMenuEvents,
} from './nativeMenu.js';
import {
  FILMSTRIP_THUMB_SELECTOR,
  useCommandHandlers,
} from './shortcuts/dispatcher.js';
import { Tooltip } from './shortcuts/Tooltip.js';
import { importImageFile, isTauriRuntime } from './storage/tauriAdapter.js';
import type { StorageAdapter } from './storage/adapter.js';

/** How far (percent of the slide, per successive paste) a pasted positioned block shifts from its source. */
const PASTE_OFFSET_PERCENT = 3;

/** Arrow-key nudge distance (percent of the slide); Shift uses the larger one. */
const NUDGE_PERCENT = 0.5;
const NUDGE_PERCENT_LARGE = 5;

const NO_RECT = { left: 0, top: 0, width: 0, height: 0 };
const STOCK_CANVAS = { w: 1280, h: 720 };

const round = (n: number): number => Math.round(n * 100) / 100;

function imageFilesFrom(list: FileList | null): File[] {
  if (!list) return [];
  return Array.from(list).filter((file) => file.type.startsWith('image/'));
}

export function EditorCanvas({
  navBarEl,
  actionsEl = null,
  contextEl,
  selected,
  onSelectChange: onSelectChangeProp,
  selectedChild = null,
  onSelectedChildChange,
  editing,
  onEditingChange,
  cropping,
  onCroppingChange,
  adjustingBackground,
  onAdjustingBackgroundChange,
  onIndexChange,
  adapter,
}: {
  navBarEl: HTMLDivElement | null;
  /** Portal target for the browser's Deselect/Reset position buttons (the bar's right section); falls back to `navBarEl` when not given. A click inside it does not count as "outside" either. */
  actionsEl?: HTMLDivElement | null;
  /** The contextual formatting toolbar's portal target (`ContextualToolbar`'s `contextEl`) -- a click inside it must not count as "outside," the same as `navBarEl`, or every toolbar button would exit edit mode on `pointerdown` before its own click handler ever ran. */
  contextEl?: HTMLDivElement | null;
  /** Controlled selected block anchor, shared with the sidebar's element list. */
  selected: string | null;
  onSelectChange: (anchor: string | null) => void;
  /** Issue #248: index of the selected `.column`/`.row` child of the selected `.columns`/`.rows` wrapper, if any. A click on the already-selected wrapper hit-tests its children and reports the one under the pointer. */
  selectedChild?: number | null;
  onSelectedChildChange?: (child: number | null) => void;
  /** Controlled edit-mode flag (selected block is live-`contentEditable`/table-textarea, not just selected), shared with the contextual formatting toolbar. */
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  /** Controlled crop-mode flag (issue #209): the selected image block is in `CropOverlay`'s on-canvas crop gesture, shared with `ImageToolbar`'s "Crop" button. */
  cropping: boolean;
  onCroppingChange: (cropping: boolean) => void;
  /** Controlled flag (issue #331): the slide's background image is in `BackgroundOverlay`'s on-canvas move/resize gesture, shared with `SlidePropertyEditor`'s "Adjust position and size" button. */
  adjustingBackground?: boolean;
  onAdjustingBackgroundChange?: (adjusting: boolean) => void;
  /** Notified of the current slide index, so ancestors outside `<Deck>` (which can't call `useEmilDeck`) can track it. */
  onIndexChange?: (index: number) => void;
  /** The open deck folder's storage adapter, if any: somewhere to copy dropped/pasted images into (issues #151/#163), and what rendered `<img>`s, backgrounds and embeds resolve their URLs through (`resolveFolderImages` and friends). */
  adapter?: StorageAdapter | null;
}): React.JSX.Element {
  const {
    deck,
    index,
    total,
    next,
    prev,
    editSlide,
    moveBlock,
    removeBlock,
    rootEl,
  } = useEmilDeck();
  // Issue #147: rulers, the grid overlay and snap-to-grid are each opt-in; the
  // grid's step is in canvas units. Saved per deck folder in `editor.json` when
  // one is open, and in the app preferences otherwise (`useViewSettings`).
  const [view, updateView] = useViewSettings(adapter);
  const {
    rulers: showRulers,
    grid: showGrid,
    snapToGrid,
    guides: showGuides,
    smartGuides,
    gridStep,
  } = view;
  // Issue #137: smart guides (the slide's and other blocks' edges and centers,
  // and equal spacing) are on by default and need the canvas size to label gaps.
  // Issue #170: custom guides, dragged out of the rulers. Shown and snapped to
  // by default (there are none until you add one), kept per deck folder.
  const [guides, setGuides] = useGuides(adapter);
  const guidesActive = showGuides && guides.length > 0;
  const slideGeometry = useSlideRect(
    rootEl,
    deck.slides[index]?.id,
    showRulers || showGrid || snapToGrid || guidesActive || smartGuides,
  );
  const guideDrag = useGuideDrag({
    rect: slideGeometry?.rect ?? NO_RECT,
    canvas: slideGeometry?.canvas ?? STOCK_CANVAS,
    guides,
    onChange: setGuides,
  });
  // Issue #138: anchors selected alongside the primary `selected` one. Any
  // single-anchor selection change (the sidebar's, a plain click, Escape)
  // collapses the group back to just that anchor.
  const [extraSelected, setExtraSelected] = useState<string[]>([]);
  const onSelectChange = useCallback(
    (anchor: string | null) => {
      setExtraSelected([]);
      onSelectChangeProp(anchor);
    },
    [onSelectChangeProp],
  );
  const blockClipboardRef = useRef<{ texts: string[]; pastes: number } | null>(
    null,
  );
  const [editPoint, setEditPoint] = useState<{ x: number; y: number } | null>(
    null,
  );
  const pendingScrollAnchorRef = useRef<string | null>(null);
  // Issue #371: the right-click menu's position and target (`anchor` is null
  // for the slide background).
  const [canvasMenu, setCanvasMenu] = useState<{
    x: number;
    y: number;
    anchor: string | null;
  } | null>(null);
  const closeCanvasMenu = useCallback(() => setCanvasMenu(null), []);
  // Issue #318: which anchor a placeholder-fill file picker was opened for,
  // so the hidden input's `onChange` (fired asynchronously, after the native
  // dialog closes) knows which block to write the picked file into.
  const placeholderFillAnchorRef = useRef<string | null>(null);
  const placeholderFileInputRef = useRef<HTMLInputElement | null>(null);
  const { dialog: imageLibraryDialog, request: requestImage } =
    useImagePicker(adapter);

  useEffect(() => {
    onIndexChange?.(index);
  }, [index, onIndexChange]);

  // A different slide's block anchors aren't this slide's; drop a stale
  // selection rather than risk editing/dragging the wrong block.
  useEffect(() => {
    onSelectChange(null);
    onEditingChange(false);
    onCroppingChange(false);
    onAdjustingBackgroundChange?.(false);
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
    const block = slide.blocks.find((b) => b.anchor === resolved.anchor);
    if (block && isBlockLocked(slide, block)) return;
    onSelectChange(resolved.anchor);
    onEditingChange(true);
    setEditPoint(resolved.point);
  }

  // Issue #140: Cmd/Ctrl+C copies the selected block(s)' Markdown, Cmd/Ctrl+V
  // appends a copy to the current slide (same or a different one), through the
  // same `insertBlock` splice as dropped images. Held in memory, not on the
  // system clipboard, so it survives slide changes without a permission prompt
  // and never fights the image-paste handler below.
  function copySelectedBlocks(): boolean {
    const slide = deck.slides[index];
    if (!slide || selected == null) return false;
    const anchors = new Set([selected, ...extraSelected]);
    const texts = slide.blocks
      .filter((b) => anchors.has(b.anchor))
      .map((b) => blockText(slide.source, b));
    if (texts.length === 0) return false;
    blockClipboardRef.current = { texts, pastes: 0 };
    return true;
  }

  /** Appends offset copies of `texts` to the current slide and selects them. */
  function insertCopies(texts: string[], offset: number): void {
    const slide = deck.slides[index]!;
    const markdown = texts
      .map((text) => offsetPositionAttrs(text, offset, offset))
      .join('\n\n');
    editSlide(index, insertBlockInSource(slide.source, slide.blocks, markdown));
    const anchors = texts.map((_, i) => `b${slide.blocks.length + i}`);
    onSelectChangeProp(anchors[0] ?? null);
    setExtraSelected(anchors.slice(1));
    onEditingChange(false);
    pendingScrollAnchorRef.current = anchors[0] ?? null;
  }

  function pasteBlocks(): boolean {
    const clip = blockClipboardRef.current;
    const slide = deck.slides[index];
    if (!clip || !slide || isSlideLocked(slide)) return false;
    clip.pastes += 1;
    insertCopies(clip.texts, PASTE_OFFSET_PERCENT * clip.pastes);
    return true;
  }

  /** Cmd/Ctrl+D (issue #374): a copy of the selection, offset like a paste, without touching the block clipboard. */
  function duplicateSelectedBlocks(): boolean {
    const slide = deck.slides[index];
    if (!slide || selected == null || isSlideLocked(slide)) return false;
    const anchors = new Set([selected, ...extraSelected]);
    const texts = slide.blocks
      .filter((b) => anchors.has(b.anchor))
      .map((b) => blockText(slide.source, b));
    if (texts.length === 0) return false;
    insertCopies(texts, PASTE_OFFSET_PERCENT);
    return true;
  }

  /** The blocks the keyboard commands act on: the selection, minus locked blocks. */
  function selectedUnlockedIndexes(): number[] {
    const slide = deck.slides[index];
    if (!slide || selected == null || isSlideLocked(slide)) return [];
    const anchors = new Set([selected, ...extraSelected]);
    return slide.blocks
      .map((b, i) =>
        anchors.has(b.anchor) && !isBlockLocked(slide, b) ? i : -1,
      )
      .filter((i) => i >= 0);
  }

  function cutSelectedBlocks(): boolean {
    const indexes = selectedUnlockedIndexes();
    if (indexes.length === 0 || !copySelectedBlocks()) return false;
    onSelectChange(null);
    removeBlock(index, indexes);
    return true;
  }

  /** Arrow-key nudge (issue #374): shifts each selected block by `dx`/`dy` percent of the slide, as one coalesced undo step per burst of presses. */
  function nudgeSelectedBlocks(dx: number, dy: number): boolean {
    const slide = deck.slides[index];
    const sectionEl = slide && findSlideEl(rootEl, slide.id);
    if (!slide || !sectionEl) return false;
    const indexes = selectedUnlockedIndexes();
    if (indexes.length === 0) return false;
    const slideRect = sectionEl.getBoundingClientRect();
    let source = slide.source;
    // Last block first, so earlier blocks' line ranges stay valid.
    for (const i of [...indexes].sort((a, b) => b - a)) {
      const block = slide.blocks[i]!;
      const el = sectionEl.querySelector<HTMLElement>(
        `[data-emiljs-anchor="${block.anchor}"]`,
      );
      if (!el) continue;
      const box =
        readPositionStyle(el) ??
        rectToBox(slideRect, el.getBoundingClientRect());
      const text = blockText(source, block);
      const nextText = setPositionAttrs(text, {
        ...box,
        x: round(box.x + dx),
        y: round(box.y + dy),
      });
      if (nextText !== text) source = replaceBlockText(source, block, nextText);
    }
    if (source === slide.source) return false;
    editSlide(index, source, { coalesceKey: 'nudge' });
    return true;
  }

  /**
   * Issue #372: measures the selected, unlocked blocks, lets `transform` move
   * them, and writes every changed one back in one `editSlide` (one undo step).
   * Unpositioned blocks start from their measured rect, like a first drag.
   */
  function transformSelectedBoxes(
    transform: (boxes: Box[], slideRect: Rect) => Box[],
    minCount = 1,
  ): boolean {
    const slide = deck.slides[index];
    const sectionEl = slide && findSlideEl(rootEl, slide.id);
    if (!slide || !sectionEl) return false;
    const indexes = selectedUnlockedIndexes();
    if (indexes.length < minCount) return false;
    const slideRect = sectionEl.getBoundingClientRect();
    const measured = indexes.flatMap((i) => {
      const block = slide.blocks[i]!;
      const el = sectionEl.querySelector<HTMLElement>(
        `[data-emiljs-anchor="${block.anchor}"]`,
      );
      if (!el) return [];
      const box =
        readPositionStyle(el) ??
        rectToBox(slideRect, el.getBoundingClientRect());
      return [{ block, box }];
    });
    if (measured.length < minCount) return false;
    const next = transform(
      measured.map((m) => m.box),
      slideRect,
    );
    let source = slide.source;
    // Last block first, so earlier blocks' line ranges stay valid.
    const order = measured
      .map((m, k) => k)
      .sort(
        (a, b) => measured[b]!.block.startLine - measured[a]!.block.startLine,
      );
    for (const k of order) {
      const { block } = measured[k]!;
      const text = blockText(source, block);
      const nextBox = next[k]!;
      const nextText = setPositionAttrs(text, {
        ...nextBox,
        x: round(nextBox.x),
        y: round(nextBox.y),
      });
      if (nextText !== text) source = replaceBlockText(source, block, nextText);
    }
    if (source === slide.source) return false;
    editSlide(index, source);
    return true;
  }

  function alignSelectedBlocks(action: AlignAction): void {
    transformSelectedBoxes((boxes, rect) => alignBoxes(boxes, action, rect));
  }

  function distributeSelectedBlocks(axis: DistributeAxis): void {
    transformSelectedBoxes(
      (boxes, rect) => distributeBoxes(boxes, axis, rect),
      3,
    );
  }

  /** Cmd/Ctrl+] / [ (issue #374): the element list's layer actions, on the selected block. */
  function arrangeSelectedBlock(action: ArrangeAction): boolean {
    const slide = deck.slides[index];
    const [i] = selectedUnlockedIndexes();
    if (!slide || i === undefined || extraSelected.length > 0) return false;
    const to = arrangeTarget(i, slide.blocks.length, action);
    if (to === i) return true;
    // A block's anchor is positional (SPEC A12), so it renumbers with the move.
    onSelectChangeProp(`b${to}`);
    moveBlock(index, i, to);
    return true;
  }

  /** Enter / F2 (issue #374): the keyboard counterpart to double-clicking the selected block. */
  function editSelectedBlock(): boolean {
    const slide = deck.slides[index];
    const block = slide?.blocks.find((b) => b.anchor === selected);
    if (!slide || !block || extraSelected.length > 0) return false;
    if (isBlockLocked(slide, block)) return false;
    if (isImagePlaceholderAnchor(block.anchor)) {
      openPlaceholderFilePicker(block.anchor);
      return true;
    }
    if (isImageAnchor(block.anchor)) return false;
    onEditingChange(true);
    setEditPoint(null);
    return true;
  }

  function selectAllBlocks(): boolean {
    const slide = deck.slides[index];
    if (!slide || slide.blocks.length === 0) return false;
    onSelectChangeProp(slide.blocks[0]!.anchor);
    setExtraSelected(slide.blocks.slice(1).map((b) => b.anchor));
    onEditingChange(false);
    return true;
  }

  /** Whether a keydown is aimed at the canvas itself, not a text field, dialog, filmstrip thumbnail or element-list row. */
  function isCanvasKey(e: KeyboardEvent): boolean {
    if (e.defaultPrevented || editing || cropping) return false;
    const target = e.target as Element | null;
    if (isEditableTarget(target)) return false;
    if (document.querySelector('dialog[open], [role="dialog"]')) return false;
    if (target?.closest?.('.filmstrip-thumb, .element-list-row')) return false;
    return target === document.body || !!(target && rootEl?.contains(target));
  }

  /** Copy and paste work from any non-editable focus on the canvas side of the app (the element list included), not just the canvas itself. */
  function isCopyPasteKey(e: KeyboardEvent): boolean {
    return (
      !editing &&
      !cropping &&
      !(e.target as Element | null)?.closest?.(FILMSTRIP_THUMB_SELECTOR)
    );
  }

  /** Delete/Backspace is also claimed from a filmstrip thumbnail that still holds focus, since a canvas click doesn't always move it (issue #368). */
  function isDeleteKey(e: KeyboardEvent): boolean {
    if (selected == null || editing || cropping) return false;
    const target = e.target as Element | null;
    const inThumb = !!target?.closest?.(FILMSTRIP_THUMB_SELECTOR);
    const inCanvas = !!target && !!rootEl?.contains(target);
    return target === document.body || inThumb || inCanvas;
  }

  function deleteSelectedBlocks(): boolean {
    const slide = deck.slides[index];
    if (!slide || selected == null || isSlideLocked(slide)) return false;
    const anchors = new Set([selected, ...extraSelected]);
    const indexes = slide.blocks
      .map((b, i) =>
        anchors.has(b.anchor) && !isBlockLocked(slide, b) ? i : -1,
      )
      .filter((i) => i >= 0);
    if (indexes.length === 0) return false;
    onSelectChange(null);
    removeBlock(index, indexes);
    return true;
  }

  /** Tab / Shift+Tab: step through the slide's placeholders. */
  function stepPlaceholder(e: KeyboardEvent, direction: 1 | -1): boolean {
    // Don't hijack Tab out of an unrelated input elsewhere in the app
    // (a sidebar field, a toolbar text box) -- only within the slide
    // canvas itself (an editing block, or nothing focused there yet).
    const target = e.target as Element | null;
    if (isEditableTarget(target) && !target?.closest('[data-emiljs-anchor]')) {
      return false;
    }
    const slide = deck.slides[index];
    if (!slide) return false;
    const sectionEl = findSlideEl(rootEl, slide.id);
    if (!sectionEl || placeholdersInSlide(sectionEl).length === 0) return false;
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
    goToPlaceholder(direction);
    return true;
  }

  // Keyboard shortcuts (issue #373): the bindings live in the registry
  // (`shortcuts/registry.ts`) and one dispatcher routes the keys; a handler
  // returns false to decline a key that doesn't apply right now.
  const nudgeStep = (e: KeyboardEvent): number =>
    e.shiftKey ? NUDGE_PERCENT_LARGE : NUDGE_PERCENT;
  useCommandHandlers({
    copyBlock: (e) => isCopyPasteKey(e) && copySelectedBlocks(),
    pasteBlock: (e) => isCopyPasteKey(e) && pasteBlocks(),
    cutBlock: (e) => isCanvasKey(e) && selected != null && cutSelectedBlocks(),
    duplicateBlock: (e) =>
      isCanvasKey(e) && selected != null && duplicateSelectedBlocks(),
    bringForward: (e) =>
      isCanvasKey(e) && selected != null && arrangeSelectedBlock('forward'),
    sendBackward: (e) =>
      isCanvasKey(e) && selected != null && arrangeSelectedBlock('backward'),
    bringToFront: (e) =>
      isCanvasKey(e) && selected != null && arrangeSelectedBlock('front'),
    sendToBack: (e) =>
      isCanvasKey(e) && selected != null && arrangeSelectedBlock('back'),
    nudgeLeft: (e) =>
      isCanvasKey(e) &&
      selected != null &&
      nudgeSelectedBlocks(-nudgeStep(e), 0),
    nudgeRight: (e) =>
      isCanvasKey(e) &&
      selected != null &&
      nudgeSelectedBlocks(nudgeStep(e), 0),
    nudgeUp: (e) =>
      isCanvasKey(e) &&
      selected != null &&
      nudgeSelectedBlocks(0, -nudgeStep(e)),
    nudgeDown: (e) =>
      isCanvasKey(e) &&
      selected != null &&
      nudgeSelectedBlocks(0, nudgeStep(e)),
    editBlock: (e) => isCanvasKey(e) && selected != null && editSelectedBlock(),
    selectAll: (e) => isCanvasKey(e) && selectAllBlocks(),
    deleteBlock: (e) => isDeleteKey(e) && deleteSelectedBlocks(),
    deselect: () => {
      // `CropOverlay` owns Escape while it's mounted (cancels the pending
      // crop, then calls `onCroppingChange(false)` itself) -- this only needs
      // to stay out of its way, not duplicate the exit.
      if (cropping) return false;
      onSelectChange(null);
      onEditingChange(false);
      setEditPoint(null);
    },
    nextPlaceholder: (e) => stepPlaceholder(e, 1),
    prevPlaceholder: (e) => stepPlaceholder(e, -1),
  });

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
  // embed (SPEC A21, issue #283) needs re-resolving against the open folder
  // every time, not just once.
  useEffect(() => {
    if (!rootEl || !adapter) return;
    void resolveFolderImages(adapter, rootEl);
    void resolveFolderBackgrounds(adapter, rootEl);
    void resolveFolderEmbeds(adapter, rootEl);
  });

  // Copies each dropped/pasted image file into the deck folder, fills any
  // unfilled image placeholder(s) already on the slide with them first
  // (issue #318), and appends the rest as new blocks -- see the module doc
  // comment for the full rationale.
  async function insertImages(
    files: File[],
    dropPoint?: { x: number; y: number },
  ): Promise<void> {
    if (files.length === 0) return;
    const slide = deck.slides[index];
    if (!slide || isSlideLocked(slide)) return;
    const paths: string[] = [];
    for (const file of files) {
      paths.push(
        adapter
          ? await importImageFile(adapter, file, file.type)
          : await readAsDataUrl(file),
      );
    }
    // Issue #151: a drop inside the slide places what's left after the
    // placeholders are filled at the drop point; a drop in the letterboxing
    // around the slide, or a paste, has no point and appends in flow.
    const slideEl = findSlideEl(rootEl, slide.id);
    const slideRect = slideEl?.getBoundingClientRect();
    const dropAt =
      dropPoint && slideRect && pointInRect(slideRect, dropPoint.x, dropPoint.y)
        ? dropPoint
        : null;
    const aspects = dropAt
      ? await Promise.all(files.map((file) => imageAspect(file)))
      : [];

    // Issue #318: fill existing unfilled image placeholders first, in
    // document order, before appending anything new. `placeholderEditTarget`
    // resolves each candidate `<img>` to its *enclosing* top-level block's
    // anchor (the image itself never carries `data-emiljs-anchor` -- the
    // wrapping paragraph does, SPEC A12), and `readImageBlock` doubles as the
    // "is this safely fillable" check: a placeholder nested inside a
    // `.columns`/`.column` wrapper (issue #302) resolves to the *wrapper's*
    // multi-child block, whose text is the whole fenced-div source rather
    // than a single image line, so it fails to parse and is skipped here,
    // left for the append path below instead -- same as before #318.
    const sectionEl = findSlideEl(rootEl, slide.id);
    const placeholderEls = sectionEl
      ? placeholdersInSlide(sectionEl).filter((el) => el.tagName === 'IMG')
      : [];
    let source = slide.source;
    let filledAnchor: string | null = null;
    let fileIndex = 0;
    for (const el of placeholderEls) {
      if (fileIndex >= paths.length) break;
      const anchor = placeholderEditTarget(el)?.anchor;
      const block = anchor && slide.blocks.find((b) => b.anchor === anchor);
      if (!block) continue;
      const { wrapped, parsed } = readImageBlock(source, block);
      if (parsed?.src !== '') continue;
      source = writeImageBlock(source, block, wrapped, '', paths[fileIndex]!);
      filledAnchor = anchor;
      fileIndex++;
    }
    const remaining = paths.slice(fileIndex);

    let newAnchor: string | null = null;
    if (remaining.length > 0) {
      // `<...>`-wrapped (CommonMark's angle-bracket destination form): a
      // bare, unwrapped destination can't contain a space, so a filename
      // like "Screenshot 2026-09-25 at 12.43.49 PM.png" would otherwise fail
      // to parse as an image at all and render as literal text instead.
      const markdown = remaining
        .map((path, n) => {
          const image = `![](<${path}>)`;
          if (!dropAt || !slideRect) return image;
          const box = dropBox(
            slideRect,
            dropAt.x,
            dropAt.y,
            aspects[fileIndex + n] ?? null,
            n,
          );
          return setPositionAttrs(image, box);
        })
        .join('\n\n');
      // Filling a placeholder in place never changes the slide's block
      // count, so `slide.blocks` (the pre-edit anchor list) still correctly
      // numbers the newly appended block(s), same as the no-placeholder case.
      source = insertBlockInSource(source, slide.blocks, markdown);
      newAnchor = `b${slide.blocks.length + remaining.length - 1}`;
    }

    if (source !== slide.source) editSlide(index, source);
    const touchedAnchor = newAnchor ?? filledAnchor;
    if (touchedAnchor) {
      onSelectChange(touchedAnchor);
      pendingScrollAnchorRef.current = touchedAnchor;
    }
  }

  // Issue #318: is `anchor` an unfilled image placeholder (SPEC A26) right
  // now? Drives whether a click/double-click on it opens a file picker
  // directly instead of the usual select/text-edit behavior.
  function isImagePlaceholderAnchor(anchor: string): boolean {
    const slide = deck.slides[index];
    const block = slide?.blocks.find((b) => b.anchor === anchor);
    if (!slide || !block) return false;
    return readImageBlock(slide.source, block).parsed?.src === '';
  }

  // Is `anchor` an image block at all, filled or not? A filled image has no
  // text content for `BlockTextEditor` to edit, so a double-click on one
  // (the `onEditRequest` branch below) must not fall through to that
  // handler's usual "enter text-edit mode" behavior -- doing so used to hide
  // the block's resize handles (`editingAnchor` makes a block being
  // text-edited click-through) for a mode that has nothing to actually edit,
  // making the image look deselected and impossible to drag until the user
  // escaped out of that pointless edit mode first.
  function isImageAnchor(anchor: string): boolean {
    const slide = deck.slides[index];
    const block = slide?.blocks.find((b) => b.anchor === anchor);
    if (!slide || !block) return false;
    return readImageBlock(slide.source, block).parsed !== null;
  }

  // Issue #248: a click on an already-selected `.columns`/`.rows` wrapper
  // selects the `.column`/`.row` child under the pointer (the first click
  // selected the wrapper itself, as before). Clicking outside every child
  // (e.g. the gap between columns) keeps the wrapper selected and clears any
  // child selection.
  function selectChildAtPoint(
    anchor: string,
    point: { x: number; y: number },
  ): void {
    if (!onSelectedChildChange) return;
    const slide = deck.slides[index];
    const block = slide?.blocks.find((b) => b.anchor === anchor);
    const sectionEl = slide && findSlideEl(rootEl, slide.id);
    const wrapperEl = sectionEl?.querySelector(
      `[data-emiljs-anchor="${anchor}"]`,
    );
    if (!slide || !block || !wrapperEl) return;
    const childEls = structuralChildEls(slide.source, block, wrapperEl);
    const hit = childEls.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return (
        point.x >= r.left &&
        point.x <= r.right &&
        point.y >= r.top &&
        point.y <= r.bottom
      );
    });
    onSelectedChildChange(hit === -1 ? null : hit);
  }

  function openPlaceholderFilePicker(anchor: string): void {
    // A real double-click (pointerdown/up twice) fires this component's own
    // `onClick` for the stationary first click, then `onEditRequest` for the
    // browser's `dblclick` right after -- both routed here for a
    // placeholder, so guard against opening the picker flow twice for one
    // gesture.
    if (placeholderFillAnchorRef.current === anchor) return;
    placeholderFillAnchorRef.current = anchor;
    requestImage({
      onChoose: (path) => {
        placeholderFillAnchorRef.current = null;
        fillPlaceholderWithPath(anchor, path);
      },
      onImportNew: () => placeholderFileInputRef.current?.click(),
      onCancel: () => {
        placeholderFillAnchorRef.current = null;
      },
    });
  }

  async function fillPlaceholderFile(
    anchor: string,
    file: File,
  ): Promise<void> {
    const slide = deck.slides[index];
    const block = slide?.blocks.find((b) => b.anchor === anchor);
    if (!slide || !block) return;
    const { wrapped, parsed } = readImageBlock(slide.source, block);
    if (!parsed) return;
    const src = adapter
      ? await importImageFile(adapter, file, file.type)
      : await readAsDataUrl(file);
    // A placeholder's prompt-labeled `alt` isn't a real choice; a genuine
    // replace (issue #371's context menu) keeps the image's own.
    const alt = parsed.src === '' ? '' : parsed.alt;
    const next = writeImageBlock(slide.source, block, wrapped, alt, src);
    if (next !== slide.source) editSlide(index, next);
  }

  /** Issue #162: fills a placeholder with an asset already in the folder, so (unlike `fillPlaceholderFile`) there's no import step -- `path` is already relative to the folder root. Also the "Replace image" write (issue #371). */
  function fillPlaceholderWithPath(anchor: string, path: string): void {
    const slide = deck.slides[index];
    const block = slide?.blocks.find((b) => b.anchor === anchor);
    if (!slide || !block) return;
    const { wrapped, parsed } = readImageBlock(slide.source, block);
    if (!parsed) return;
    const alt = parsed.src === '' ? '' : parsed.alt;
    const next = writeImageBlock(slide.source, block, wrapped, alt, path);
    if (next !== slide.source) editSlide(index, next);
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
      void insertImages(files, { x: e.clientX, y: e.clientY });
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
      // `CropOverlay`'s handles/Confirm/Cancel buttons are `position: fixed`
      // outside `navBarEl`/`contextEl`/the block's own DOM node (like
      // `DragResizeOverlay`'s own handles, the `[aria-label^="Position "]`
      // case just below) -- a click on them must not count as "outside" and
      // exit crop mode out from under the gesture/button it's performing.
      if (cropping) return;
      const target = e.target as Element | null;
      if (navBarEl && target && navBarEl.contains(target)) return;
      if (actionsEl && target && actionsEl.contains(target)) return;
      // Controls moved into a bar section's "..." menu are outside those rows.
      if (target?.closest('.ed-ovf-panel')) return;
      if (contextEl && target && contextEl.contains(target)) return;
      if (target?.closest('[aria-label^="Position "]')) return;
      // The right-click menu is a portal outside every region above; a press
      // on one of its items must not clear the selection it acts on.
      if (target?.closest(`.${CANVAS_CONTEXT_MENU_CLASS}`)) return;
      // Issue #369: "Add element" lives in the menu bar's end slot, outside
      // the regions above, and acts on the selection (a column/row child).
      if (target?.closest(`[${ADD_ELEMENT_MENU_ATTR}]`)) return;
      // Portaled toolbar popovers (the shared color picker) opt in with the
      // same attribute that keeps `BlockTextEditor` from ending on blur.
      if (target?.closest('[data-emiljs-keep-editing]')) return;
      if (editing && selected != null) {
        if (target?.closest(`[data-emiljs-anchor="${selected}"]`)) return;
      }
      onSelectChange(null);
      onEditingChange(false);
      setEditPoint(null);
    }
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [
    editing,
    cropping,
    selected,
    navBarEl,
    actionsEl,
    contextEl,
    onSelectChange,
    onEditingChange,
  ]);

  const deselect = (): void => {
    onSelectChange(null);
    onEditingChange(false);
    setEditPoint(null);
  };
  const resetPosition = (): void => {
    const block = deck.slides[index]?.blocks.find((b) => b.anchor === selected);
    if (!block) return;
    const slide = deck.slides[index]!;
    if (isBlockLocked(slide, block)) return;
    const next = resetPositionAttrs(slide.source, block);
    if (next !== slide.source) editSlide(index, next);
  };

  // Issue #371: right-click on a block or the slide background opens
  // `CanvasContextMenu`. Native menus stay for editable targets (copy, paste
  // and spellcheck), and for anything that already handled the event itself
  // (a filmstrip thumbnail). Everywhere else the webview's own Reload/Inspect
  // menu is suppressed in production builds.
  useEffect(() => {
    function onContextMenu(e: MouseEvent): void {
      if (e.defaultPrevented) return;
      const target = e.target as Element | null;
      if (isEditableTarget(target)) return;
      const suppressNative = (): void => {
        if (import.meta.env.PROD) e.preventDefault();
      };
      if (editing || cropping) return suppressNative();
      const paneEl = rootEl?.closest('.deck-fit')?.parentElement;
      const label = target
        ?.closest('[aria-label^="Position "]')
        ?.getAttribute('aria-label');
      const anchor = label ? label.slice('Position '.length) : null;
      const group = !!target?.closest('[aria-label="Group selection"]');
      if (
        anchor == null &&
        !group &&
        !(paneEl && target && paneEl.contains(target))
      ) {
        return suppressNative();
      }
      e.preventDefault();
      const menuAnchor = group ? selected : anchor;
      // A block outside the current selection becomes the selection; one
      // inside it keeps the group, so the actions apply to all of it.
      if (
        menuAnchor != null &&
        menuAnchor !== selected &&
        !extraSelected.includes(menuAnchor)
      ) {
        onSelectChange(menuAnchor);
      }
      setCanvasMenu({ x: e.clientX, y: e.clientY, anchor: menuAnchor });
    }
    window.addEventListener('contextmenu', onContextMenu);
    return () => window.removeEventListener('contextmenu', onContextMenu);
  }, [editing, cropping, rootEl, selected, extraSelected, onSelectChange]);

  function canvasMenuItems(anchor: string | null): CanvasMenuItem[] {
    const slide = deck.slides[index];
    if (!slide) return [];
    const slideLocked = isSlideLocked(slide);
    if (anchor == null) {
      return [
        {
          label: 'Paste',
          command: 'pasteBlock',
          disabled: slideLocked || blockClipboardRef.current === null,
          onSelect: () => void pasteBlocks(),
        },
        {
          label: 'Add element',
          disabled: slideLocked,
          onSelect: () =>
            window.dispatchEvent(new CustomEvent(OPEN_ADD_ELEMENT_EVENT)),
        },
      ];
    }
    const block = slide.blocks.find((b) => b.anchor === anchor);
    if (!block) return [];
    const single = extraSelected.length === 0;
    const unlocked = !slideLocked && !isBlockLocked(slide, block);
    const items: CanvasMenuItem[] = [];
    const parsed = single ? readImageBlock(slide.source, block).parsed : null;
    if (parsed?.src === '') {
      items.push({
        label: 'Choose image',
        disabled: !unlocked,
        onSelect: () => openPlaceholderFilePicker(anchor),
      });
    } else if (parsed) {
      items.push(
        {
          label: 'Crop',
          disabled: !unlocked,
          onSelect: () => onCroppingChange(true),
        },
        {
          label: 'Replace image',
          disabled: !unlocked,
          onSelect: () => openPlaceholderFilePicker(anchor),
        },
      );
    }
    // A table's row/column commands live in the Table toolbar and need a
    // focused grid cell, so the menu offers the way into grid-edit mode.
    const blockEl = findSlideEl(rootEl, slide.id)?.querySelector(
      `[data-emiljs-anchor="${anchor}"]`,
    );
    if (single && blockEl?.tagName === 'TABLE') {
      items.push({
        label: 'Edit table',
        disabled: !unlocked,
        onSelect: () => {
          onEditingChange(true);
          setEditPoint(null);
        },
      });
    }
    const alignLabels: [AlignAction, string][] = [
      ['left', 'Align left'],
      ['center', 'Align center'],
      ['right', 'Align right'],
      ['top', 'Align top'],
      ['middle', 'Align middle'],
      ['bottom', 'Align bottom'],
    ];
    for (const [action, label] of alignLabels) {
      items.push({
        label,
        disabled: !unlocked,
        onSelect: () => alignSelectedBlocks(action),
      });
    }
    if (!single) {
      const enough = selectedUnlockedIndexes().length >= 3;
      items.push(
        {
          label: 'Distribute horizontally',
          disabled: !enough,
          onSelect: () => distributeSelectedBlocks('horizontal'),
        },
        {
          label: 'Distribute vertically',
          disabled: !enough,
          onSelect: () => distributeSelectedBlocks('vertical'),
        },
      );
    }
    items.push(
      {
        label: 'Duplicate',
        command: 'duplicateBlock',
        disabled: slideLocked,
        onSelect: () => void duplicateSelectedBlocks(),
      },
      {
        label: 'Reset position',
        disabled: !unlocked || !single,
        onSelect: resetPosition,
      },
      {
        label: 'Delete',
        command: 'deleteBlock',
        disabled: selectedUnlockedIndexes().length === 0,
        onSelect: () => {
          onSelectChange(null);
          removeBlock(index, selectedUnlockedIndexes());
        },
      },
    );
    return items;
  }

  // Desktop: Slide > Previous/Next, Edit > Deselect/Reset Position. The
  // toolbar has no slide navigation (the filmstrip owns it in a browser tab),
  // and only a browser tab gets Deselect/Reset position buttons.
  useMenuEvents({
    'editor-prev-slide': () => {
      if (index > 0) prev();
    },
    'editor-next-slide': () => {
      if (index < total - 1) next();
    },
    'editor-deselect': deselect,
    'editor-reset-position': resetPosition,
  });
  useMenuEnabled('editor-prev-slide', index > 0);
  useMenuEnabled('editor-next-slide', index < total - 1);
  useMenuEnabled('editor-deselect', selected != null);
  useMenuEnabled('editor-reset-position', selected != null);

  // The canvas view toggles (rulers, grid, snapping, guides, smart guides) are
  // View menu items on desktop, with the grid step as a submenu and the
  // checkmarks pushed back from the real setting. A browser tab has no menu or
  // bar entry for them: their keyboard shortcuts are the way in there.
  const toggleView = (
    key: 'rulers' | 'grid' | 'snapToGrid' | 'guides' | 'smartGuides',
  ): void => updateView({ [key]: !view[key] });
  const clearGuides = (): boolean => {
    if (guides.length === 0) return false;
    setGuides([]);
    return true;
  };
  useCommandHandlers({
    toggleRulers: () => toggleView('rulers'),
    toggleGrid: () => toggleView('grid'),
    toggleSnapToGrid: () => toggleView('snapToGrid'),
    toggleGuides: () => toggleView('guides'),
    toggleSmartGuides: () => toggleView('smartGuides'),
    clearGuides,
  });
  useMenuEvents({
    'editor-view-rulers': () => toggleView('rulers'),
    'editor-view-grid': () => toggleView('grid'),
    'editor-view-snap-to-grid': () => toggleView('snapToGrid'),
    'editor-view-guides': () => toggleView('guides'),
    'editor-view-smart-guides': () => toggleView('smartGuides'),
    'editor-view-clear-guides': clearGuides,
    'editor-grid-step': (index) => {
      const step = GRID_STEPS[index as number];
      if (step !== undefined) updateView({ gridStep: step });
    },
  });
  useMenuChecked('editor-view-rulers', showRulers);
  useMenuChecked('editor-view-grid', showGrid);
  useMenuChecked('editor-view-snap-to-grid', snapToGrid);
  useMenuChecked('editor-view-guides', showGuides);
  useMenuChecked('editor-view-smart-guides', smartGuides);
  useMenuEnabled('editor-view-clear-guides', guides.length > 0);
  useChoiceMenu(
    'grid-step',
    GRID_STEPS.map((step) => ({
      label: `${step} units`,
      checked: step === gridStep,
    })),
  );

  return (
    <>
      {(actionsEl ?? navBarEl) && !isTauriRuntime() && (
        <BarItem
          id="actions"
          order={20}
          keep={30}
          target={(actionsEl ?? navBarEl)!}
        >
          <>
            <Tooltip label="Deselect" command="deselectAll" showLabel>
              <button
                type="button"
                className="ed-icon-button"
                aria-label="Deselect"
                onClick={deselect}
                disabled={selected == null}
              >
                <DeselectIcon />
              </button>
            </Tooltip>
            <Tooltip label="Reset position" command="resetPosition" showLabel>
              <button
                type="button"
                className="ed-icon-button"
                aria-label="Reset position"
                onClick={resetPosition}
                disabled={selected == null}
              >
                <ResetPositionIcon />
              </button>
            </Tooltip>
          </>
        </BarItem>
      )}

      {slideGeometry && showGrid && (
        <GridOverlay
          rect={slideGeometry.rect}
          canvas={slideGeometry.canvas}
          step={gridStep}
        />
      )}
      {slideGeometry && showRulers && (
        <Rulers
          rect={slideGeometry.rect}
          canvas={slideGeometry.canvas}
          guideDrag={showGuides ? guideDrag : undefined}
        />
      )}
      <DragResizeOverlay
        snap={
          slideGeometry && (snapToGrid || guidesActive || smartGuides)
            ? {
                grid: snapToGrid
                  ? { step: gridStep, canvas: slideGeometry.canvas }
                  : undefined,
                guides: guidesActive
                  ? { items: guides, canvas: slideGeometry.canvas }
                  : undefined,
                smart: smartGuides
                  ? { canvas: slideGeometry.canvas }
                  : undefined,
              }
            : undefined
        }
        index={index}
        selected={selected}
        onSelect={onSelectChange}
        extraSelected={extraSelected}
        marqueeEl={rootEl?.closest('.deck-fit')?.parentElement}
        onSelectionChange={(anchors) => {
          onSelectChangeProp(anchors[0] ?? null);
          setExtraSelected(anchors.slice(1));
          onEditingChange(false);
        }}
        onClick={(anchor, point) => {
          // Issue #318: a plain click on an already-selected image
          // placeholder opens the file picker directly rather than doing
          // nothing (its usual "clicked while selected" outcome would
          // otherwise be a drag-to-move gesture, same as any other block).
          if (isImagePlaceholderAnchor(anchor)) {
            openPlaceholderFilePicker(anchor);
            return;
          }
          selectChildAtPoint(anchor, point);
        }}
        onEditRequest={(anchor, point) => {
          if (isImagePlaceholderAnchor(anchor)) {
            onSelectChange(anchor);
            openPlaceholderFilePicker(anchor);
            return;
          }
          onSelectChange(anchor);
          // A filled image has no text for BlockTextEditor to edit -- stay
          // merely selected (handles visible, draggable) instead.
          if (isImageAnchor(anchor)) return;
          onEditingChange(true);
          setEditPoint(point);
        }}
        editingAnchor={editing || cropping ? selected : null}
      />
      {slideGeometry && showGuides && (
        <CanvasGuides
          rect={slideGeometry.rect}
          canvas={slideGeometry.canvas}
          guides={guides}
          controller={guideDrag}
          onChange={setGuides}
        />
      )}

      {selected != null && selectedChild != null && !editing && (
        <>
          <ChildSelectionOutline anchor={selected} child={selectedChild} />
          <ChildSplitter anchor={selected} child={selectedChild} />
        </>
      )}

      {editing && selected != null && (
        <BlockTextEditor
          index={index}
          anchor={selected}
          caretPoint={editPoint}
          onDone={() => onEditingChange(false)}
          onAdvance={() => goToPlaceholder(1)}
        />
      )}

      {cropping && selected != null && (
        <CropOverlay
          index={index}
          anchor={selected}
          onDone={() => onCroppingChange(false)}
        />
      )}

      {adjustingBackground && (
        <BackgroundOverlay
          index={index}
          onDone={() => onAdjustingBackgroundChange?.(false)}
        />
      )}

      <input
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          const anchor = placeholderFillAnchorRef.current;
          e.target.value = '';
          placeholderFillAnchorRef.current = null;
          if (file && anchor) void fillPlaceholderFile(anchor, file);
        }}
        // Dismissing the dialog without picking a file fires the native
        // `cancel` event (not React's typed `onChange`/synthetic events) --
        // without clearing the ref here too, `openPlaceholderFilePicker`'s
        // same-anchor guard (for the double-click case above) would wrongly
        // keep blocking a retry on the same placeholder forever.
        ref={(el) => {
          placeholderFileInputRef.current = el;
          if (!el) return;
          const onCancel = (): void => {
            placeholderFillAnchorRef.current = null;
          };
          el.addEventListener('cancel', onCancel);
          return () => el.removeEventListener('cancel', onCancel);
        }}
      />
      {imageLibraryDialog}

      {canvasMenu && (
        <CanvasContextMenu
          x={canvasMenu.x}
          y={canvasMenu.y}
          label={canvasMenu.anchor == null ? 'Slide actions' : 'Block actions'}
          items={canvasMenuItems(canvasMenu.anchor)}
          onClose={closeCanvasMenu}
        />
      )}
    </>
  );
}
