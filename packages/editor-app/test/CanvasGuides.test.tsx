/**
 * Draggable custom guides (issue #170): the pure drag arithmetic, then the
 * gestures against fabricated slide geometry (no layout in happy-dom).
 */
import { useState } from 'react';
import type { Guide } from '@emiljs/editor';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  applyGuideDrag,
  CanvasGuides,
  guideAt,
  useGuideDrag,
} from '../src/CanvasGuides.js';
import { Rulers } from '../src/GridAndRulers.js';

afterEach(cleanup);

const RECT = { left: 100, top: 50, width: 640, height: 360 };
const CANVAS = { w: 1280, h: 720 };

describe('guideAt', () => {
  test('converts a viewport coordinate to whole canvas units along the axis', () => {
    // 640px wide slide showing 1280 units: 2 units per px.
    expect(guideAt(RECT, CANVAS, 'x', 420, 0)).toBe(640);
    expect(guideAt(RECT, CANVAS, 'y', 0, 230)).toBe(360);
    expect(guideAt(RECT, CANVAS, 'x', 100.4, 0)).toBe(1);
  });

  test('is negative left of / above the slide', () => {
    expect(guideAt(RECT, CANVAS, 'x', 90, 0)).toBe(-20);
  });
});

describe('applyGuideDrag', () => {
  const guides: Guide[] = [
    { axis: 'x', at: 100 },
    { axis: 'y', at: 200 },
    { axis: 'x', at: 300 },
  ];

  test('a new guide dropped on the slide is appended', () => {
    expect(
      applyGuideDrag(guides, { axis: 'y', index: null, at: 50 }, true),
    ).toEqual([...guides, { axis: 'y', at: 50 }]);
  });

  test('a new guide dropped off the slide is discarded', () => {
    expect(
      applyGuideDrag(guides, { axis: 'y', index: null, at: 50 }, false),
    ).toEqual(guides);
  });

  test('a moved guide keeps its place in the list', () => {
    expect(
      applyGuideDrag(guides, { axis: 'y', index: 1, at: 250 }, true),
    ).toEqual([
      { axis: 'x', at: 100 },
      { axis: 'y', at: 250 },
      { axis: 'x', at: 300 },
    ]);
  });

  test('a guide dropped off the slide is removed', () => {
    expect(
      applyGuideDrag(guides, { axis: 'y', index: 1, at: 250 }, false),
    ).toEqual([
      { axis: 'x', at: 100 },
      { axis: 'x', at: 300 },
    ]);
  });

  test('never doubles up an identical guide', () => {
    expect(
      applyGuideDrag(guides, { axis: 'x', index: null, at: 100 }, true),
    ).toEqual(guides);
    // Same position on the other axis is a different guide.
    expect(
      applyGuideDrag(guides, { axis: 'y', index: null, at: 100 }, true),
    ).toHaveLength(4);
  });
});

function Harness({
  initial = [],
  onChange,
}: {
  initial?: Guide[];
  onChange: (guides: Guide[]) => void;
}): React.JSX.Element {
  const [guides, setGuides] = useState(initial);
  const change = (next: Guide[]): void => {
    setGuides(next);
    onChange(next);
  };
  const controller = useGuideDrag({
    rect: RECT,
    canvas: CANVAS,
    guides,
    onChange: change,
  });
  return (
    <>
      <Rulers rect={RECT} canvas={CANVAS} guideDrag={controller} />
      <CanvasGuides
        rect={RECT}
        canvas={CANVAS}
        guides={guides}
        controller={controller}
        onChange={change}
      />
    </>
  );
}

const topRuler = (): HTMLElement =>
  document.querySelector<HTMLElement>('[data-emiljs-ruler="x"]')!;
const leftRuler = (): HTMLElement =>
  document.querySelector<HTMLElement>('[data-emiljs-ruler="y"]')!;

function drag(
  el: HTMLElement,
  from: [number, number],
  to: [number, number],
): void {
  fireEvent.pointerDown(el, {
    clientX: from[0],
    clientY: from[1],
    pointerId: 1,
    button: 0,
  });
  fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1], pointerId: 1 });
  fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1], pointerId: 1 });
}

