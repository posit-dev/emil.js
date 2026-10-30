/**
 * On-canvas outline and attribute editor for a selected `.column`/`.row`
 * child of a `.columns`/`.rows` wrapper (issue #248). See
 * `@emiljs/editor`'s `childBlocks.ts` for the addressing scheme: a child is
 * `(wrapper anchor, child index)`, resolved positionally against the
 * wrapper's own source and rendered DOM, since A12 gives nested content no
 * anchor of its own.
 *
 * `ChildSelectionOutline` is a click-through `position: fixed` frame around
 * the child's live rect, re-measured whenever the deck re-renders and on
 * resize/scroll (the same measure-on-change discipline `DragResizeOverlay`
 * follows, never per pointermove). `ChildPropertyEditor` is the toolbar
 * field: an uncontrolled text input holding the child's raw attribute block
 * (`.column width=60`), committed on blur/Enter through `setChildAttrs` and
 * `editSlide`, same as the other contextual toolbars' fields.
 */
import { useLayoutEffect, useReducer } from 'react';
import {
  findSlideEl,
  readChildAttrs,
  setChildAttrs,
  structuralChildClass,
  structuralChildEls,
  structuralChildren,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';
import { BAR_ROWS, OverflowBar } from './overflow/bar.js';

export function ChildSelectionOutline({
  anchor,
  child,
}: {
  anchor: string;
  child: number;
}): React.JSX.Element | null {
  const { deck, index, rootEl } = useEmilDeck();
  const [, remeasure] = useReducer((n: number) => n + 1, 0);

  // The slide's DOM commits after this component renders (it belongs to the
  // sibling `<Slide>`), so a read during render would be one edit behind;
  // re-render once after every deck change, and on layout changes.
  useLayoutEffect(() => {
    remeasure();
  }, [deck]);
  useLayoutEffect(() => {
    window.addEventListener('resize', remeasure);
    window.addEventListener('scroll', remeasure, true);
    return () => {
      window.removeEventListener('resize', remeasure);
      window.removeEventListener('scroll', remeasure, true);
    };
  }, []);

  const slide = deck.slides[index];
  const block = slide?.blocks.find((b) => b.anchor === anchor);
  const sectionEl = slide ? findSlideEl(rootEl, slide.id) : null;
  const wrapperEl = sectionEl?.querySelector(
    `[data-emiljs-anchor="${anchor}"]`,
  );
  if (!slide || !block || !wrapperEl) return null;
  const el = structuralChildEls(slide.source, block, wrapperEl)[child];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return (
    <div
      role="group"
      aria-label={`Selected ${structuralChildClass(slide.source, block) ?? 'child'}`}
      style={{
        position: 'fixed',
        left: r.left,
        top: r.top,
        width: r.width,
        height: r.height,
        outline: '2px dashed #2563eb',
        outlineOffset: -2,
        pointerEvents: 'none',
        zIndex: 2,
      }}
    />
  );
}

export function ChildPropertyEditor({
  anchor,
  child,
}: {
  anchor: string;
  child: number;
}): React.JSX.Element | null {
  const { deck, index, editSlide } = useEmilDeck();
  const slide = deck.slides[index];
  const block = slide?.blocks.find((b) => b.anchor === anchor);
  if (!slide || !block) return null;
  const requiredClass = structuralChildClass(slide.source, block);
  const target = structuralChildren(slide.source, block)[child];
  if (!requiredClass || !target) return null;

  const attrs = readChildAttrs(slide.source, target);

  function commit(value: string): void {
    const next = setChildAttrs(slide!.source, target!, value, requiredClass!);
    if (next !== slide!.source) editSlide(index, next);
  }

  return (
    <OverflowBar moreLabel="More child options" rows={BAR_ROWS}>
      <label>
        {`${requiredClass === 'column' ? 'Column' : 'Row'} attributes `}
        <input
          // Remount on a different child / external change so the field shows
          // the child's current attributes (uncontrolled, commit on blur).
          key={`${anchor}/${child}/${attrs}`}
          type="text"
          defaultValue={attrs}
          spellCheck={false}
          onBlur={(e) => commit(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
      </label>
    </OverflowBar>
  );
}
