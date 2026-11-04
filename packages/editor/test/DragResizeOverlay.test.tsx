/**
 * M7.b acceptance (ROADMAP Stage 7, editor.md §3, the stage gate): dragging
 * an element yields a clean, reviewable diff and writes back as inline
 * `left`/`top`/`width`/`height` attributes (SPEC A13) on the block's own
 * source line -- commit happens on pointerup, never on every pointermove.
 *
 * happy-dom does not run real layout, so `getBoundingClientRect` is stubbed
 * per-element (keyed by id/anchor) to stand in for a real rendered box; the
 * component itself never reads layout more than once per gesture regardless.
 */
import { blockAnchors, parse } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DragResizeOverlay } from '../src/index.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

const SLIDE_RECT = {
  left: 0,
  top: 0,
  width: 1280,
  height: 720,
  right: 1280,
  bottom: 720,
};
const BLOCK_RECT = {
  left: 0,
  top: 0,
  width: 1280,
  height: 72,
  right: 1280,
  bottom: 72,
};
// Deliberately unlike SLIDE_RECT/BLOCK_RECT, so a test that measures against
// this instead of the real slide fails loudly rather than by coincidence.
const DECOY_RECT = { left: 900, top: 900, width: 50, height: 20 };

function stubRects(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const rect = this.closest('[data-decoy]')
        ? DECOY_RECT
        : this.id === 's1'
          ? SLIDE_RECT
          : BLOCK_RECT;
      return {
        ...rect,
        right: rect.left + rect.width,
        bottom: rect.top + rect.height,
        x: rect.left,
        y: rect.top,
        toJSON: () => rect,
      } as DOMRect;
    },
  );
}

beforeEach(() => {
  stubRects();
});

/** Pull a position attribute's numeric value out of a block's source text. */
function positionAttr(source: string, key: string): number {
  const match = source.match(new RegExp(`${key}=([-\\d.]+)`));
  expect(match).not.toBeNull();
  return Number(match![1]);
}

