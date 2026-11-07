/**
 * The split-view source pane (issue #165): the deck's raw Markdown, read-only,
 * docked beside the canvas, replacing the old modal "Deck source" dialog. It
 * always shows what the deck serializes to, so canvas edits and undo show up
 * as they happen. The text is selectable and copyable but not editable.
 *
 * Navigation follows both ways: the slide under the caret becomes the current
 * slide, and moving to another slide scrolls the pane to its first line.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { getSlideSourceOffsets, serialize } from '@emiljs/core';
import { useEmilDeck } from '@emiljs/react';
import { usePref } from './appPrefs.js';
import { classifyLines } from './sourceHighlight.js';
import type { LineKind } from './sourceHighlight.js';
import { useMenuEvents } from './nativeMenu.js';
import {
  DEFAULT_SOURCE_FONT_PX,
  focusInSourcePane,
  SOURCE_FONT_PREF,
  SOURCE_FONT_STEP_PX,
  SOURCE_PANE_ATTR,
  stepSourceFont,
} from './sourceFontSize.js';

/** How each kind of line is painted behind the text. */
const LINE_STYLE: Record<LineKind, React.CSSProperties> = {
  text: { display: 'block' },
  separator: {
    display: 'block',
    color: 'var(--ed-accent)',
    fontWeight: 700,
    background: 'var(--ed-accent-tint)',
  },
  'yaml-fence': {
    display: 'block',
    color: 'var(--ed-text-faint)',
    background: 'var(--ed-surface-hover)',
  },
  yaml: {
    display: 'block',
    color: 'var(--ed-text-muted)',
    background: 'var(--ed-surface-hover)',
  },
};

/** Line height as a multiple of the font size. */
const LINE_HEIGHT_RATIO = 1.55;
const MIN_WIDTH = 240;
const DEFAULT_WIDTH = 420;

/** The slide whose source starts at or before `caret`. */
export function slideAtOffset(
  offsets: readonly number[],
  caret: number,
): number {
  let found = 0;
  for (let i = 0; i < offsets.length; i++) {
    if (offsets[i]! <= caret) found = i;
  }
  return found;
}

/**
 * How tall `text` renders in `el`'s own box: with soft wrapping a line can take
 * several rows, so the top of a slide cannot be found by counting lines. Laid
 * out in a hidden copy of the textarea's width and font.
 */
function heightBefore(el: HTMLTextAreaElement, text: string): number {
  const style = getComputedStyle(el);
  const lineHeight = parseFloat(style.lineHeight) || 20;
  const mirror = document.createElement('div');
  mirror.style.cssText = `position:absolute;visibility:hidden;left:-9999px;white-space:pre-wrap;overflow-wrap:break-word;box-sizing:border-box;width:${el.clientWidth}px;padding:${style.padding};font:${style.font};line-height:${style.lineHeight}`;
  // A trailing newline adds no row to a block, but does in a textarea.
  mirror.textContent = text + '\u200b';
  document.body.appendChild(mirror);
  const height = mirror.offsetHeight - parseFloat(style.paddingBottom || '0');
  mirror.remove();
  return Math.max(0, height - lineHeight);
}

/**
 * A docked column on the right, with a drag handle on its left edge to resize
 * it. The width is remembered across launches under `prefKey`. `elRef` hands the
 * content node to the pane (`SourcePane`, `OverflowCheck`), which portals into it.
 */
export function PaneDock({
  elRef,
  label,
  resizeLabel,
  prefKey,
}: {
  elRef: (el: HTMLDivElement | null) => void;
  /** The region's accessible name. */
  label: string;
  /** The resize handle's accessible name. */
  resizeLabel: string;
  /** The preference the width is stored under. */
  prefKey: string;
}): React.JSX.Element {
  const [stored, setStored] = usePref<number>(prefKey, DEFAULT_WIDTH);
  const [drag, setDrag] = useState<number | null>(null);
  const width = drag ?? stored;

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    let latest = startWidth;
    const clamp = (value: number): number =>
      Math.max(MIN_WIDTH, Math.min(value, window.innerWidth * 0.8));
    const onMove = (ev: PointerEvent): void => {
      latest = clamp(startWidth + (startX - ev.clientX));
      setDrag(latest);
    };
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setStored(latest);
      setDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      role="region"
      aria-label={label}
      style={{
        display: 'flex',
        flexShrink: 0,
        width,
        minHeight: 0,
        borderLeft: '1px solid var(--ed-border)',
        position: 'relative',
      }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={resizeLabel}
        onPointerDown={onPointerDown}
        style={{
          position: 'absolute',
          left: -3,
          top: 0,
          bottom: 0,
          width: 6,
          cursor: 'col-resize',
          zIndex: 1,
        }}
      />
      <div ref={elRef} style={{ display: 'flex', flex: 1, minWidth: 0 }} />
    </div>
  );
}

