/**
 * Phase 2 acceptance: clicking a block selects it (handles appear),
 * double-clicking a selected block swaps in `BlockTextEditor` for just that
 * block, and slide navigation drops a stale selection from the prior slide.
 *
 * happy-dom does not run real layout, so `getBoundingClientRect` is stubbed
 * (matching @emiljs/editor's own DragResizeOverlay tests) to stand in for a
 * real rendered box.
 */
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EditorCanvas } from '../src/EditorCanvas.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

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
    render(
      <Deck source={SRC}>
        <EditorCanvas />
      </Deck>,
    );

    expect(screen.queryByLabelText('Resize b0 se')).toBeNull();
    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();
  });

  test('double-clicking a selected block swaps in a single-block text editor', () => {
    render(
      <Deck source={SRC}>
        <EditorCanvas />
      </Deck>,
    );

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    fireEvent.doubleClick(screen.getByLabelText('Position b0'));

    expect(screen.queryByLabelText('Block b0')).not.toBeNull();
  });

  test('navigating to the next slide drops the current selection', () => {
    render(
      <Deck source={SRC}>
        <EditorCanvas />
      </Deck>,
    );

    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();

    fireEvent.click(screen.getByText('Next slide'));

    expect(screen.queryByLabelText('Resize b0 se')).toBeNull();
  });
});