describe('DragResizeOverlay', () => {
  test('measures its own Deck root, not a same-id element elsewhere on the page', () => {
    // Regression test: a slide's `id` is only unique within its own <Deck> --
    // a second on-page rendering of the same deck (e.g. an editor filmstrip
    // preview) can legitimately share the id "s1". DragResizeOverlay must
    // scope its slide lookup to its own <Deck> root (via useEmilDeck's
    // `rootEl`) rather than a bare `document.getElementById`/`querySelector`,
    // or it can silently measure and drag the wrong element.
    render(
      <>
        <div id="s1" data-decoy="true">
          <div data-emiljs-anchor="b0" />
        </div>
        <Deck source={SRC}>
          <DragResizeOverlay index={0} />
        </Deck>
      </>,
    );

    const handle = screen.getByLabelText('Position b0');
    // Computed from SLIDE_RECT/BLOCK_RECT (the real Deck's own #s1), not
    // DECOY_RECT -- a wrong (unscoped) lookup would place this at ~900px.
    expect(handle.style.left).toBe('0px');
    expect(handle.style.top).toBe('0px');
  });

  test('a drag gesture commits once, on pointerup, writing inline position attributes', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 1 });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    const source = next.slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo(10);
    expect(positionAttr(source, 'top')).toBeCloseTo(10);
  });

  test.each([
    ['right-click', { button: 2 }],
    ['ctrl-click', { button: 0, ctrlKey: true }],
  ])(
    'a %s selects the block but arms no drag, capture or userSelect change (#370)',
    (_name, init) => {
      const onSelect = vi.fn();
      const onChange = vi.fn();
      render(
        <Deck source={SRC} onChange={onChange}>
          <DragResizeOverlay index={0} selected="b0" onSelect={onSelect} />
        </Deck>,
      );
      const capture = vi.fn();
      const block = screen.getByLabelText('Position b0');
      block.setPointerCapture = capture;
      const handles = [
        screen.getByLabelText('Rotate b0'),
        screen.getByLabelText('Resize b0 se'),
      ];
      for (const el of [block, ...handles]) {
        el.setPointerCapture = capture;
        fireEvent.pointerDown(el, {
          clientX: 0,
          clientY: 0,
          pointerId: 1,
          ...init,
        });
      }
      fireEvent.pointerMove(block, { clientX: 128, clientY: 72, pointerId: 1 });
      fireEvent.pointerUp(block, { clientX: 128, clientY: 72, pointerId: 1 });

      expect(capture).not.toHaveBeenCalled();
      expect(document.body.style.userSelect).toBe('');
      expect(onChange).not.toHaveBeenCalled();
    },
  );

  test('a right-click on an unselected block still selects it', () => {
    const onSelect = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay index={0} selected={null} onSelect={onSelect} />
      </Deck>,
    );
    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      button: 2,
      pointerId: 1,
    });
    expect(onSelect).toHaveBeenCalledWith('b0');
    expect(document.body.style.userSelect).toBe('');
  });

  test('a flipped block mirrors its handle box and places handles at their visual corners (#488)', () => {
    render(
      <Deck
        source={`::: {flip=horizontal rotate=30}\n# One\n:::\n`}
        onChange={() => {}}
      >
        <DragResizeOverlay index={0} selected="b0" onSelect={() => {}} />
      </Deck>,
    );
    const box = screen.getByLabelText('Position b0');
    expect(box.style.transform).toContain('scaleX(-1) scaleY(1)');
    // The "ne" handle sits at the local left edge, which the flip puts at the right.
    const ne = screen.getByLabelText('Resize b0 ne');
    expect(ne.style.left).toBe('-5px');
    expect(ne.style.right).toBe('');
  });

  test('a locked block cannot be dragged, resized or edited (#172)', () => {
    const onChange = vi.fn();
    const onEditRequest = vi.fn();
    render(
      <Deck source={`::: {locked=true}\n# One\n:::\n`} onChange={onChange}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          onSelect={() => {}}
          onEditRequest={onEditRequest}
        />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    expect(screen.queryByLabelText(/^Resize b0/)).toBeNull();
    expect(screen.queryByLabelText('Rotate b0')).toBeNull();
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.doubleClick(handle);
    expect(onChange).not.toHaveBeenCalled();
    expect(onEditRequest).not.toHaveBeenCalled();
  });

  test('every block on a locked slide behaves as locked (#172, SPEC A32)', () => {
    const onChange = vi.fn();
    render(
      <Deck
        source={`# Zero\n\n***\n\n---\nlocked: true\n---\n\n# One\n`}
        onChange={onChange}
      >
        <DragResizeOverlay index={1} selected="b0" onSelect={() => {}} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    expect(screen.queryByLabelText(/^Resize b0/)).toBeNull();
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a stationary pointerdown+pointerup (zero movement) does not wrap the block in a position container (#129)', () => {
    // Regression: a plain click on an already-selected block -- e.g. the
    // first half of a double-click that enters text-edit mode -- must not
    // silently wrap an untouched block in `::: {left=...}` just because it
    // was clicked with no actual drag.
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 1 });

    expect(onChange).not.toHaveBeenCalled();
  });

  test('sub-threshold pointer jitter (a click, not a real drag) also does not wrap the block (#129)', () => {
    // Regression: a real mouse/trackpad click virtually never reports the
    // exact same coordinate twice -- a couple of px of jitter between
    // pointerdown and pointerup must still be treated as a click, not a
    // drag, or double-clicking to edit a block would visibly nudge it.
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 11, clientY: 11, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 11, clientY: 9, pointerId: 1 });

    expect(onChange).not.toHaveBeenCalled();
  });

  test("write-back only touches the dragged block's own source line", () => {
    let latest = parse(SRC);
    render(
      <Deck source={SRC} onChange={(d) => (latest = d)}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 0, pointerId: 1 });

    const source = latest.slides[0]!.source;
    expect(source).toContain('left=');
    expect(source).toContain('text one');
    // The other slide is untouched.
    expect(latest.slides[1]!.source).toBe(parse(SRC).slides[1]!.source);
    // Re-parsing the edited source finds the same block anchors.
    expect(blockAnchors(source).map((b) => b.anchor)).toEqual(['b0', 'b1']);
  });

  test('a resize handle adjusts width/height without moving the opposite corner', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Resize b0 se');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 2 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 2 });

    expect(onChange).toHaveBeenCalledTimes(1);
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo(0);
    expect(positionAttr(source, 'top')).toBeCloseTo(0);
    expect(positionAttr(source, 'width')).toBeGreaterThan(0);
    expect(positionAttr(source, 'height')).toBeGreaterThan(0);
  });

  test('a controlled selection hides handles on unselected blocks and reports clicks via onSelect', () => {
    const onSelect = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay index={0} selected={null} onSelect={onSelect} />
      </Deck>,
    );

    // Only b0 exists in slide 1; resize handles are absent until it's selected.
    expect(screen.queryByLabelText('Resize b0 se')).toBeNull();

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    expect(onSelect).toHaveBeenCalledWith('b0');
  });

  test('a press on a tabset tab under the block handle switches the tab instead of starting a drag', () => {
    const onChange = vi.fn();
    render(
      <Deck
        source={`# Tabs\n\n::: {.panel-tabset}\n### One\nFirst.\n\n### Two\nSecond.\n:::\n`}
        mode="deck"
        onChange={onChange}
      >
        <DragResizeOverlay index={0} selected={null} onSelect={vi.fn()} />
      </Deck>,
    );
    const tabs = document.querySelectorAll<HTMLElement>('[role="tab"]');
    const panels = document.querySelectorAll<HTMLElement>('.emiljs-tabpanel');
    expect(panels[1]!.hidden).toBe(true);
    // jsdom has no layout, so say which element is under the pointer.
    document.elementsFromPoint = () => [tabs[1]!];
    const handle = screen.getByLabelText('Position b1');
    fireEvent.pointerDown(handle, { clientX: 100, clientY: 20, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 100, clientY: 20, pointerId: 1 });
    expect(panels[1]!.hidden).toBe(false);
    expect(panels[0]!.hidden).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });

  test('press-and-drag on an unselected block selects it and moves it in one gesture, suppressing native selection (#313)', () => {
    const onSelect = vi.fn();
    const onClick = vi.fn();
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay
          index={0}
          selected={null}
          onSelect={onSelect}
          onClick={onClick}
        />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    // fireEvent returns false when the event was default-prevented.
    const notPrevented = fireEvent.pointerDown(handle, {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    expect(notPrevented).toBe(false);
    expect(onSelect).toHaveBeenCalledWith('b0');
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('a stationary press that selects an unselected block does not report onClick', () => {
    const onClick = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay
          index={0}
          selected={null}
          onSelect={vi.fn()}
          onClick={onClick}
        />
      </Deck>,
    );
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    expect(onClick).not.toHaveBeenCalled();
  });

  test('cancels native drag-and-drop inside the slide so an image never shows a drag ghost', () => {
    const { container } = render(
      <Deck source={SRC}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );
    const slideEl = container.querySelector('#s1')!;
    const ev = new Event('dragstart', { bubbles: true, cancelable: true });
    slideEl.querySelector('[data-emiljs-anchor="b0"]')!.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  test('handles appear once the block is the controlled selection', () => {
    render(
      <Deck source={SRC}>
        <DragResizeOverlay index={0} selected="b0" />
      </Deck>,
    );

    expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();
  });

  test('a table block gets no resize handles -- only move is offered', () => {
    // A table's rendered size follows its cell content, not a requested box,
    // so resizing it doesn't make sense (the fix for the "resizing a table
    // doesn't make sense" report): its handle still exists for move, but no
    // Resize-handle children render for it, unlike a text block (#129).
    const TABLE_SRC = '| a | b |\n| :--- | :--- |\n| 1 | 2 |\n';
    render(
      <Deck source={TABLE_SRC}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    expect(screen.getByLabelText('Position b0')).not.toBeNull();
    expect(screen.queryByLabelText('Resize b0 se')).toBeNull();
  });

  test('a table block can still be moved via the fenced-div wrapper', () => {
    const TABLE_SRC = '| a | b |\n| :--- | :--- |\n| 1 | 2 |\n';
    const onChange = vi.fn();
    render(
      <Deck source={TABLE_SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 1 });

    expect(onChange).toHaveBeenCalledTimes(1);
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(source).toContain(':::');
    expect(positionAttr(source, 'left')).toBeCloseTo(10);
    expect(positionAttr(source, 'top')).toBeCloseTo(10);
  });

  test('double-clicking the selected block reports onEditRequest with the click point', () => {
    const onEditRequest = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          onEditRequest={onEditRequest}
        />
      </Deck>,
    );

    fireEvent.doubleClick(screen.getByLabelText('Position b0'), {
      clientX: 42,
      clientY: 24,
    });
    expect(onEditRequest).toHaveBeenCalledWith('b0', { x: 42, y: 24 });
  });

  // Issue #318: a plain click on a block that's already selected is a
  // separate signal from the first click that selected it (onSelect).
  test('clicking an already-selected block (no net movement) reports onClick, not onSelect', () => {
    const onSelect = vi.fn();
    const onClick = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          onSelect={onSelect}
          onClick={onClick}
        />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 1 });

    expect(onClick).toHaveBeenCalledWith('b0', { x: 0, y: 0 });
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('a real drag (movement past the click threshold) does not report onClick', () => {
    const onClick = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay index={0} selected="b0" onClick={onClick} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 1 });

    expect(onClick).not.toHaveBeenCalled();
  });

  test('an image resizes proportionally by default, locked to the box’s own ratio (#205)', () => {
    // Locked-by-default/Shift-to-free -- see DragResizeOverlay's
    // currentBox doc comment. The locked ratio comes
    // from the box's own current shape (w/h) at gesture start, not the
    // image's natural pixel dimensions, matching quarto-revealjs-editable's
    // `capabilities.js` resize capability.
    const IMG_SRC = '![alt](pic.png)\n';
    const onChange = vi.fn();
    render(
      <Deck source={IMG_SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Resize b0 se');
    // An unpositioned image starts at the slide's full box (w=100, h=10, per
    // BLOCK_RECT/SLIDE_RECT): locked ratio = 100/10 = 10. A dx of 100px
    // (7.8125% of the 1280px-wide SLIDE_RECT) drives w to 107.8125; dy is
    // ignored entirely while locked, so a huge dy here changes nothing.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
    fireEvent.pointerMove(handle, {
      clientX: 100,
      clientY: 100000,
      pointerId: 2,
    });
    fireEvent.pointerUp(handle, {
      clientX: 100,
      clientY: 100000,
      pointerId: 2,
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    const w = positionAttr(source, 'width');
    const h = positionAttr(source, 'height');
    const ratio = 100 / 10;
    const freeW = 100 + (100 / SLIDE_RECT.width) * 100;
    // w is clamped to the canvas's 100% ceiling (`clampPercent`), same as a
    // free resize growing past the edge would be; h is derived from the
    // *unclamped* freeW (matching `resizeBox`'s own order of operations) and
    // stays comfortably under 100, so it's observable.
    expect(w).toBeCloseTo(100, 2);
    expect(h).toBeCloseTo(freeW / ratio, 2);
  });

  test('shrinking an image via a corner keeps both axes locked to the ratio (#205)', () => {
    // Regression: the generic content-minimum floor (`beginDrag`'s `minSize`,
    // meant to keep a *text* block's resize from clipping wrapped content)
    // pinned an image's height floor to wherever the gesture started --
    // fighting the locked-ratio math, which derives a *smaller* height while
    // shrinking width. Floored back up, the image visibly stopped shrinking
    // in height while width kept tracking the pointer -- "only the width
    // changes." Images skip that floor entirely now (falling back to the
    // flat `MIN_SIZE`), so a corner drag can shrink both axes together.
    const IMG_SRC = '![alt](pic.png)\n';
    const onChange = vi.fn();
    render(
      <Deck source={IMG_SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Resize b0 se');
    // A big leftward drag: the old content-minimum floor would have pinned
    // h back up to its starting ~10, breaking the ratio; here it should
    // shrink right along with w instead (floored at the flat MIN_SIZE, 2%,
    // once it gets small enough).
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
    fireEvent.pointerMove(handle, {
      clientX: -1200,
      clientY: -10,
      pointerId: 2,
    });
    fireEvent.pointerUp(handle, {
      clientX: -1200,
      clientY: -10,
      pointerId: 2,
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    const w = positionAttr(source, 'width');
    const h = positionAttr(source, 'height');
    const ratio = 100 / 10;
    const freeW = 100 + (-1200 / SLIDE_RECT.width) * 100;
    expect(w).toBeCloseTo(freeW, 2);
    expect(h).toBeCloseTo(Math.max(2, freeW / ratio), 2);
    // Both axes actually shrank from their starting 100/10 -- the regression
    // this test guards against left h pinned at ~10 while w kept shrinking.
    expect(h).toBeLessThan(10);
    expect(w).toBeLessThan(100);
  });

  test('an image resizes freely while Shift is held (#205)', () => {
    const IMG_SRC = '![alt](pic.png)\n';
    const onChange = vi.fn();
    render(
      <Deck source={IMG_SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Resize b0 se');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
    fireEvent.pointerMove(handle, {
      clientX: 100,
      clientY: 10,
      pointerId: 2,
      shiftKey: true,
    });
    fireEvent.pointerUp(handle, {
      clientX: 100,
      clientY: 10,
      pointerId: 2,
      shiftKey: true,
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    const h = positionAttr(source, 'height');
    // Free resize: h tracks dy directly (10 + 1.3889%), nowhere near the
    // ratio-locked value an identical drag produces without Shift (above),
    // since dy is ignored entirely while locked.
    const dyPct = (10 / SLIDE_RECT.height) * 100;
    expect(h).toBeCloseTo(10 + dyPct, 2);
  });

  test('a non-image block keeps free (independent) resize', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay index={0} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Resize b0 se');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 5, pointerId: 2 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 5, pointerId: 2 });

    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    const w = positionAttr(source, 'width');
    const h = positionAttr(source, 'height');
    // Free resize: dx (128px=10%) and dy (5px, a tiny fraction of 72) move
    // independently, so the resulting ratio is nowhere near the 2:1 used in
    // the image test above.
    expect(w / h).toBeGreaterThan(5);
  });

  test('clicking a resize handle (no net movement) does not report onClick', () => {
    const onClick = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay index={0} selected="b0" onClick={onClick} />
      </Deck>,
    );

    const handle = screen.getByLabelText('Resize b0 se');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 1 });

    expect(onClick).not.toHaveBeenCalled();
  });
});

describe('DragResizeOverlay multi-select (#138)', () => {
  test('shift-click toggles a block into the selection', () => {
    const onSelectionChange = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          onSelect={vi.fn()}
          onSelectionChange={onSelectionChange}
        />
      </Deck>,
    );
    fireEvent.pointerDown(screen.getByLabelText('Position b1'), {
      shiftKey: true,
      pointerId: 1,
    });
    expect(onSelectionChange).toHaveBeenCalledWith(['b0', 'b1']);
  });

  test('shift-click on a group member removes it', () => {
    const onSelectionChange = vi.fn();
    render(
      <Deck source={SRC}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          extraSelected={['b1']}
          onSelect={vi.fn()}
          onSelectionChange={onSelectionChange}
        />
      </Deck>,
    );
    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      shiftKey: true,
      pointerId: 1,
    });
    expect(onSelectionChange).toHaveBeenCalledWith(['b1']);
  });

  test('dragging one member moves the whole group by the same delta in one edit', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          extraSelected={['b1']}
          onSelect={vi.fn()}
          onSelectionChange={vi.fn()}
        />
      </Deck>,
    );
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 128, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 128, clientY: 72, pointerId: 1 });

    expect(onChange).toHaveBeenCalledTimes(1);
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(source.match(/left=10/g)).toHaveLength(2);
    expect(source.match(/top=10/g)).toHaveLength(2);
  });

  test('dragging a marquee over the slide selects the blocks it touches', () => {
    const onSelectionChange = vi.fn();
    const { container } = render(
      <Deck source={SRC}>
        <DragResizeOverlay
          index={0}
          selected={null}
          onSelect={vi.fn()}
          onSelectionChange={onSelectionChange}
        />
      </Deck>,
    );
    const slideEl = container.querySelector('[id="s1"]')!;
    fireEvent.pointerDown(slideEl, { clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerMove(window, { clientX: 100, clientY: 60 });
    fireEvent.pointerUp(window, { clientX: 100, clientY: 60 });
    expect(onSelectionChange).toHaveBeenCalledWith(['b0', 'b1']);
  });

  test('dragging a group corner handle scales every member in one edit', () => {
    const onChange = vi.fn();
    render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          extraSelected={['b1']}
          onSelect={vi.fn()}
          onSelectionChange={vi.fn()}
        />
      </Deck>,
    );
    const handle = screen.getByLabelText('Resize group se');
    fireEvent.pointerDown(handle, { clientX: 1280, clientY: 72, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 640, clientY: 72, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 640, clientY: 72, pointerId: 1 });

    expect(onChange).toHaveBeenCalledTimes(1);
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(source.match(/width=50/g)).toHaveLength(2);
  });

  test('a locked member is left out of the group frame', () => {
    render(
      <Deck source={`# One {locked=true}\n\ntext one\n`}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          extraSelected={['b1']}
          onSelect={vi.fn()}
          onSelectionChange={vi.fn()}
        />
      </Deck>,
    );
    expect(screen.queryByLabelText('Resize group se')).toBeNull();
  });

  test('a multi-selection shows no per-block resize handles', () => {
    render(
      <Deck source={SRC}>
        <DragResizeOverlay
          index={0}
          selected="b0"
          extraSelected={['b1']}
          onSelect={vi.fn()}
        />
      </Deck>,
    );
    expect(screen.queryByLabelText(/^Resize b\d/)).toBeNull();
    expect(screen.queryByLabelText(/^Rotate /)).toBeNull();
  });
});

// A 128-unit grid on the 1280x720 canvas: 10% across, 128/720 (about 17.78%) down.
const GRID_SNAP = { grid: { step: 128, canvas: { w: 1280, h: 720 } } };
const GRID_Y = (128 / 720) * 100;

describe('DragResizeOverlay snapping (#147)', () => {
  function renderSnapping(
    props: Partial<React.ComponentProps<typeof DragResizeOverlay>> = {},
  ): { onChange: ReturnType<typeof vi.fn>; container: HTMLElement } {
    const onChange = vi.fn();
    const { container } = render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay index={0} snap={GRID_SNAP} {...props} />
      </Deck>,
    );
    return { onChange, container };
  }

  test('a move snaps onto a nearby grid line, preview and commit alike', () => {
    const { onChange, container } = renderSnapping();
    const handle = screen.getByLabelText('Position b0');
    // 130px is 10.16% across and 18.06% down; the nearest lines are 10 and 17.78.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    const block = container.querySelector<HTMLElement>(
      '[data-emiljs-anchor="b0"]',
    )!;
    expect(
      parseFloat(block.style.getPropertyValue('--emiljs-pos-x')),
    ).toBeCloseTo(10);
    expect(
      parseFloat(block.style.getPropertyValue('--emiljs-pos-y')),
    ).toBeCloseTo(GRID_Y);
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 130, pointerId: 1 });

    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo(10);
    expect(positionAttr(source, 'top')).toBeCloseTo(GRID_Y, 1);
  });

  test('the lines it snapped to are drawn during the drag and gone after', () => {
    const { container } = renderSnapping();
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    expect(
      container.ownerDocument.querySelectorAll('[data-emiljs-snap-guide="x"]')
        .length,
    ).toBeGreaterThan(0);
    expect(
      container.ownerDocument.querySelectorAll('[data-emiljs-snap-guide="y"]')
        .length,
    ).toBeGreaterThan(0);
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    expect(
      container.ownerDocument.querySelector('[data-emiljs-snap-guide]'),
    ).toBeNull();
  });

  test('holding Alt moves freely, with no snap and no drawn line', () => {
    const { onChange, container } = renderSnapping();
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, {
      clientX: 130,
      clientY: 130,
      pointerId: 1,
      altKey: true,
    });
    expect(
      container.ownerDocument.querySelector('[data-emiljs-snap-guide]'),
    ).toBeNull();
    fireEvent.pointerUp(handle, {
      clientX: 130,
      clientY: 130,
      pointerId: 1,
      altKey: true,
    });

    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo((130 / 1280) * 100, 1);
  });

  test('without a snap option a drag is not snapped', () => {
    const { onChange } = renderSnapping({ snap: undefined });
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo((130 / 1280) * 100, 1);
  });

  test('a move too far from any line is left where the pointer put it', () => {
    const { onChange } = renderSnapping({
      snap: { ...GRID_SNAP, thresholdPx: 1 },
    });
    const handle = screen.getByLabelText('Position b0');
    // 5px off the 10% line: inside the default 6px but outside 1px.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 133, clientY: 133, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 133, clientY: 133, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo((133 / 1280) * 100, 1);
  });

  test('a move snaps onto the nearer of a custom guide and a grid line', () => {
    const { onChange } = renderSnapping({
      snap: {
        ...GRID_SNAP,
        guides: {
          items: [{ axis: 'x', at: 131 }],
          canvas: { w: 1280, h: 720 },
        },
      },
    });
    const handle = screen.getByLabelText('Position b0');
    // 130px is 10.16% across: 0.16% from the grid's 10% line, 0.08% from the guide's 10.23%.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo((131 / 1280) * 100, 1);
  });

  test('guides alone snap a move, with no grid at all', () => {
    const { onChange } = renderSnapping({
      snap: {
        guides: {
          items: [{ axis: 'x', at: 128 }],
          canvas: { w: 1280, h: 720 },
        },
      },
    });
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 40, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'left')).toBeCloseTo(10, 1);
    // y has no guide, so it stays where the pointer put it.
    expect(positionAttr(source, 'top')).toBeCloseTo((40 / 720) * 100, 1);
  });

  test('a corner resize snaps the dragged edge', () => {
    const { onChange } = renderSnapping({ selected: 'b0', onSelect: vi.fn() });
    const handle = screen.getByLabelText('Resize b0 se');
    // Height 72px + 60px = 132px = 18.33%; the line is at 17.78%.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 60, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'height')).toBeCloseTo(GRID_Y, 1);
  });

  test('a group move snaps the group by its bounds and keeps offsets', () => {
    const { onChange } = renderSnapping({
      selected: 'b0',
      extraSelected: ['b1'],
      onSelect: vi.fn(),
      onSelectionChange: vi.fn(),
    });
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 130, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(source.match(/left=10(?![\d.])/g)).toHaveLength(2);
  });

  test('a group frame resize snaps the dragged corner', () => {
    const { onChange } = renderSnapping({
      selected: 'b0',
      extraSelected: ['b1'],
      onSelect: vi.fn(),
      onSelectionChange: vi.fn(),
    });
    const handle = screen.getByLabelText('Resize group se');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 60, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 60, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(source.match(/height=17\.7\d*/g)).toHaveLength(2);
  });

  test('a click without movement still commits nothing', () => {
    const { onChange } = renderSnapping();
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 1, clientY: 1, pointerId: 1 });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('DragResizeOverlay smart guides (#137)', () => {
  const SMART = { smart: { canvas: { w: 1280, h: 720 } } };

  // Two stacked-on-the-spot blocks: b0 and b1 are both 100% wide and 10% tall at 0,0.
  function renderSmart(
    props: Partial<React.ComponentProps<typeof DragResizeOverlay>> = {},
  ): { onChange: ReturnType<typeof vi.fn>; container: HTMLElement } {
    const onChange = vi.fn();
    const { container } = render(
      <Deck source={SRC} onChange={onChange}>
        <DragResizeOverlay index={0} snap={SMART} {...props} />
      </Deck>,
    );
    return { onChange, container };
  }

  test('a move snaps its top edge to another block’s bottom edge and draws the guide', () => {
    const { onChange, container } = renderSmart();
    const handle = screen.getByLabelText('Position b0');
    // b1's bottom edge is 10% (72px) down; 74px is 10.28%.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 74, pointerId: 1 });
    expect(
      container.ownerDocument.querySelector(
        '[data-emiljs-snap-source="block"]',
      ),
    ).not.toBeNull();
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 74, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'top')).toBeCloseTo(10, 1);
  });

  test('a move snaps to the slide’s edge', () => {
    const { onChange } = renderSmart();
    const handle = screen.getByLabelText('Position b0');
    // 650px down is 90.28%, which puts the 10%-tall block's bottom at 100.28%.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 650, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 650, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'top')).toBeCloseTo(90, 1);
  });

  test('without the smart option nothing snaps to other blocks or the slide', () => {
    const { onChange } = renderSmart({ snap: undefined });
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 74, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 74, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'top')).toBeCloseTo((74 / 720) * 100, 1);
  });

  test('holding Alt skips smart guides too', () => {
    const { onChange, container } = renderSmart();
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, {
      clientX: 0,
      clientY: 74,
      pointerId: 1,
      altKey: true,
    });
    expect(
      container.ownerDocument.querySelector('[data-emiljs-snap-guide]'),
    ).toBeNull();
    fireEvent.pointerUp(handle, {
      clientX: 0,
      clientY: 74,
      pointerId: 1,
      altKey: true,
    });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'top')).toBeCloseTo((74 / 720) * 100, 1);
  });

  test('the block being moved never snaps to itself', () => {
    // A lone block has no siblings, so only the slide's own lines can catch it.
    const onChange = vi.fn();
    render(
      <Deck source={`# One\n`} onChange={onChange}>
        <DragResizeOverlay index={0} snap={SMART} />
      </Deck>,
    );
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 74, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 74, pointerId: 1 });
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(positionAttr(source, 'top')).toBeCloseTo((74 / 720) * 100, 1);
  });

  describe('equal spacing', () => {
    const ROW = [
      '::: {left=10 top=40 width=10 height=10}\na\n:::',
      '::: {left=60 top=40 width=10 height=10}\nb\n:::',
      '::: {left=30 top=40 width=10 height=10}\nc\n:::',
    ].join('\n\n');

    function renderRow(): {
      onChange: ReturnType<typeof vi.fn>;
      container: HTMLElement;
    } {
      const onChange = vi.fn();
      const { container } = render(
        <Deck source={ROW} onChange={onChange}>
          <DragResizeOverlay index={0} snap={SMART} />
        </Deck>,
      );
      return { onChange, container };
    }

    test('dragging a block between two others snaps to equal gaps and labels them', () => {
      const { onChange, container } = renderRow();
      const handle = screen.getByLabelText('Position b2');
      // 61.44px is 4.8%: left 34.8, gaps 14.8 and 15.2; equal at 35.
      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.pointerMove(handle, {
        clientX: 61.44,
        clientY: 0,
        pointerId: 1,
      });
      const gaps = container.ownerDocument.querySelectorAll(
        '[data-emiljs-snap-gap]',
      );
      expect(gaps).toHaveLength(2);
      // 15% of the 1280-unit canvas.
      expect(Array.from(gaps).map((g) => g.textContent)).toEqual([
        '192',
        '192',
      ]);
      fireEvent.pointerUp(handle, { clientX: 61.44, clientY: 0, pointerId: 1 });
      expect(
        container.ownerDocument.querySelector('[data-emiljs-snap-gap]'),
      ).toBeNull();
      const source = onChange.mock.calls[0]![0].slides[0].source as string;
      expect(source).toMatch(/left=35(?![\d.])/);
    });

    test('Alt skips the equal-spacing snap as well', () => {
      const { onChange, container } = renderRow();
      const handle = screen.getByLabelText('Position b2');
      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.pointerMove(handle, {
        clientX: 61.44,
        clientY: 0,
        pointerId: 1,
        altKey: true,
      });
      expect(
        container.ownerDocument.querySelector('[data-emiljs-snap-gap]'),
      ).toBeNull();
      fireEvent.pointerUp(handle, {
        clientX: 61.44,
        clientY: 0,
        pointerId: 1,
        altKey: true,
      });
      const source = onChange.mock.calls[0]![0].slides[0].source as string;
      expect(source).toMatch(/left=34\.8(?![\d])/);
    });
  });
});