/** The source pane's dock. */
export function SourceDock({
  elRef,
}: {
  elRef: (el: HTMLDivElement | null) => void;
}): React.JSX.Element {
  return (
    <PaneDock
      elRef={elRef}
      label="Deck source"
      resizeLabel="Resize source pane"
      prefKey="source-pane-width"
    />
  );
}

export function SourcePane({
  sourceEl,
}: {
  /** Portal target inside the dock. */
  sourceEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { deck, index, go } = useEmilDeck();
  const serialized = useMemo(() => serialize(deck), [deck]);
  const offsets = useMemo(() => getSlideSourceOffsets(deck), [deck]);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [fontPx, setFontPx] = usePref<number>(
    SOURCE_FONT_PREF,
    DEFAULT_SOURCE_FONT_PX,
  );
  const lineHeightPx = Math.round(fontPx * LINE_HEIGHT_RATIO);

  // Desktop: the View > Zoom items (Cmd+= / Cmd+- / Cmd+0) change the text
  // size while focus is in the pane. The canvas ignores them then.
  useMenuEvents({
    'editor-zoom-in': () => {
      if (focusInSourcePane())
        setFontPx(stepSourceFont(fontPx, SOURCE_FONT_STEP_PX));
    },
    'editor-zoom-out': () => {
      if (focusInSourcePane())
        setFontPx(stepSourceFont(fontPx, -SOURCE_FONT_STEP_PX));
    },
    'editor-zoom-reset': () => {
      if (focusInSourcePane()) setFontPx(DEFAULT_SOURCE_FONT_PX);
    },
  });
  // The slide index the pane itself just selected, so following it does not
  // scroll the pane away from the caret.
  const fromCaretRef = useRef<number | null>(null);

  // Moving to another slide (filmstrip, keys) scrolls the pane to its first
  // line.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (fromCaretRef.current === index) {
      fromCaretRef.current = null;
      return;
    }
    const offset = offsets[index] ?? 0;
    el.scrollTop = Math.max(
      0,
      heightBefore(el, serialized.slice(0, offset)) - lineHeightPx * 2,
    );
    // Only a change of slide moves the view, not each canvas edit.
  }, [index, sourceEl]);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const lines = useMemo(() => serialized.split('\n'), [serialized]);
  const kinds = useMemo(() => classifyLines(serialized), [serialized]);

  const syncBackdrop = (): void => {
    const text = textareaRef.current;
    const back = backdropRef.current;
    if (text && back) back.scrollTop = text.scrollTop;
  };

  // The textarea's scrollbar narrows its text column; give the backdrop the
  // same right padding so both wrap at the same place.
  useLayoutEffect(() => {
    const text = textareaRef.current;
    const back = backdropRef.current;
    if (!text || !back) return;
    const bar = text.offsetWidth - text.clientWidth;
    back.style.paddingRight = `calc(0.75rem + ${Math.max(0, bar)}px)`;
    syncBackdrop();
  });

  const followCaret = (): void => {
    const el = textareaRef.current;
    if (!el) return;
    const slide = slideAtOffset(offsets, el.selectionStart);
    if (slide === index) return;
    fromCaretRef.current = slide;
    go(slide);
  };

  if (!sourceEl) return null;

  const textStyle: React.CSSProperties = {
    padding: '0.75rem',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: `${fontPx}px`,
    lineHeight: `${lineHeightPx}px`,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    boxSizing: 'border-box',
  };

  return createPortal(
    <div
      style={{
        position: 'relative',
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        background: 'var(--ed-surface-sunken)',
      }}
    >
      {/* The highlighting sits behind the transparent textarea and scrolls
          with it. */}
      <div
        ref={backdropRef}
        aria-hidden="true"
        style={{
          ...textStyle,
          position: 'absolute',
          inset: 0,
          overflow: 'hidden',
          pointerEvents: 'none',
          color: 'var(--ed-text)',
        }}
      >
        {lines.map((line, i) => (
          <span key={i} style={LINE_STYLE[kinds[i] ?? 'text']}>
            {line || '​'}
          </span>
        ))}
      </div>
      <textarea
        ref={textareaRef}
        aria-label="Deck source"
        {...{ [SOURCE_PANE_ATTR]: '' }}
        readOnly
        spellCheck={false}
        wrap="soft"
        value={serialized}
        onKeyUp={followCaret}
        onClick={followCaret}
        onScroll={syncBackdrop}
        style={{
          ...textStyle,
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          resize: 'none',
          border: 'none',
          outline: 'none',
          overflow: 'auto',
          background: 'transparent',
          color: 'transparent',
          caretColor: 'var(--ed-text)',
        }}
      />
    </div>,
    sourceEl,
  );
}
