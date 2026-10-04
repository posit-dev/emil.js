/**
 * Phase 2 acceptance (plan: contextual-formatting-toolbar): the image
 * toolbar reads/writes the block's `![alt](src)` Markdown directly (no live
 * DOM/selection dependency, unlike the other two toolbars -- an image block
 * has no meaningful edit-mode state of its own).
 */
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck } from '@emiljs/react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ImageToolbar } from '../src/ImageToolbar.js';
import { MemoryStorageAdapter } from './storage/memoryAdapter.js';

afterEach(cleanup);

const SRC = '# Title\n\n![a cat](cat.png)\n';

function Harness({
  onChange,
  adapter,
}: {
  onChange?: (deck: DeckModel) => void;
  adapter?: MemoryStorageAdapter | null;
}): React.JSX.Element {
  return (
    <Deck source={SRC} onChange={onChange}>
      <ImageToolbar anchor="b1" adapter={adapter} />
    </Deck>
  );
}

describe('ImageToolbar', () => {
  test('both controls are enabled for an image block', () => {
    render(<Harness />);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Replace image' })
        .disabled,
    ).toBe(false);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Edit alt text' })
        .disabled,
    ).toBe(false);
  });

  test('both controls are disabled for a non-image anchor', () => {
    render(
      <Deck source={SRC}>
        <ImageToolbar anchor="b0" />
      </Deck>,
    );
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Replace image' })
        .disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Edit alt text' })
        .disabled,
    ).toBe(true);
  });

  test('Edit alt text prompts and rewrites the block, keeping the same src', () => {
    const onChange = vi.fn();
    window.prompt = vi.fn().mockReturnValue('a very good cat');
    render(<Harness onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit alt text' }));

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0] as DeckModel;
    expect(next.slides[0]!.source).toBe(
      '# Title\n\n![a very good cat](cat.png)',
    );
  });

  test('cancelling the alt-text prompt (null) makes no change', () => {
    const onChange = vi.fn();
    window.prompt = vi.fn().mockReturnValue(null);
    render(<Harness onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit alt text' }));

    expect(onChange).not.toHaveBeenCalled();
  });

  test('Replace image copies the picked file into the adapter and rewrites src, keeping the same alt', async () => {
    const onChange = vi.fn();
    const adapter = new MemoryStorageAdapter();
    render(<Harness onChange={onChange} adapter={adapter} />);

    const file = new File(['pixels'], 'new-cat.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [file] } });

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const next = onChange.mock.calls[0]![0] as DeckModel;
    expect(next.slides[0]!.source).toBe(
      '# Title\n\n![a cat](assets/new-cat.png)',
    );
  });

  // Issue #162: when the folder already has other image assets, "Replace
  // image" offers to reuse one via the library dialog before falling back to
  // the native file dialog.
  test('with existing image assets in the folder, "Replace image" offers the library first', async () => {
    const onChange = vi.fn();
    const adapter = new MemoryStorageAdapter({ 'assets/dog.png': 'bytes' });
    render(<Harness onChange={onChange} adapter={adapter} />);

    fireEvent.click(screen.getByRole('button', { name: 'Replace image' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Choose an image',
    });
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'assets/dog.png' }),
    );

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0] as DeckModel;
    expect(next.slides[0]!.source).toBe('# Title\n\n![a cat](assets/dog.png)');
  });

  test('Replace image without an adapter falls back to a data: URL', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    const file = new File(['pixels'], 'new-cat.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]')!;
    fireEvent.change(input, { target: { files: [file] } });

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    const next = onChange.mock.calls[0]![0] as DeckModel;
    expect(next.slides[0]!.source).toContain('![a cat](data:image/png');
  });

  // A dragged/resized image is wrapped in a fenced div (issue #117, SPEC
  // A13): reading/writing the block's raw text must go through the wrapper,
  // not treat the wrapper's own multi-line text as the image markdown
  // itself (regression: "Edit alt text"/"Replace image" silently did
  // nothing for a positioned image, since the alt/src regex never matched
  // the wrapper's `::: {...}\n![alt](src)\n:::` text as a whole).
  describe('a dragged/resized (fenced-div-wrapped) image', () => {
    const WRAPPED_SRC =
      '::: {left=10 top=5 width=40 height=20}\n![a cat](cat.png)\n:::\n';

    function WrappedHarness({
      onChange,
    }: {
      onChange?: (deck: DeckModel) => void;
    }): React.JSX.Element {
      return (
        <Deck source={WRAPPED_SRC} onChange={onChange}>
          <ImageToolbar anchor="b0" />
        </Deck>
      );
    }

    test('both controls are enabled', () => {
      render(<WrappedHarness />);
      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Replace image',
        }).disabled,
      ).toBe(false);
      expect(
        screen.getByRole<HTMLButtonElement>('button', {
          name: 'Edit alt text',
        }).disabled,
      ).toBe(false);
    });

    test('Edit alt text rewrites just the inner image line, keeping the wrapper intact', () => {
      const onChange = vi.fn();
      window.prompt = vi.fn().mockReturnValue('a very good cat');
      render(<WrappedHarness onChange={onChange} />);

      fireEvent.click(screen.getByRole('button', { name: 'Edit alt text' }));

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0] as DeckModel;
      expect(next.slides[0]!.source).toBe(
        '::: {left=10 top=5 width=40 height=20}\n![a very good cat](cat.png)\n:::',
      );
    });
  });

  // Issue #318: an unfilled image placeholder (SPEC A26) is still "an image
  // block" to the toolbar -- the file picker should offer to fill it rather
  // than disable itself.
  describe('an unfilled image placeholder', () => {
    const PLACEHOLDER_SRC =
      '# Title\n\n![Click to add a picture](){placeholder="Click to add a picture"}\n';

    function PlaceholderHarness({
      onChange,
      adapter,
    }: {
      onChange?: (deck: DeckModel) => void;
      adapter?: MemoryStorageAdapter | null;
    }): React.JSX.Element {
      return (
        <Deck source={PLACEHOLDER_SRC} onChange={onChange}>
          <ImageToolbar anchor="b1" adapter={adapter} />
        </Deck>
      );
    }

    test('shows "Add image" (enabled) instead of "Replace image", with alt-text editing disabled', () => {
      render(<PlaceholderHarness />);
      expect(
        screen.queryByRole('button', { name: 'Replace image' }),
      ).toBeNull();
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Add image' })
          .disabled,
      ).toBe(false);
      expect(
        screen.getByRole<HTMLButtonElement>('button', { name: 'Edit alt text' })
          .disabled,
      ).toBe(true);
    });

    test('picking a file fills the placeholder in place with an empty alt, clearing placeholder status', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<PlaceholderHarness onChange={onChange} adapter={adapter} />);

      const file = new File(['pixels'], 'cat.png', { type: 'image/png' });
      const input = document.querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      const next = onChange.mock.calls[0]![0] as DeckModel;
      expect(next.slides[0]!.source).toBe('# Title\n\n![](assets/cat.png)');
    });

    test('with existing image assets in the folder, "Add image" offers the library first', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter({ 'assets/dog.png': 'bytes' });
      render(<PlaceholderHarness onChange={onChange} adapter={adapter} />);

      fireEvent.click(screen.getByRole('button', { name: 'Add image' }));

      const dialog = await screen.findByRole('dialog', {
        name: 'Choose an image',
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'assets/dog.png' }),
      );

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0] as DeckModel;
      expect(next.slides[0]!.source).toBe('# Title\n\n![](assets/dog.png)');
    });
  });
});
