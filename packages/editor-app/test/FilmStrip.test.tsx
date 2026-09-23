/**
 * Issue #121 acceptance: the sidebar renders one thumbnail per slide, the
 * current slide's thumbnail is marked active, and clicking another thumbnail
 * jumps the deck to it.
 *
 * Issue #125 acceptance: dragging a thumbnail past a movement threshold
 * reorders the deck (write-back through `moveSlide`/serialize), while a
 * sub-threshold gesture (a plain click) still just navigates.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { serialize } from '@emiljs/core';
import { Deck, useEmilDeck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FilmStrip } from '../src/FilmStrip.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;
const SRC_3 = `# One\n\n***\n\n# Two\n\n***\n\n# Three\n`;

function CurrentIndex(): React.JSX.Element {
  const { index } = useEmilDeck();
  return <span data-testid="current-index">{index}</span>;
}

function Harness({
  source,
  onChange,
}: {
  source: string;
  onChange?: (deck: DeckModel) => void;
}): React.JSX.Element {
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setSidebarEl} />
      <Deck source={source} onChange={onChange}>
        <FilmStrip sidebarEl={sidebarEl} />
        <CurrentIndex />
      </Deck>
    </>
  );
}

/** Stubs each thumbnail's rect (jsdom returns all-zero rects) so drag math has something to compare against: thumb `i` occupies `[i * 100, i * 100 + 100)`. */
function stubThumbRects(): void {
  const thumbs = document.querySelectorAll<HTMLElement>('.filmstrip-thumb');
  thumbs.forEach((el, i) => {
    el.getBoundingClientRect = () => ({ top: i * 100, height: 100 }) as DOMRect;
  });
}

describe('FilmStrip', () => {
  beforeEach(() => {
    // jsdom doesn't implement pointer capture; the drag handlers call it
    // unconditionally at pointerdown regardless of whether a gesture ends up
    // past the click threshold.
    Element.prototype.setPointerCapture = vi.fn();
  });

  test('renders a thumbnail per slide, marking the current one active', () => {
    render(<Harness source={SRC} />);

    const thumbs = screen.getAllByRole('listitem');
    expect(thumbs).toHaveLength(2);
    expect(screen.getByLabelText('Slide 1').getAttribute('aria-current')).toBe(
      'true',
    );
    expect(
      screen.getByLabelText('Slide 2').getAttribute('aria-current'),
    ).toBeNull();
  });

  test('clicking a thumbnail jumps the deck to that slide', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByLabelText('Slide 2'));

    expect(screen.getByTestId('current-index').textContent).toBe('1');
    expect(screen.getByLabelText('Slide 2').getAttribute('aria-current')).toBe(
      'true',
    );
  });

  test('a sub-threshold pointer gesture still navigates, not reorders', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);
    stubThumbRects();

    const thumb2 = screen.getByLabelText('Slide 2');
    fireEvent.pointerDown(thumb2, { clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(thumb2, { clientY: 101, pointerId: 1 });
    fireEvent.click(thumb2);

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('current-index').textContent).toBe('1');
  });

  test('dragging a thumbnail past the click threshold reorders the deck through write-back', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);
    stubThumbRects();

    const thumb1 = screen.getByLabelText('Slide 1');
    // Drag slide 1 down past slide 3's midpoint (top 200, height 100 -> midpoint 250).
    fireEvent.pointerDown(thumb1, { clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(thumb1, { clientY: 260, pointerId: 1 });
    fireEvent.pointerUp(thumb1, { clientY: 260, pointerId: 1 });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# Two',
      '# Three',
      '# One',
    ]);
    // Write-back went through the parser/serializer, not just the DOM order.
    const text = serialize(next);
    expect(text.indexOf('# Two')).toBeLessThan(text.indexOf('# Three'));
    expect(text.indexOf('# Three')).toBeLessThan(text.indexOf('# One'));

    // The drag itself didn't also navigate.
    expect(screen.getByTestId('current-index').textContent).toBe('0');
  });
});
