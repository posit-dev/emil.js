/**
 * Issue #271 acceptance: clicking "Add layout" opens a popover listing the
 * default theme's named layout skeletons (SPEC A27), merged with
 * `@emiljs/themes`'s theme-agnostic baseline set (issue #279); picking one
 * inserts that skeleton as a whole new slide immediately after the current
 * one (write-back through `insertSlideAfter`), lands focus on it, and closes
 * the popover. Escape and an outside click both dismiss the popover without
 * inserting anything.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck, useEmilDeck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LayoutPicker } from '../src/LayoutPicker.js';

afterEach(cleanup);

const SRC = `# One\n\n***\n\n# Two\n`;

let ctx: ReturnType<typeof useEmilDeck> | null = null;
function Capture(): null {
  ctx = useEmilDeck();
  return null;
}

function Harness({
  source,
  onChange,
}: {
  source: string;
  onChange?: (deck: DeckModel) => void;
}): React.JSX.Element {
  const [menuEl, setMenuEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setMenuEl} />
      <Deck source={source} onChange={onChange}>
        <Capture />
        <LayoutPicker menuEl={menuEl} />
      </Deck>
    </>
  );
}

describe('LayoutPicker', () => {
  test('opens a popover with an entry per named layout skeleton', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));

    const menu = screen.getByRole('menu', { name: 'Add layout' });
    expect(menu).not.toBeNull();
    expect(
      screen
        .getAllByRole('menuitem')
        .map((el) => el.getAttribute('aria-label')),
    ).toEqual([
      'Title',
      'Content',
      'Title with Picture',
      'Section Header',
      'Two Content',
      'Comparison',
      'Statement',
      'Quote',
      'Title Only',
      'Blank',
    ]);
  });

  test('picking a layout inserts it as a new slide after the current one', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Quote' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides).toHaveLength(3);
    expect(next.slides[1]!.source).toContain('Click to add quote');
    expect(screen.queryByRole('menu', { name: 'Add layout' })).toBeNull();
  });

  test('lands focus on the newly inserted slide', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Content' }));

    expect(ctx!.index).toBe(1);
  });

  test('Escape closes the popover without inserting anything', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('menu', { name: 'Add layout' })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a pointerdown outside the popover closes it without inserting anything', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu', { name: 'Add layout' })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});
