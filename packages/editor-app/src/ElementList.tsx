/**
 * The right-side-turned-shared-sidebar element list (issue #132): one row per
 * top-level block on the active slide (the same `slide.blocks`/`BlockAnchor`
 * units `DragResizeOverlay`/`BlockTextEditor` already operate on), sharing
 * the filmstrip's sidebar slot via a tab toggle in `App.tsx` rather than
 * being permanently docked side-by-side with it.
 *
 * Selecting a row drives the same controlled `selected` state
 * `DragResizeOverlay` already tracks (lifted out of `EditorCanvas` into
 * `App.tsx` so both this list and the canvas share it) — clicking a row
 * selects the block on canvas, and clicking a block on canvas highlights its
 * row here, with no separate "hover" concept in between (click-only, per the
 * issue's scope).
 *
 * A `BlockAnchor` carries only a source line range (SPEC A12), no tag/type —
 * so a row's type label is read straight off the live DOM node, the same ad
 * hoc `tagName` lookup `DragResizeOverlay`/`BlockTextEditor` already use for
 * per-block-type behavior (e.g. suppressing a table's resize handles).
 */
import { createPortal } from 'react-dom';
import type { BlockAnchor } from '@emiljs/core';
import { blockText, findSlideEl } from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';
import './element-list.css';

const PREVIEW_LENGTH = 40;

const TAG_LABELS: Record<string, string> = {
  H1: 'Heading',
  H2: 'Heading',
  H3: 'Heading',
  H4: 'Heading',
  H5: 'Heading',
  H6: 'Heading',
  P: 'Paragraph',
  UL: 'List',
  OL: 'List',
  DL: 'Definition list',
  TABLE: 'Table',
  BLOCKQUOTE: 'Quote',
  PRE: 'Code block',
  DIV: 'Container',
};

/** A human label for a block's type, read off its live DOM node's tag (a `<p>` wrapping only an `<img>` is labeled "Image" rather than "Paragraph"). */
function labelFor(el: Element | null): string {
  if (!el) return 'Block';
  if (
    el.tagName === 'P' &&
    el.children.length === 1 &&
    el.children[0]!.tagName === 'IMG'
  ) {
    return 'Image';
  }
  return TAG_LABELS[el.tagName] ?? 'Block';
}

/** A single-line, ellipsized preview of a block's raw source text. */
function previewFor(source: string, block: BlockAnchor): string {
  const text = blockText(source, block).replace(/\s+/g, ' ').trim();
  return text.length > PREVIEW_LENGTH
    ? `${text.slice(0, PREVIEW_LENGTH).trimEnd()}…`
    : text;
}

export function ElementList({
  sidebarEl,
  selected,
  onSelectChange,
}: {
  sidebarEl: HTMLDivElement | null;
  selected: string | null;
  onSelectChange: (anchor: string | null) => void;
}): React.JSX.Element | null {
  const { deck, index, rootEl } = useEmilDeck();

  if (!sidebarEl) return null;

  const slide = deck.slides[index];
  if (!slide) return null;

  const sectionEl = findSlideEl(rootEl, slide.id);

  return createPortal(
    <div role="list" aria-label="Elements" className="element-list">
      {slide.blocks.length === 0 && (
        <p className="element-list-empty">No elements on this slide.</p>
      )}
      {slide.blocks.map((block) => {
        const el =
          sectionEl?.querySelector(`[data-emiljs-anchor="${block.anchor}"]`) ??
          null;
        const active = selected === block.anchor;
        return (
          <button
            key={block.anchor}
            type="button"
            role="listitem"
            aria-label={`${labelFor(el)} block`}
            aria-current={active ? 'true' : undefined}
            onClick={() => onSelectChange(block.anchor)}
            className="element-list-row"
            data-active={active ? 'true' : undefined}
          >
            <span className="element-list-row-type">{labelFor(el)}</span>
            <span className="element-list-row-preview">
              {previewFor(slide.source, block)}
            </span>
          </button>
        );
      })}
    </div>,
    sidebarEl,
  );
}
