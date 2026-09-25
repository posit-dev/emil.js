/**
 * Phase 2 acceptance: clicking a block selects it (handles appear),
 * double-clicking a selected block swaps in `BlockTextEditor` for just that
 * block, and slide navigation drops a stale selection from the prior slide.
 *
 * happy-dom does not run real layout, so `getBoundingClientRect` is stubbed
 * (matching @emiljs/editor's own DragResizeOverlay tests) to stand in for a
 * real rendered box.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EditorCanvas } from '../src/EditorCanvas.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

const POSITIONED_SRC =
  '::: {left=10 top=5 width=40 height=20}\ntext one\n:::\n\n***\n\n# Two\n\ntext two\n';

function Harness({
  source,
  onChange,
}: {
  source: string;
  onChange?: (deck: DeckModel) => void;
}): React.JSX.Element {
  const [navBarEl, setNavBarEl] = useState<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <>
      <div ref={setNavBarEl} />
      <Deck source={source} onChange={onChange}>
        <EditorCanvas
          navBarEl={navBarEl}
          selected={selected}
          onSelectChange={setSelected}
        />
      </Deck>
    </>
  );
}

const RECT = {
  left: 0,
  top: 0,
  width: 1280,
  height: 720,
  right: 1280,
  bottom: 720,
};

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ ...RECT, x: 0, y: 0, toJSON: () => RECT }) as DOMRect,
  );
});

describe('EditorCanvas', () => {
  test('clicking a block selects it and shows resize handles', () => {
    render(<Harness source={SRC} />);

    expect(screen.queryByLabelText('Resize b0 se')).toBeNull();
    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();
  });

  test('double-clicking a selected block makes it directly contentEditable, in place', () => {
    render(<Harness source={SRC} />);

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    fireEvent.doubleClick(screen.getByLabelText('Position b0'));

    const el = document.querySelector<HTMLElement>(
      '[data-emiljs-anchor="b0"]',
    )!;
    expect(el.contentEditable).toBe('true');
    // Its drag handle becomes click-through rather than intercepting clicks
    // meant to place a cursor/select text in the now-editable element.
    expect(screen.getByLabelText('Position b0').style.pointerEvents).toBe(
      'none',
    );
  });

  test('clicking inside the block being edited does not exit edit mode (#129)', () => {
    render(<Harness source={SRC} />);

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    fireEvent.doubleClick(screen.getByLabelText('Position b0'));

    const el = document.querySelector<HTMLElement>(
      '[data-emiljs-anchor="b0"]',
    )!;
    fireEvent.pointerDown(el, { clientX: 5, clientY: 5, pointerId: 2 });

    expect(el.contentEditable).toBe('true');
  });

  test('navigating to the next slide drops the current selection', () => {
    render(<Harness source={SRC} />);

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();

    fireEvent.click(screen.getByText('Next slide'));

    expect(screen.queryByLabelText('Resize b0 se')).toBeNull();
  });

  test('"Reset position" is disabled until a block is selected', () => {
    render(<Harness source={POSITIONED_SRC} />);

    const resetBtn = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Reset position',
    });
    expect(resetBtn.disabled).toBe(true);

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });

    expect(resetBtn.disabled).toBe(false);
  });

  test('clicking "Reset position" strips the fenced-div wrapper from the source', () => {
    const onChange = vi.fn();
    render(<Harness source={POSITIONED_SRC} onChange={onChange} />);

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reset position' }));

    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls.at(-1)![0] as DeckModel;
    expect(next.slides[0]!.source).toBe('text one');
  });

  // Regression: a real click is `pointerdown` then `click`, and EditorCanvas
  // also listens for `pointerdown` on `window` to deselect on a click
  // outside every block. That listener didn't used to exclude the nav bar,
  // so it deselected the block (and disabled this very button) before the
  // button's own `click` handler ran, making "Reset position" silently do
  // nothing but deselect.
  test('a full pointerdown+click on "Reset position" still resets, not just deselects', () => {
    const onChange = vi.fn();
    render(<Harness source={POSITIONED_SRC} onChange={onChange} />);

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });

    const resetBtn = screen.getByRole('button', { name: 'Reset position' });
    fireEvent.pointerDown(resetBtn);
    fireEvent.click(resetBtn);

    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls.at(-1)![0] as DeckModel;
    expect(next.slides[0]!.source).toBe('text one');
  });
});