describe('dragging a guide out of a ruler', () => {
  test('the top ruler adds a horizontal guide at the drop position', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    drag(topRuler(), [200, 45], [200, 230]);
    expect(onChange).toHaveBeenCalledWith([{ axis: 'y', at: 360 }]);
    expect(screen.getByLabelText('Horizontal guide at 360')).not.toBeNull();
  });

  test('the left ruler adds a vertical guide', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    drag(leftRuler(), [95, 100], [420, 100]);
    expect(onChange).toHaveBeenCalledWith([{ axis: 'x', at: 640 }]);
  });

  test('shows the guide and its position while it is being dragged', () => {
    render(<Harness onChange={vi.fn()} />);
    fireEvent.pointerDown(topRuler(), {
      clientX: 200,
      clientY: 45,
      pointerId: 1,
      button: 0,
    });
    fireEvent.pointerMove(topRuler(), {
      clientX: 200,
      clientY: 140,
      pointerId: 1,
    });
    // (140 - 50) / 360 * 720 = 180
    expect(screen.getByLabelText('Horizontal guide at 180')).not.toBeNull();
    expect(screen.getByText('180')).not.toBeNull();
  });

  test('releasing it back on the ruler adds nothing', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    drag(topRuler(), [200, 45], [220, 44]);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole('separator')).toBeNull();
  });

  test('a right-click or ctrl-click does not start a guide', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    for (const init of [{ button: 2 }, { button: 0, ctrlKey: true }]) {
      fireEvent.pointerDown(topRuler(), {
        clientX: 200,
        clientY: 45,
        pointerId: 1,
        ...init,
      });
      fireEvent.pointerMove(topRuler(), {
        clientX: 200,
        clientY: 230,
        pointerId: 1,
      });
      fireEvent.pointerUp(topRuler(), {
        clientX: 200,
        clientY: 230,
        pointerId: 1,
      });
    }
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a ruler without a controller stays inert', () => {
    const { container } = render(<Rulers rect={RECT} canvas={CANVAS} />);
    const ruler = container.querySelector<HTMLElement>('[data-emiljs-ruler]')!;
    expect(ruler.style.pointerEvents).toBe('none');
  });
});

describe('moving and removing a guide', () => {
  const initial: Guide[] = [{ axis: 'x', at: 640 }];

  test('dragging a guide moves it', () => {
    const onChange = vi.fn();
    render(<Harness initial={initial} onChange={onChange} />);
    drag(
      screen.getByLabelText('Vertical guide at 640'),
      [420, 200],
      [260, 200],
    );
    expect(onChange).toHaveBeenCalledWith([{ axis: 'x', at: 320 }]);
  });

  test('dropping it off the slide removes it', () => {
    const onChange = vi.fn();
    render(<Harness initial={initial} onChange={onChange} />);
    drag(screen.getByLabelText('Vertical guide at 640'), [420, 200], [50, 200]);
    expect(onChange).toHaveBeenCalledWith([]);
    expect(screen.queryByRole('separator')).toBeNull();
  });

  test('a press that never moves leaves it alone', () => {
    const onChange = vi.fn();
    render(<Harness initial={initial} onChange={onChange} />);
    drag(
      screen.getByLabelText('Vertical guide at 640'),
      [420, 200],
      [420, 200],
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  test('arrow keys nudge it by a unit, and Shift by ten', () => {
    const onChange = vi.fn();
    render(<Harness initial={initial} onChange={onChange} />);
    fireEvent.keyDown(screen.getByLabelText('Vertical guide at 640'), {
      key: 'ArrowRight',
    });
    expect(onChange).toHaveBeenLastCalledWith([{ axis: 'x', at: 641 }]);
    fireEvent.keyDown(screen.getByLabelText('Vertical guide at 641'), {
      key: 'ArrowLeft',
      shiftKey: true,
    });
    expect(onChange).toHaveBeenLastCalledWith([{ axis: 'x', at: 631 }]);
  });

  test('only the arrows along its own axis nudge it', () => {
    const onChange = vi.fn();
    render(<Harness initial={initial} onChange={onChange} />);
    fireEvent.keyDown(screen.getByLabelText('Vertical guide at 640'), {
      key: 'ArrowDown',
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Delete removes it', () => {
    const onChange = vi.fn();
    render(<Harness initial={initial} onChange={onChange} />);
    fireEvent.keyDown(screen.getByLabelText('Vertical guide at 640'), {
      key: 'Delete',
    });
    expect(onChange).toHaveBeenCalledWith([]);
  });

  test('is exposed as a focusable separator with its position', () => {
    render(<Harness initial={initial} onChange={vi.fn()} />);
    const guide = screen.getByRole('separator');
    expect(guide.getAttribute('aria-orientation')).toBe('vertical');
    expect(guide.getAttribute('aria-valuenow')).toBe('640');
    expect(guide.tabIndex).toBe(0);
  });
});
