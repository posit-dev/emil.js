/**
 * Splitter for a selected `.column`/`.row` (issue #249). A `.column`'s `width`
 * is a share of the flex line, not an absolute canvas box, so
 * `DragResizeOverlay`'s free-form drag doesn't apply: instead the edge it
 * shares with its neighbour is a draggable (and arrow-key operable) separator,
 * like a resizable-pane splitter. Moving it trades size between the two
 * adjacent children, so every other child keeps its size, and commits both
 * children's `width` attributes in one `editSlide` call on release.
 *
 * Sizes are measured once at pointerdown and turned into percentages of the
 * wrapper's own rect (scale-independent, since the deck may be transformed);
 * pointermove is pure arithmetic plus a live write to the two real nodes,
 * through the same `--emiljs-pos-w`/`data-emiljs-positioned` contract the
 * committed render produces, so the handoff at pointerup doesn't jump.
 */
import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import {
  findSlideEl,
  setChildWidths,
  structuralChildClass,
  structuralChildEls,
} from '@emiljs/editor';
import { useEmilDeck } from '@emiljs/react';

/** The smallest share of the wrapper either neighbour may shrink to, in percent. */
const MIN_SHARE = 10;
const KEY_STEP = 1;
const KEY_STEP_SHIFT = 5;
const HIT_PX = 10;

interface Gesture {
  pointerId: number;
  startClient: number;
  /** Both neighbours' sizes along the split axis, in viewport px. */
  aPx: number;
  bPx: number;
  /** The wrapper's size along the axis, in viewport px. */
  wrapperPx: number;
  aEl: HTMLElement;
  bEl: HTMLElement;
}

/** Clamp `delta` (px) so neither neighbour drops below `MIN_SHARE` of the wrapper. */
export function clampSplitDelta(
  delta: number,
  aPx: number,
  bPx: number,
  wrapperPx: number,
): number {
  const min = Math.min((wrapperPx * MIN_SHARE) / 100, (aPx + bPx) / 2);
  return Math.max(min - aPx, Math.min(bPx - min, delta));
}

function setLive(el: HTMLElement, percent: number): void {
  el.style.setProperty('--emiljs-pos-w', `${percent}%`);
  el.setAttribute('data-emiljs-positioned', 'true');
}

export function ChildSplitter({
  anchor,
  child,
}: {
  anchor: string;
  child: number;
}): React.JSX.Element | null {
  const { deck, index, rootEl, editSlide } = useEmilDeck();
  const [, remeasure] = useReducer((n: number) => n + 1, 0);
  const [offset, setOffset] = useState(0);
  const gestureRef = useRef<Gesture | null>(null);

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
  const wrapperEl = sectionEl?.querySelector<HTMLElement>(
    `[data-emiljs-anchor="${anchor}"]`,
  );
  if (!slide || !block || !wrapperEl) return null;
  const cls = structuralChildClass(slide.source, block);
  const els = structuralChildEls(
    slide.source,
    block,
    wrapperEl,
  ) as HTMLElement[];
  if (!cls || els.length < 2 || !els[child]) return null;

  // The selected child's trailing edge; the last one has none, so it splits
  // against its predecessor instead.
  const a = child < els.length - 1 ? child : child - 1;
  const aEl = els[a]!;
  const bEl = els[a + 1]!;
  const horizontal = cls === 'column';
  const aRect = aEl.getBoundingClientRect();
  const bRect = bEl.getBoundingClientRect();
  const edge = horizontal
    ? (aRect.right + bRect.left) / 2
    : (aRect.bottom + bRect.top) / 2;
  const span = horizontal
    ? {
        top: Math.min(aRect.top, bRect.top),
        height:
          Math.max(aRect.bottom, bRect.bottom) - Math.min(aRect.top, bRect.top),
      }
    : {
        left: Math.min(aRect.left, bRect.left),
        width:
          Math.max(aRect.right, bRect.right) - Math.min(aRect.left, bRect.left),
      };
  const label = `Resize ${cls} ${a + 1} and ${a + 2}`;

  function measure(): Gesture {
    const w = wrapperEl!.getBoundingClientRect();
    const ar = aEl.getBoundingClientRect();
    const br = bEl.getBoundingClientRect();
    return {
      pointerId: -1,
      startClient: 0,
      aPx: horizontal ? ar.width : ar.height,
      bPx: horizontal ? br.width : br.height,
      wrapperPx: horizontal ? w.width : w.height,
      aEl,
      bEl,
    };
  }

  function widthsFor(g: Gesture, delta: number): [number, number] {
    const aNext = g.aPx + delta;
    const bNext = g.bPx - delta;
    return [(aNext / g.wrapperPx) * 100, (bNext / g.wrapperPx) * 100];
  }

  function commit(g: Gesture, delta: number): void {
    const [wa, wb] = widthsFor(g, delta);
    const next = setChildWidths(
      slide!.source,
      block!,
      new Map([
        [a, wa],
        [a + 1, wb],
      ]),
    );
    if (next !== slide!.source) editSlide(index, next);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>): void {
    if (e.button !== 0 || e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    document.body.style.userSelect = 'none';
    gestureRef.current = {
      ...measure(),
      pointerId: e.pointerId,
      startClient: horizontal ? e.clientX : e.clientY,
    };
  }

  function delta(g: Gesture, e: React.PointerEvent<HTMLDivElement>): number {
    const raw = (horizontal ? e.clientX : e.clientY) - g.startClient;
    return clampSplitDelta(raw, g.aPx, g.bPx, g.wrapperPx);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    const g = gestureRef.current;
    if (!g || e.pointerId !== g.pointerId) return;
    const d = delta(g, e);
    const [wa, wb] = widthsFor(g, d);
    setLive(g.aEl, wa);
    setLive(g.bEl, wb);
    setOffset(d);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>): void {
    const g = gestureRef.current;
    if (!g || e.pointerId !== g.pointerId) return;
    gestureRef.current = null;
    document.body.style.userSelect = '';
    const d = delta(g, e);
    setOffset(0);
    if (Math.abs(d) >= 1) commit(g, d);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>): void {
    const [dec, inc] = horizontal
      ? ['ArrowLeft', 'ArrowRight']
      : ['ArrowUp', 'ArrowDown'];
    if (e.key !== dec && e.key !== inc) return;
    e.preventDefault();
    const g = measure();
    const step = ((e.shiftKey ? KEY_STEP_SHIFT : KEY_STEP) / 100) * g.wrapperPx;
    const d = clampSplitDelta(
      e.key === inc ? step : -step,
      g.aPx,
      g.bPx,
      g.wrapperPx,
    );
    commit(g, d);
  }

  const aPercent = Math.round(
    ((horizontal ? aRect.width : aRect.height) /
      (horizontal
        ? wrapperEl.getBoundingClientRect().width
        : wrapperEl.getBoundingClientRect().height)) *
      100,
  );

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={horizontal ? 'vertical' : 'horizontal'}
      aria-valuenow={aPercent}
      aria-valuemin={MIN_SHARE}
      aria-valuemax={100 - MIN_SHARE}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      style={{
        position: 'fixed',
        ...(horizontal
          ? {
              left: edge + offset - HIT_PX / 2,
              width: HIT_PX,
              top: span.top,
              height: span.height,
              cursor: 'col-resize',
            }
          : {
              top: edge + offset - HIT_PX / 2,
              height: HIT_PX,
              left: span.left,
              width: span.width,
              cursor: 'row-resize',
            }),
        background: 'rgba(37, 99, 235, 0.35)',
        touchAction: 'none',
        zIndex: 3,
      }}
    />
  );
}
