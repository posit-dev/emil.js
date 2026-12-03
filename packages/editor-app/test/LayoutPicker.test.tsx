/**
 * Issue #271 acceptance: clicking "Add layout" opens a popover listing the
 * default theme's named layout skeletons (SPEC A27), merged with
 * `@emiljs/themes`'s theme-agnostic baseline set (issue #279); picking one
 * inserts that skeleton as a whole new slide immediately after the current
 * one (write-back through `insertSlideAfter`), lands focus on it, and closes
 * the popover. Escape and an outside click both dismiss the popover without
 * inserting anything.
 *
 * Issue #278: the popover is an ARIA grid (`role="grid"`/`"row"`/`"gridcell"`)
 * with roving-tabindex arrow-key navigation, covered below.
 */
import { useState } from 'react';
import { createExtensionRegistry, serialize } from '@emiljs/core';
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

    const grid = screen.getByRole('grid', { name: 'Add layout' });
    expect(grid).not.toBeNull();
    expect(
      screen
        .getAllByRole('gridcell')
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
    fireEvent.click(screen.getByRole('gridcell', { name: 'Quote' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides).toHaveLength(3);
    expect(next.slides[1]!.source).toContain('Click to add quote');
    expect(screen.queryByRole('grid', { name: 'Add layout' })).toBeNull();
  });

  test('an inserted slide is a copy: it carries no layout-name back to the template', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.click(screen.getByRole('gridcell', { name: 'Quote' }));

    const inserted = onChange.mock.calls[0]![0].slides[1]!;
    expect(inserted.frontmatter?.['layout-name']).toBeUndefined();
    expect(serialize(onChange.mock.calls[0]![0])).not.toContain('layout-name');
  });

  test('lands focus on the newly inserted slide', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.click(screen.getByRole('gridcell', { name: 'Content' }));

    expect(ctx!.index).toBe(1);
  });

  test('Escape closes the popover without inserting anything', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('grid', { name: 'Add layout' })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a pointerdown outside the popover closes it without inserting anything', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('grid', { name: 'Add layout' })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('opening the popover focuses the first tile, the only one in tab order', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));

    const tiles = screen.getAllByRole('gridcell');
    expect(document.activeElement).toBe(tiles[0]);
    expect(tiles[0]!.getAttribute('tabIndex')).toBe('0');
    expect(
      tiles.slice(1).every((el) => el.getAttribute('tabIndex') === '-1'),
    ).toBe(true);
  });

  test('ArrowRight/ArrowDown move the roving tile and real focus across the grid', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.keyDown(window, { key: 'ArrowRight' });

    let tiles = screen.getAllByRole('gridcell');
    expect(document.activeElement).toBe(tiles[1]);
    expect(tiles[1]!.getAttribute('aria-label')).toBe('Content');

    fireEvent.keyDown(window, { key: 'ArrowDown' });

    tiles = screen.getAllByRole('gridcell');
    expect(document.activeElement).toBe(tiles[5]);
    expect(tiles[5]!.getAttribute('aria-label')).toBe('Comparison');
  });

  test('ArrowLeft wraps from the first tile to the last', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.keyDown(window, { key: 'ArrowLeft' });

    const tiles = screen.getAllByRole('gridcell');
    expect(document.activeElement).toBe(tiles.at(-1));
    expect(tiles.at(-1)!.getAttribute('aria-label')).toBe('Blank');
  });

  test('End moves to the last tile, Home back to the first', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    fireEvent.keyDown(window, { key: 'End' });

    let tiles = screen.getAllByRole('gridcell');
    expect(document.activeElement).toBe(tiles.at(-1));

    fireEvent.keyDown(window, { key: 'Home' });

    tiles = screen.getAllByRole('gridcell');
    expect(document.activeElement).toBe(tiles[0]);
  });
});

describe('LayoutPicker with extensions', () => {
  test('an extension layout joins the grid after the baseline', () => {
    const extensions = createExtensionRegistry([
      {
        name: 'callouts',
        apiVersion: 1,
        vocabulary: { layouts: ['Callout'] },
        templates:
          '---\n---\n\n---\nlayout-name: "Callout"\n---\n\n## {placeholder="Click to add title"}\n',
      },
    ]);
    function WithExtensions(): React.JSX.Element {
      const [menuEl, setMenuEl] = useState<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={setMenuEl} />
          <Deck source={SRC}>
            <LayoutPicker menuEl={menuEl} extensions={extensions} />
          </Deck>
        </>
      );
    }
    render(<WithExtensions />);
    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    const labels = screen
      .getAllByRole('gridcell')
      .map((el) => el.getAttribute('aria-label'));
    expect(labels).toContain('Callout');
    expect(labels.indexOf('Title')).toBeLessThan(labels.indexOf('Callout'));
  });
});
