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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { AddElementMenu } from '../src/AddElementMenu.js';
import type { StorageAdapter } from '../src/storage/adapter.js';
import { MemoryStorageAdapter } from './storage/memoryAdapter.js';

afterEach(cleanup);

const SRC = `# Heading\n\nfirst paragraph\n`;

function Harness({
  source,
  onChange,
  adapter,
  selected,
  selectedChild,
}: {
  selected?: string | null;
  selectedChild?: number | null;
  source: string;
  onChange?: (deck: DeckModel) => void;
  adapter?: StorageAdapter | null;
}): React.JSX.Element {
  const [menuEl, setMenuEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setMenuEl} />
      <Deck source={source} onChange={onChange}>
        <AddElementMenu
          menuEl={menuEl}
          onSelectChange={vi.fn()}
          adapter={adapter}
          selected={selected}
          selectedChild={selectedChild}
        />
      </Deck>
    </>
  );
}

describe('AddElementMenu on a locked slide (#172)', () => {
  test('the button is disabled', () => {
    render(
      <Harness
        source={`---\ntitle: T\n---\n\n---\nlocked: true\n---\n\n# One\n`}
      />,
    );
    expect(
      (screen.getByRole('button', { name: 'Add element' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

describe('AddElementMenu with a column selected (#369)', () => {
  const COLS = `# T\n\n:::: {.columns}\n::: {.column}\nLeft\n:::\n\n::: {.column}\nRight\n:::\n::::\n`;

  test('inserts inside the selected child, not at the end of the slide', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Harness
        source={COLS}
        onChange={onChange}
        selected="b1"
        selectedChild={1}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Table' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.blocks).toHaveLength(2);
    expect(next.slides[0]!.source).toContain(
      'Right\n\n| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |\n:::\n::::',
    );
  });

  test('offers Columns but not Rows or Grid, and nests with longer fences', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(
      <Harness
        source={COLS}
        onChange={onChange}
        selected="b1"
        selectedChild={0}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    expect(screen.queryByRole('menuitem', { name: 'Rows' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Grid' })).toBeNull();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Columns' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2 columns' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.blocks).toHaveLength(2);
    expect(next.slides[0]!.source).toContain(
      '\n:::::: {.columns}\n::::: {.column}\nLeft\n\n:::: {.columns}',
    );
  });
});

describe('AddElementMenu', () => {
  test('opens a popover with an entry per curated element type', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));

    const menu = screen.getByRole('menu', { name: 'Add element' });
    expect(menu).not.toBeNull();
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(
      [
        'HHeading',
        '¶Paragraph',
        '☰List',
        '▦Table',
        '◫Columns',
        '⬒Rows',
        '⊞Grid',
        '▣Image',
      ],
    );
  });

  test.each([
    ['Columns', '3 columns', '{.columns}', '{.column}', 3],
    ['Columns', '4 columns', '{.columns}', '{.column}', 4],
    ['Rows', '2 rows', '{.rows}', '{.row}', 2],
    ['Rows', '3 rows', '{.rows}', '{.row}', 3],
  ])(
    '%s > %s inserts one split block with the chosen number of children',
    (split, option, outer, inner, count) => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(<Harness source={SRC} onChange={onChange} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: split }));
      fireEvent.click(screen.getByRole('menuitem', { name: option }));

      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0]!.blocks).toHaveLength(3);
      const source = next.slides[0]!.source;
      expect(source).toContain(outer);
      expect(source.split(inner)).toHaveLength(count + 1);
    },
  );

  test('Grid inserts rows of columns as a single block', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Grid' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '2×3 grid' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides[0]!.blocks).toHaveLength(3);
    const source = next.slides[0]!.source;
    expect(source.split('{.row}')).toHaveLength(3);
    expect(source.split('{.columns}')).toHaveLength(3);
    expect(source.split('{.column}')).toHaveLength(7);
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

  // Issue #318: Image opens the native file picker immediately, rather than
  // inserting an empty placeholder the author has to separately fill in.
  describe('Image', () => {
    test('clicking it closes the popover and opens the file picker without inserting anything yet', () => {
      const onChange = vi.fn();
      render(<Harness source={SRC} onChange={onChange} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Image' }));

      expect(screen.queryByRole('menu', { name: 'Add element' })).toBeNull();
      expect(onChange).not.toHaveBeenCalled();
      expect(document.querySelector('input[type="file"]')).not.toBeNull();
    });

    test('picking a file inserts it as a new image block, copied into the deck folder', async () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Image' }));

      const file = new File(['fake-bytes'], 'photo.png', {
        type: 'image/png',
      });
      const input = document.querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0]!.blocks).toHaveLength(3);
      expect(next.slides[0]!.source).toContain('![](<assets/photo.png>)');
    });

    test('picking a file with no open folder embeds it as a data: URL instead', async () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(<Harness source={SRC} onChange={onChange} adapter={null} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Image' }));

      const file = new File(['fake-bytes'], 'photo.png', {
        type: 'image/png',
      });
      const input = document.querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0]!.source).toContain('![](<data:image/png;base64,');
    });

    // Issue #162: when the folder already has image assets, offer to reuse
    // one via a library dialog instead of always re-opening the native
    // dialog.
    test('with existing image assets in the folder, offers a library dialog instead of opening the file picker right away', async () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      const adapter = new MemoryStorageAdapter({ 'assets/cat.png': 'bytes' });
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Image' }));

      const dialog = await screen.findByRole('dialog', {
        name: 'Choose an image',
      });
      expect(
        within(dialog).getByRole('button', { name: 'assets/cat.png' }),
      ).not.toBeNull();
      expect(onChange).not.toHaveBeenCalled();
    });

    test('picking an existing asset from the library inserts it directly, with no re-import', async () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      const adapter = new MemoryStorageAdapter({ 'assets/cat.png': 'bytes' });
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Image' }));

      const dialog = await screen.findByRole('dialog', {
        name: 'Choose an image',
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'assets/cat.png' }),
      );

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0]!.source).toContain('![](<assets/cat.png>)');
      expect(
        screen.queryByRole('dialog', { name: 'Choose an image' }),
      ).toBeNull();
    });

    test('"Import new file..." in the library dialog falls through to the native file picker', async () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      const adapter = new MemoryStorageAdapter({ 'assets/cat.png': 'bytes' });
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: 'Image' }));

      const dialog = await screen.findByRole('dialog', {
        name: 'Choose an image',
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Import new file...' }),
      );
      expect(
        screen.queryByRole('dialog', { name: 'Choose an image' }),
      ).toBeNull();

      const file = new File(['fake-bytes'], 'dog.png', { type: 'image/png' });
      const input = document.querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0]!.source).toContain('![](<assets/dog.png>)');
    });
  });

  // Issue #159: Video copies a picked file into assets/ and inserts a raw
  // <video> block (SPEC A21); it needs an open folder, so it's not offered
  // without one.
  describe('Video', () => {
    test('is offered only when a deck folder is open', () => {
      const { unmount } = render(<Harness source={SRC} />);
      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      expect(screen.queryByRole('menuitem', { name: /Video/ })).toBeNull();
      unmount();

      render(<Harness source={SRC} adapter={new MemoryStorageAdapter()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      expect(screen.getByRole('menuitem', { name: /Video/ })).not.toBeNull();
    });

    test('picking a file copies it into assets/ and inserts a <video> block', async () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
      fireEvent.click(screen.getByRole('menuitem', { name: /Video/ }));
      expect(onChange).not.toHaveBeenCalled();

      const file = new File(['fake-bytes'], 'clip.mp4', { type: 'video/mp4' });
      const input = document.querySelector('input[accept="video/*"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0]!.blocks).toHaveLength(3);
      expect(next.slides[0]!.source).toContain(
        '<video src="assets/clip.mp4" controls></video>',
      );
    });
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
