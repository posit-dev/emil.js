/**
 * Issue #133 acceptance: clicking "Add element" opens a popover of curated
 * block templates; picking one appends the type's default Markdown as a new
 * last block on the current slide (write-back through `insertBlock`),
 * selects the newly inserted block, closes the popover, and the button is
 * disabled when there's no current slide. Escape and an outside click both
 * dismiss the popover without inserting anything.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AddElementMenu } from '../src/AddElementMenu.js';

afterEach(cleanup);

const SRC = `# Heading\n\nfirst paragraph\n`;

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
        <AddElementMenu menuEl={menuEl} onSelectChange={vi.fn()} />
      </Deck>
    </>
  );
}

describe('AddElementMenu', () => {
  test('opens a popover with an entry per curated element type', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));

    const menu = screen.getByRole('menu', { name: 'Add element' });
    expect(menu).not.toBeNull();
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(
      ['HHeading', '¶Paragraph', '▣Image', '☰List', '▦Table'],
    );
  });

  test('picking a type appends its default Markdown as a new last block', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Table' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.blocks).toHaveLength(3);
    expect(next.slides[0]!.source).toContain(
      '| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |',
    );
  });

  test('selects the newly inserted block and closes the popover', () => {
    const onSelectChange = vi.fn();
    function SelectingHarness(): React.JSX.Element {
      const [menuEl, setMenuEl] = useState<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={setMenuEl} />
          <Deck source={SRC}>
            <AddElementMenu menuEl={menuEl} onSelectChange={onSelectChange} />
          </Deck>
        </>
      );
    }
    render(<SelectingHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'List' }));

    // SRC has two existing blocks (b0, b1); the appended block is b2.
    expect(onSelectChange).toHaveBeenCalledWith('b2');
    expect(screen.queryByRole('menu', { name: 'Add element' })).toBeNull();
  });

  test('Escape closes the popover without inserting anything', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('menu', { name: 'Add element' })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a pointerdown outside the popover closes it without inserting anything', () => {
    const onChange = vi.fn();
    render(
      <>
        <Harness source={SRC} onChange={onChange} />
        <button type="button">Elsewhere</button>
      </>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));

    expect(screen.queryByRole('menu', { name: 'Add element' })).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Heading and Paragraph insert as placeholder blocks (contract SPEC A25), not literal boilerplate text', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Heading' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.source).toContain(
      '## {placeholder="Click to add a heading"}',
    );
  });

  // Issue #318: Image inserts an empty placeholder (SPEC A26), not a file
  // picker at insert time -- filling it in is a separate, already-solved
  // concern (toolbar/drag/paste/click, see EditorCanvas/ImageToolbar).
  test('Image inserts an empty image placeholder block (SPEC A26)', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Image' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.source).toContain(
      '![Click to add a picture](){placeholder="Click to add a picture"}',
    );
  });

  test('the button is enabled once a slide is present', () => {
    // `parse` (which every `<Deck source>` string goes through) always
    // yields at least one slide, so "no current slide" isn't reachable via
    // normal use -- the component's `!slide` guard is defensive, matching
    // similar guards elsewhere (e.g. EditorCanvas's "Reset position").
    render(<Harness source={SRC} />);

    expect(
      screen
        .getByRole('button', { name: 'Add element' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });
});
