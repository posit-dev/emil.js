/**
 * The contextual formatting toolbar (plan: contextual-formatting-toolbar):
 * one self-contained "block" -- following the same portal pattern
 * `AddElementMenu.tsx` uses -- that shows a different set of controls
 * depending on what's currently selected, so it can later be moved to a
 * different portal target (e.g. a floating panel) without touching the
 * sub-toolbars it renders.
 *
 * Unlike `selected` (the block's anchor, a `BlockAnchor` has no tag/type of
 * its own -- SPEC A12), which kind of toolbar to show is derived from the
 * selected anchor's live rendered DOM node via `@emiljs/editor`'s shared
 * `getElementKind`, the same lookup `ElementList`/`BlockTextEditor` do. A
 * block wrapped in a fenced div (issue #117 -- most commonly a drag/resize
 * position wrapper, SPEC A13: dragging or resizing *any* block, including an
 * image, wraps it) renders as a bare `<div>` at its anchor -- classifying
 * *that* node would call every positioned image/table/etc. "text" (`DIV` is
 * a `getElementKind` text tag), so this unwraps to the wrapper's single
 * content child first, exactly the node `BlockTextEditor` itself makes
 * editable.
 *
 * Text formatting only shows once `editing` is true (the block is actually
 * being typed into, matching "only visible when text is about to be
 * modified") -- table and image formatting show as soon as that kind of
 * block is merely selected, since neither has a separate contentEditable-style
 * edit mode the way text blocks do.
 */
import { createPortal } from 'react-dom';
import {
  findSlideEl,
  getElementKind,
  isFencedWrapper,
  readLockedAttr,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';
import { ChildPropertyEditor } from './ChildSelection.js';
import { ImageToolbar } from './ImageToolbar.js';
import type { StorageAdapter } from './storage/adapter.js';
import { TableToolbar } from './TableToolbar.js';
import { TextFormatToolbar } from './TextFormatToolbar.js';

export function ContextualToolbar({
  contextEl,
  selected,
  selectedChild = null,
  editing,
  cropping,
  onCroppingChange,
  adapter,
}: {
  /** Portal target this toolbar renders into (the `MenuBar` slot today; swapping this is the whole "pop it out later" story). */
  contextEl: HTMLDivElement | null;
  /** The currently selected block's anchor, shared with the canvas/element list. */
  selected: string | null;
  /** Issue #248: the selected `.column`/`.row` child of the selected wrapper, if any; swaps in `ChildPropertyEditor` for per-child class/attribute editing. */
  selectedChild?: number | null;
  /** Whether the selected block is actively being edited (live `contentEditable`/table-textarea), not just selected. */
  editing: boolean;
  /** Whether the selected image block is in `CropOverlay`'s on-canvas crop gesture (issue #209), shared with `EditorCanvas`. */
  cropping: boolean;
  onCroppingChange: (cropping: boolean) => void;
  /** Threaded through to `ImageToolbar`'s "Replace image" (mirrors `EditorCanvas`'s own `adapter` prop). */
  adapter?: StorageAdapter | null;
}): React.JSX.Element | null {
  const { deck, index, rootEl } = useEmilDeck();

  if (!contextEl || selected == null) return null;

  const slide = deck.slides[index];
  const sectionEl = slide ? findSlideEl(rootEl, slide.id) : null;
  const wrapperEl =
    sectionEl?.querySelector(`[data-emiljs-anchor="${selected}"]`) ?? null;
  const block = slide?.blocks.find((b) => b.anchor === selected);
  // A locked block (issue #172) can't be edited, so it gets no formatting toolbar.
  if (slide && block && readLockedAttr(slide.source, block)) return null;
  const wrapped = !!slide && !!block && isFencedWrapper(slide.source, block);
  const el =
    wrapped && wrapperEl?.children.length === 1
      ? wrapperEl.children[0]!
      : wrapperEl;
  const kind = getElementKind(el);

  const toolbar =
    selectedChild != null && !editing ? (
      <ChildPropertyEditor anchor={selected} child={selectedChild} />
    ) : kind === 'text' && editing ? (
      <TextFormatToolbar anchor={selected} />
    ) : kind === 'table' ? (
      <TableToolbar anchor={selected} />
    ) : kind === 'image' ? (
      <ImageToolbar
        anchor={selected}
        adapter={adapter}
        cropping={cropping}
        onCroppingChange={onCroppingChange}
      />
    ) : null;

  if (!toolbar) return null;

  return createPortal(toolbar, contextEl);
}
