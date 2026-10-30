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
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EditorCanvas } from '../src/EditorCanvas.js';
import type { StorageAdapter } from '../src/storage/adapter.js';
import {
  EDITOR_CONFIG_FILENAME,
  loadEditorConfig,
} from '../src/storage/editorConfig.js';
import { MemoryStorageAdapter } from './storage/memoryAdapter.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;

const POSITIONED_SRC =
  '::: {left=10 top=5 width=40 height=20}\ntext one\n:::\n\n***\n\n# Two\n\ntext two\n';

/** The toolbar has no slide navigation (the filmstrip and menus own it), so tests step slides with this. */
function NextSlideButton(): React.JSX.Element {
  const { next } = useEmilDeck();
  return (
    <button type="button" onClick={next}>
      Next slide
    </button>
  );
}

function Harness({
  source,
  onChange,
  adapter,
}: {
  source: string;
  onChange?: (deck: DeckModel) => void;
  adapter?: StorageAdapter | null;
}): React.JSX.Element {
  const [navBarEl, setNavBarEl] = useState<HTMLDivElement | null>(null);
  const [contextEl, setContextEl] = useState<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [cropping, setCropping] = useState(false);
  return (
    <>
      <div ref={setNavBarEl} />
      <div ref={setContextEl}>
        <button type="button">Bold</button>
      </div>
      <Deck source={source} onChange={onChange}>
        <NextSlideButton />
        <EditorCanvas
          navBarEl={navBarEl}
          contextEl={contextEl}
          selected={selected}
          onSelectChange={setSelected}
          editing={editing}
          onEditingChange={setEditing}
          cropping={cropping}
          onCroppingChange={setCropping}
          adapter={adapter}
        />
      </Deck>
    </>
  );
}

// happy-dom's `DragEvent`/`ClipboardEvent` constructors don't wire up
// `dataTransfer`/`clipboardData` from their init dict, so both are attached
// after construction and dispatched directly rather than through
// `fireEvent.drop`/`fireEvent.paste`'s plain-object event init.
function dispatchDrop(
  target: Element,
  files: File[],
  point: { x: number; y: number } = { x: 0, y: 0 },
): void {
  const dataTransfer = new DataTransfer();
  for (const file of files) dataTransfer.items.add(file);
  const event = new DragEvent('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clientX', { value: point.x });
  Object.defineProperty(event, 'clientY', { value: point.y });
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  target.dispatchEvent(event);
}

function dispatchPaste(target: Element, files: File[]): void {
  const clipboardData = new DataTransfer();
  for (const file of files) clipboardData.items.add(file);
  const event = new ClipboardEvent('paste', {
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperty(event, 'clipboardData', { value: clipboardData });
  target.dispatchEvent(event);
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

  // Regression: EditorCanvas's window-level "click outside deselects"
  // pointerdown listener only used to exclude navBarEl, so a pointerdown on
  // any contextual-toolbar button (ContextualToolbar's contextEl, a
  // different MenuBar slot) exited edit mode before the button's own click
  // handler ever ran -- the reported symptom was "I click Bold and lose
  // focus/the text doesn't change".
  test('a pointerdown on a contextual-toolbar button does not exit edit mode', () => {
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

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Bold' }));

    expect(el.contentEditable).toBe('true');
  });

  // The shared color picker's popover is portaled to <body>, outside every
  // toolbar region, and opts in with `data-emiljs-keep-editing`.
  test('a pointerdown in a keep-editing popover does not exit edit mode', () => {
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
    const popover = document.createElement('div');
    popover.setAttribute('data-emiljs-keep-editing', '');
    document.body.append(popover);

    fireEvent.pointerDown(popover);

    expect(el.contentEditable).toBe('true');
    popover.remove();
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

  test('Deselect and Reset position are icon-only buttons that name themselves in a tooltip', () => {
    render(<Harness source={POSITIONED_SRC} />);
    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    for (const name of ['Deselect', 'Reset position']) {
      const button = screen.getByRole('button', { name });
      expect(button.textContent).toBe('');
      expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
      act(() => button.focus());
      expect(screen.getByRole('tooltip').textContent).toBe(name);
      act(() => button.blur());
    }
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

  // Issue #151: dropping image files onto the canvas copies each into the
  // deck folder and appends one image block per file.
  describe('drag-and-drop image import (#151)', () => {
    test('dropping an image file inserts an image block written into the deck folder', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['fake-bytes'], 'photo.png', {
        type: 'image/png',
      });
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toContain('![](<assets/photo.png>)');
      expect(await adapter.listFiles()).toContain('assets/photo.png');
    });

    // A bare, unwrapped Markdown image destination can't contain a space
    // (CommonMark) -- a filename like an OS screenshot's default name would
    // silently fail to parse as an image and render as literal text instead.
    test('a filename with spaces still parses as an image (angle-bracket destination)', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(
        ['fake-bytes'],
        'Screenshot 2026-09-25 at 12.43.49 PM.png',
        { type: 'image/png' },
      );
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toContain(
        '![](<assets/Screenshot 2026-09-25 at 12.43.49 PM.png>)',
      );
      expect(next.slides[0]!.blocks).toHaveLength(3);
    });

    test('dropping multiple image files inserts one block per file in one write-back', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const files = [
        new File(['a'], 'a.png', { type: 'image/png' }),
        new File(['b'], 'b.png', { type: 'image/png' }),
      ];
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, files);

      await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      const next = onChange.mock.calls[0]![0] as DeckModel;
      expect(next.slides[0]!.source).toContain('![](<assets/a.png>)');
      expect(next.slides[0]!.source).toContain('![](<assets/b.png>)');
      expect(next.slides[0]!.blocks).toHaveLength(4);
    });

    test('a dropped file with an existing name is written under a uniquified name', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter({
        'assets/photo.png': 'existing',
      });
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['fake-bytes'], 'photo.png', {
        type: 'image/png',
      });
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toContain('![](<assets/photo-1.png>)');
    });

    test('dropping with no open folder embeds the image as a data URL instead', async () => {
      const onChange = vi.fn();
      render(<Harness source={SRC} onChange={onChange} adapter={null} />);

      const file = new File(['fake-bytes'], 'photo.png', {
        type: 'image/png',
      });
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toContain('![](<data:image/png;base64,');
    });

    // Issue #151: the drop point (viewport px, against the 1280x720 stub
    // rect) becomes the new block's `left`/`top` as slide percentages.
    test('dropping inside the slide positions the image at the drop point', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['x'], 'photo.png', { type: 'image/png' });
      dispatchDrop(document.querySelector('.emiljs')!, [file], {
        x: 640,
        y: 360,
      });

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      const source = next.slides[0]!.source;
      expect(source).toContain('![](<assets/photo.png>)');
      expect(source).toMatch(/::: \{[^}]*left=\d/);
      expect(source).toMatch(/top=\d/);
    });

    test('dropping outside the slide appends the image in flow', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['x'], 'photo.png', { type: 'image/png' });
      dispatchDrop(document.querySelector('.emiljs')!, [file], {
        x: 5000,
        y: 5000,
      });

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).not.toMatch(/left=/);
    });

    test('a non-image file dropped is ignored', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['text'], 'notes.txt', { type: 'text/plain' });
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, [file]);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  // Issue #163: pasting an image from the clipboard inserts it the same way
  // as a drop, but must not hijack paste into a text field.
  describe('clipboard paste-to-insert (#163)', () => {
    test('pasting an image file inserts an image block written into the deck folder', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['fake-bytes'], 'screenshot.png', {
        type: 'image/png',
      });
      const target = document.querySelector('.emiljs')!;
      dispatchPaste(target, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toContain('![](<assets/screenshot.png>)');
    });

    test('a pasted image with no filename is saved under a timestamp-based name', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['fake-bytes'], '', { type: 'image/png' });
      const target = document.querySelector('.emiljs')!;
      dispatchPaste(target, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toMatch(
        /!\[\]\(<assets\/pasted-image-\d+\.png>\)/,
      );
    });

    test('pasting while an editable target (e.g. an in-place text edit) has focus does not intercept the paste', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      // Stand in for BlockTextEditor's contentEditable node: what matters
      // for the guard is that the paste's `target` reports editable and is
      // inside `rootEl` (so it still bubbles to EditorCanvas's listener).
      const editable = document.createElement('div');
      editable.contentEditable = 'true';
      document.querySelector('.emiljs')!.appendChild(editable);

      const file = new File(['fake-bytes'], 'screenshot.png', {
        type: 'image/png',
      });
      dispatchPaste(editable, [file]);
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  // Issue #318: a drop/paste should fill an unfilled image placeholder (SPEC
  // A26) already on the slide in place, before appending anything new.
  describe('filling an image placeholder in place (#318)', () => {
    const PLACEHOLDER_SRC =
      '# One\n\ntext one\n\n![Click to add a picture](){placeholder="Click to add a picture"}\n\n***\n\n# Two\n\ntext two\n';

    test('dropping one image fills the placeholder instead of appending a new block', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );

      const file = new File(['fake-bytes'], 'photo.png', {
        type: 'image/png',
      });
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toBe(
        '# One\n\ntext one\n\n![](assets/photo.png)',
      );
      expect(next.slides[0]!.blocks).toHaveLength(3);
    });

    test('dropping two images fills the one placeholder and appends the remainder as a new block', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );

      const files = [
        new File(['a'], 'a.png', { type: 'image/png' }),
        new File(['b'], 'b.png', { type: 'image/png' }),
      ];
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, files);

      await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
      const next = onChange.mock.calls[0]![0] as DeckModel;
      expect(next.slides[0]!.source).toContain('![](assets/a.png)');
      expect(next.slides[0]!.source).toContain('![](<assets/b.png>)');
      expect(next.slides[0]!.blocks).toHaveLength(4);
    });

    test('pasting an image also fills the placeholder in place', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );

      const file = new File(['fake-bytes'], 'screenshot.png', {
        type: 'image/png',
      });
      const target = document.querySelector('.emiljs')!;
      dispatchPaste(target, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toBe(
        '# One\n\ntext one\n\n![](assets/screenshot.png)',
      );
      expect(next.slides[0]!.blocks).toHaveLength(3);
    });

    test('with no placeholder on the slide, behavior is unchanged (appends)', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(<Harness source={SRC} onChange={onChange} adapter={adapter} />);

      const file = new File(['fake-bytes'], 'photo.png', {
        type: 'image/png',
      });
      const dropTarget = document.querySelector('.emiljs')!;
      dispatchDrop(dropTarget, [file]);

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toContain('![](<assets/photo.png>)');
      expect(next.slides[0]!.blocks).toHaveLength(3);
    });
  });

  // Issue #318: a more direct fill gesture for an image placeholder than the
  // contextual Image toolbar's "Add image" button -- double-clicking it, or
  // clicking it again once already selected, opens the file picker straight
  // away instead of entering BlockTextEditor's usual text-edit mode.
  describe('direct click/double-click fill for an image placeholder (#318)', () => {
    const PLACEHOLDER_SRC =
      '# One\n\ntext one\n\n![Click to add a picture](){placeholder="Click to add a picture"}\n\n***\n\n# Two\n\ntext two\n';

    test('double-clicking an image placeholder opens the file picker instead of text-edit mode', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );

      fireEvent.pointerDown(screen.getByLabelText('Position b2'), {
        clientX: 0,
        clientY: 0,
        pointerId: 1,
      });
      fireEvent.doubleClick(screen.getByLabelText('Position b2'));

      const el = document.querySelector<HTMLElement>(
        '[data-emiljs-anchor="b2"]',
      )!;
      expect(el.contentEditable).not.toBe('true');

      const file = new File(['pixels'], 'cat.png', { type: 'image/png' });
      const input = document.querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toBe(
        '# One\n\ntext one\n\n![](assets/cat.png)',
      );
    });

    test('clicking an already-selected image placeholder (no net movement) opens the file picker', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter();
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );

      const handle = screen.getByLabelText('Position b2');
      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
      fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 2 });

      const file = new File(['pixels'], 'cat.png', { type: 'image/png' });
      const input = document.querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toBe(
        '# One\n\ntext one\n\n![](assets/cat.png)',
      );
    });

    test('clicking an already-selected non-placeholder block is unaffected (no file picker, stays selected)', () => {
      const onChange = vi.fn();
      render(<Harness source={PLACEHOLDER_SRC} onChange={onChange} />);

      const handle = screen.getByLabelText('Position b1');
      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
      fireEvent.pointerUp(handle, { clientX: 0, clientY: 0, pointerId: 2 });

      expect(onChange).not.toHaveBeenCalled();
      expect(screen.queryByLabelText('Resize b1 se')).not.toBeNull();
    });

    // Regression: double-clicking a not-yet-selected *filled* image fired
    // `onEditRequest` (since the first click's own `onSelect` had already
    // selected it by the time the native dblclick landed) which fell through
    // to BlockTextEditor's usual text-edit mode -- nonsensical for an image,
    // which has no text, and `editingAnchor` makes a block being text-edited
    // click-through, hiding its resize handles. The block looked deselected
    // and became impossible to drag until the user escaped out of that
    // pointless edit mode first.
    test('double-clicking a not-yet-selected filled image keeps its resize handles (no text-edit mode)', () => {
      const FILLED_SRC = '![a cat](cat.png)\n';
      render(<Harness source={FILLED_SRC} />);

      const handle = screen.getByLabelText('Position b0');
      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.doubleClick(handle);

      expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();
      const el = document.querySelector<HTMLElement>(
        '[data-emiljs-anchor="b0"]',
      )!;
      expect(el.contentEditable).not.toBe('true');
    });
  });

  // Issue #368: Delete with a block selected removes the block, never the slide.
  describe('Delete with a block selected (#368)', () => {
    const TWO_BLOCKS = '# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n';

    test('removes the selected block and leaves the slide', () => {
      const onChange = vi.fn();
      render(<Harness source={TWO_BLOCKS} onChange={onChange} />);
      fireEvent.pointerDown(screen.getByLabelText('Position b1'), {
        clientX: 0,
        clientY: 0,
        pointerId: 1,
      });
      fireEvent.keyDown(document.body, { key: 'Delete' });

      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides).toHaveLength(2);
      expect(next.slides[0]!.source).toBe('# One');
    });

    test('is not intercepted when nothing is selected', () => {
      const onChange = vi.fn();
      render(<Harness source={TWO_BLOCKS} onChange={onChange} />);
      fireEvent.keyDown(document.body, { key: 'Delete' });
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  // Issue #374: keyboard commands for the selected canvas block.
  describe('keyboard commands for the selected block (#374)', () => {
    function selectBlock(anchor: string): void {
      fireEvent.pointerDown(screen.getByLabelText(`Position ${anchor}`), {
        clientX: 0,
        clientY: 0,
        pointerId: 1,
      });
    }
    const lastSource = (onChange: ReturnType<typeof vi.fn>): string =>
      (onChange.mock.calls.at(-1)![0] as DeckModel).slides[0]!.source;

    test('arrow keys nudge a positioned block, Shift for a larger step', () => {
      const onChange = vi.fn();
      render(<Harness source={POSITIONED_SRC} onChange={onChange} />);
      selectBlock('b0');
      fireEvent.keyDown(document.body, { key: 'ArrowRight' });
      expect(lastSource(onChange)).toContain('left=10.5');
      fireEvent.keyDown(document.body, { key: 'ArrowDown', shiftKey: true });
      expect(lastSource(onChange)).toContain('top=10');
    });

    test('Cmd+D duplicates the block with an offset', () => {
      const onChange = vi.fn();
      render(<Harness source={POSITIONED_SRC} onChange={onChange} />);
      selectBlock('b0');
      fireEvent.keyDown(document.body, { key: 'd', metaKey: true });
      const source = lastSource(onChange);
      expect(source).toContain('left=10 top=5');
      expect(source).toContain('left=13 top=8');
    });

    test('Cmd+X cuts the block', () => {
      const onChange = vi.fn();
      render(<Harness source={SRC} onChange={onChange} />);
      selectBlock('b1');
      fireEvent.keyDown(document.body, { key: 'x', metaKey: true });
      expect(lastSource(onChange)).toBe('# One');
    });

    test('Cmd+] brings the block forward', () => {
      const onChange = vi.fn();
      render(<Harness source={SRC} onChange={onChange} />);
      selectBlock('b0');
      fireEvent.keyDown(document.body, {
        key: ']',
        code: 'BracketRight',
        metaKey: true,
      });
      expect(lastSource(onChange).startsWith('text one')).toBe(true);
    });

    test('Enter enters text-edit mode on the selected block', () => {
      render(<Harness source={SRC} />);
      selectBlock('b1');
      fireEvent.keyDown(document.body, { key: 'Enter' });
      const el = document.querySelector<HTMLElement>(
        '[data-emiljs-anchor="b1"]',
      )!;
      expect(el.contentEditable).toBe('true');
    });

    test('Cmd+A selects every block on the slide', () => {
      render(<Harness source={SRC} />);
      selectBlock('b0');
      fireEvent.keyDown(document.body, { key: 'a', metaKey: true });
      expect(screen.queryByLabelText('Group selection')).not.toBeNull();
    });

    test('is inert while an input is focused', () => {
      const onChange = vi.fn();
      render(
        <>
          <input aria-label="field" />
          <Harness source={POSITIONED_SRC} onChange={onChange} />
        </>,
      );
      selectBlock('b0');
      fireEvent.keyDown(screen.getByLabelText('field'), { key: 'ArrowRight' });
      expect(onChange).not.toHaveBeenCalled();
    });
  });

  // Issue #371: right-click menu on a block.
  describe('canvas context menu (#371)', () => {
    const lastSource = (onChange: ReturnType<typeof vi.fn>): string =>
      (onChange.mock.calls.at(-1)![0] as DeckModel).slides[0]!.source;
    function rightClick(anchor: string): void {
      const handle = screen.getByLabelText(`Position ${anchor}`);
      fireEvent.pointerDown(handle, {
        button: 2,
        clientX: 0,
        clientY: 0,
        pointerId: 1,
      });
      fireEvent.contextMenu(handle, { clientX: 5, clientY: 5 });
    }

    test('selects the block and offers its actions', () => {
      render(<Harness source={SRC} />);
      rightClick('b1');
      const menu = screen.getByRole('menu', { name: 'Block actions' });
      // The accessible name, which leaves out the right-aligned shortcut hint.
      expect(
        within(menu)
          .getAllByRole('menuitem')
          .map((el) => el.firstChild?.textContent),
      ).toEqual([
        'Align left',
        'Align center',
        'Align right',
        'Align top',
        'Align middle',
        'Align bottom',
        'Duplicate',
        'Reset position',
        'Delete',
      ]);
      expect(screen.queryByLabelText('Resize b1 se')).not.toBeNull();
    });

    test("shows each item's shortcut right-aligned and exposes it to assistive tech (#373)", () => {
      render(<Harness source={SRC} />);
      rightClick('b1');
      const duplicate = screen.getByRole('menuitem', { name: 'Duplicate' });
      expect(duplicate.getAttribute('aria-keyshortcuts')).toMatch(/\+D$/);
      expect(
        duplicate.querySelector('[aria-hidden="true"]')?.textContent,
      ).toMatch(/^(⌘D|Ctrl\+D)$/);
      const reset = screen.getByRole('menuitem', { name: 'Reset position' });
      expect(reset.hasAttribute('aria-keyshortcuts')).toBe(false);
    });

    test('Align left moves a positioned block to the slide edge (#372)', () => {
      const onChange = vi.fn();
      render(<Harness source={POSITIONED_SRC} onChange={onChange} />);
      rightClick('b0');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Align left' }));
      expect(lastSource(onChange)).toContain('left=0');
    });

    test('Delete removes the block and closes the menu', () => {
      const onChange = vi.fn();
      render(<Harness source={SRC} onChange={onChange} />);
      rightClick('b1');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
      expect(lastSource(onChange)).toBe('# One');
      expect(screen.queryByRole('menu')).toBeNull();
    });

    test('Duplicate copies the block', () => {
      const onChange = vi.fn();
      render(<Harness source={POSITIONED_SRC} onChange={onChange} />);
      rightClick('b0');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
      expect(lastSource(onChange)).toContain('left=13 top=8');
    });

    test('Reset position clears the block position', () => {
      const onChange = vi.fn();
      render(<Harness source={POSITIONED_SRC} onChange={onChange} />);
      rightClick('b0');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Reset position' }));
      expect(lastSource(onChange)).not.toContain('left=10');
    });

    test('an image block adds Crop and Replace image', () => {
      render(<Harness source={'![alt](a.png)\n'} />);
      rightClick('b0');
      const labels = screen
        .getAllByRole('menuitem')
        .map((el) => el.textContent);
      expect(labels.slice(0, 2)).toEqual(['Crop', 'Replace image']);
    });

    test('a table offers Edit table, which enters grid-edit mode', () => {
      render(<Harness source={'| a | b |\n| - | - |\n| 1 | 2 |\n'} />);
      rightClick('b0');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Edit table' }));
      expect(screen.queryByRole('menu')).toBeNull();
      expect(screen.queryByLabelText('Resize b0 se')).toBeNull();
    });

    test('Escape closes the menu', () => {
      render(<Harness source={SRC} />);
      rightClick('b1');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('menu')).toBeNull();
    });

    test('an editable target keeps the native menu', () => {
      render(
        <>
          <input aria-label="field" />
          <Harness source={SRC} />
        </>,
      );
      const notPrevented = fireEvent.contextMenu(
        screen.getByLabelText('field'),
      );
      expect(notPrevented).toBe(true);
      expect(screen.queryByRole('menu')).toBeNull();
    });
  });

  // Issue #162: the same placeholder-fill gesture offers the deck folder's
  // existing image assets first, when there are any, instead of always
  // re-opening the native file dialog.
  describe('image library picker for a placeholder fill (#162)', () => {
    const PLACEHOLDER_SRC =
      '# One\n\ntext one\n\n![Click to add a picture](){placeholder="Click to add a picture"}\n\n***\n\n# Two\n\ntext two\n';

    test('double-clicking a placeholder with existing assets in the folder opens the library dialog', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter({ 'assets/dog.png': 'bytes' });
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );

      fireEvent.pointerDown(screen.getByLabelText('Position b2'), {
        clientX: 0,
        clientY: 0,
        pointerId: 1,
      });
      fireEvent.doubleClick(screen.getByLabelText('Position b2'));

      const dialog = await screen.findByRole('dialog', {
        name: 'Choose an image',
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'assets/dog.png' }),
      );

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0] as DeckModel;
      expect(next.slides[0]!.source).toBe(
        '# One\n\ntext one\n\n![](assets/dog.png)',
      );
    });

    test('"Import new file..." in the library dialog falls through to the native file picker', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter({ 'assets/dog.png': 'bytes' });
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );

      fireEvent.pointerDown(screen.getByLabelText('Position b2'), {
        clientX: 0,
        clientY: 0,
        pointerId: 1,
      });
      fireEvent.doubleClick(screen.getByLabelText('Position b2'));

      const dialog = await screen.findByRole('dialog', {
        name: 'Choose an image',
      });
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Import new file...' }),
      );
      expect(
        screen.queryByRole('dialog', { name: 'Choose an image' }),
      ).toBeNull();

      const file = new File(['pixels'], 'cat.png', { type: 'image/png' });
      const input = document.querySelector('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [file] } });

      await waitFor(() => expect(onChange).toHaveBeenCalled());
      const next = onChange.mock.calls.at(-1)![0] as DeckModel;
      expect(next.slides[0]!.source).toBe(
        '# One\n\ntext one\n\n![](assets/cat.png)',
      );
    });

    test('dismissing the library dialog without choosing lets a second gesture reopen it', async () => {
      const onChange = vi.fn();
      const adapter = new MemoryStorageAdapter({ 'assets/dog.png': 'bytes' });
      render(
        <Harness
          source={PLACEHOLDER_SRC}
          onChange={onChange}
          adapter={adapter}
        />,
      );
      const handle = screen.getByLabelText('Position b2');

      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
      fireEvent.doubleClick(handle);
      const dialog = await screen.findByRole('dialog', {
        name: 'Choose an image',
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
      expect(
        screen.queryByRole('dialog', { name: 'Choose an image' }),
      ).toBeNull();

      fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 2 });
      fireEvent.doubleClick(handle);
      await screen.findByRole('dialog', { name: 'Choose an image' });

      expect(onChange).not.toHaveBeenCalled();
    });
  });
});

/**
 * The canvas view toggles have no control in a browser tab (the desktop app
 * has them in the View menu), so tests flip them with their keyboard shortcuts
 * (`shortcuts/registry.ts`). Punctuation keys match `e.code`.
 */
const VIEW_KEYS = {
  rulers: { key: '.', code: 'Period' },
  grid: { key: "'", code: 'Quote' },
  snapToGrid: { key: '"', code: 'Quote', shiftKey: true },
  guides: { key: ';', code: 'Semicolon' },
  smartGuides: { key: ':', code: 'Semicolon', shiftKey: true },
  clearGuides: { key: '>', code: 'Period', shiftKey: true },
} as const;

function pressView(name: keyof typeof VIEW_KEYS): void {
  fireEvent.keyDown(window, { ...VIEW_KEYS[name], ctrlKey: true });
}

/** The grid overlay's cell size in px (the slide is stubbed as 1280x720, so one canvas unit is one px). */
const gridCell = (): string | undefined =>
  document.querySelector<HTMLElement>('[data-emiljs-grid]')?.style
    .backgroundSize;

describe('EditorCanvas grid, rulers and snap-to-grid (#147)', () => {
  afterEach(() => localStorage.clear());

  test('rulers and the grid are off by default', () => {
    render(<Harness source={SRC} />);
    expect(document.querySelector('[data-emiljs-ruler]')).toBeNull();
    expect(document.querySelector('[data-emiljs-grid]')).toBeNull();
  });

  test('the bar has no grid or guides controls (the desktop View menu and the keyboard own them)', () => {
    render(<Harness source={SRC} />);
    expect(screen.queryByText('Grid & guides')).toBeNull();
    expect(screen.queryByLabelText('Rulers')).toBeNull();
    expect(screen.queryByLabelText('Grid step')).toBeNull();
  });

  test('the Rulers shortcut shows a ruler along the top and left, and is remembered', async () => {
    const first = render(<Harness source={SRC} />);
    pressView('rulers');
    await waitFor(() =>
      expect(document.querySelectorAll('[data-emiljs-ruler]')).toHaveLength(2),
    );
    expect(document.querySelector('[data-emiljs-ruler="x"]')).not.toBeNull();
    expect(document.querySelector('[data-emiljs-ruler="y"]')).not.toBeNull();

    first.unmount();
    render(<Harness source={SRC} />);
    await waitFor(() =>
      expect(document.querySelectorAll('[data-emiljs-ruler]')).toHaveLength(2),
    );
  });

  test('pressing the Rulers shortcut again hides them', async () => {
    render(<Harness source={SRC} />);
    pressView('rulers');
    await waitFor(() =>
      expect(document.querySelectorAll('[data-emiljs-ruler]')).toHaveLength(2),
    );
    pressView('rulers');
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-ruler]')).toBeNull(),
    );
  });

  test('the Grid shortcut shows the overlay at the default step', async () => {
    render(<Harness source={SRC} />);
    pressView('grid');
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-grid]')).not.toBeNull(),
    );
    expect(gridCell()).toBe('80px 80px');
  });

  test('a view shortcut aimed at a text field is left alone', () => {
    render(
      <>
        <input aria-label="Notes" />
        <Harness source={SRC} />
      </>,
    );
    fireEvent.keyDown(screen.getByLabelText('Notes'), {
      ...VIEW_KEYS.grid,
      ctrlKey: true,
    });
    expect(document.querySelector('[data-emiljs-grid]')).toBeNull();
  });

  test('with Snap to grid on, a drag lands on a grid line; with it off it does not', async () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);
    pressView('snapToGrid');
    // Snapping needs the slide measured, which follows the toggle.
    await waitFor(() =>
      expect(localStorage.getItem('emiljs-editor:view-snap-to-grid')).toBe(
        'true',
      ),
    );

    const handle = screen.getByLabelText('Position b0');
    // 82px / 79px is 6.41% across and 10.97% down; the default 80-unit grid
    // has lines at 6.25% across and 11.11% down.
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 82, clientY: 79, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 82, clientY: 79, pointerId: 1 });

    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(Number(source.match(/left=([-\d.]+)/)![1])).toBeCloseTo(6.25, 1);
    expect(Number(source.match(/top=([-\d.]+)/)![1])).toBeCloseTo(11.11, 1);
  });

  test('a drag is not snapped when Snap to grid is off, even with the grid shown', async () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);
    pressView('grid');
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-grid]')).not.toBeNull(),
    );

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 122, clientY: 79, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 122, clientY: 79, pointerId: 1 });

    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(Number(source.match(/left=([-\d.]+)/)![1])).toBeCloseTo(
      (122 / 1280) * 100,
      1,
    );
  });
});

describe('EditorCanvas custom guides (#170)', () => {
  afterEach(() => localStorage.clear());

  const withGuides = (...guides: Array<{ axis: 'x' | 'y'; at: number }>) =>
    new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({ guides }),
    });

  test("the folder's saved guides are shown (Guides is on by default)", async () => {
    render(
      <Harness source={SRC} adapter={withGuides({ axis: 'x', at: 128 })} />,
    );
    expect(
      await screen.findByLabelText('Vertical guide at 128'),
    ).not.toBeNull();
  });

  test('the Clear guides shortcut does nothing, and leaves the key alone, while there are no guides', () => {
    render(<Harness source={SRC} />);
    const event = new KeyboardEvent('keydown', {
      ...VIEW_KEYS.clearGuides,
      ctrlKey: true,
      cancelable: true,
      bubbles: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  test('a drag snaps onto a guide, with no grid or snap-to-grid on', async () => {
    const onChange = vi.fn();
    render(
      <Harness
        source={SRC}
        onChange={onChange}
        adapter={withGuides({ axis: 'x', at: 128 })}
      />,
    );
    await screen.findByLabelText('Vertical guide at 128');

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 40, pointerId: 1 });

    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(Number(source.match(/left=([-\d.]+)/)![1])).toBeCloseTo(10, 1);
  });

  test('turning Guides off hides them and stops snapping to them', async () => {
    const onChange = vi.fn();
    render(
      <Harness
        source={SRC}
        onChange={onChange}
        adapter={withGuides({ axis: 'x', at: 128 })}
      />,
    );
    await screen.findByLabelText('Vertical guide at 128');
    pressView('guides');
    expect(screen.queryByLabelText('Vertical guide at 128')).toBeNull();

    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 130, clientY: 40, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 130, clientY: 40, pointerId: 1 });

    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(Number(source.match(/left=([-\d.]+)/)![1])).toBeCloseTo(
      (130 / 1280) * 100,
      1,
    );
  });

  test('dragging out of a ruler adds a guide and saves it to editor.json', async () => {
    const adapter = new MemoryStorageAdapter();
    render(<Harness source={SRC} adapter={adapter} />);
    pressView('rulers');
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-ruler="y"]')).not.toBeNull(),
    );
    const ruler = document.querySelector<HTMLElement>(
      '[data-emiljs-ruler="y"]',
    )!;
    fireEvent.pointerDown(ruler, {
      clientX: -8,
      clientY: 100,
      pointerId: 1,
      button: 0,
    });
    fireEvent.pointerMove(ruler, { clientX: 320, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(ruler, { clientX: 320, clientY: 100, pointerId: 1 });

    expect(
      await screen.findByLabelText('Vertical guide at 320'),
    ).not.toBeNull();
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        // Rulers was switched on to reach the ruler, and that is saved too.
        view: { rulers: true },
        guides: [{ axis: 'x', at: 320 }],
      }),
    );
  });

  test('Clear guides removes them all and drops them from editor.json', async () => {
    const adapter = withGuides({ axis: 'x', at: 128 }, { axis: 'y', at: 90 });
    render(<Harness source={SRC} adapter={adapter} />);
    await screen.findByLabelText('Vertical guide at 128');
    pressView('clearGuides');
    expect(screen.queryByRole('separator')).toBeNull();
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({}),
    );
  });

  test('pressing a guide keeps the current selection', async () => {
    render(
      <Harness source={SRC} adapter={withGuides({ axis: 'x', at: 128 })} />,
    );
    await screen.findByLabelText('Vertical guide at 128');
    fireEvent.pointerDown(screen.getByLabelText('Position b0'), {
      clientX: 0,
      clientY: 0,
      pointerId: 1,
    });
    expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();

    fireEvent.pointerDown(screen.getByLabelText('Vertical guide at 128'), {
      clientX: 128,
      clientY: 200,
      pointerId: 2,
      button: 0,
    });
    expect(screen.queryByLabelText('Resize b0 se')).not.toBeNull();
  });
});

describe('EditorCanvas view toggles are saved per deck folder', () => {
  afterEach(() => localStorage.clear());

  test('with a folder open, a toggle goes to editor.json and not to the app preferences', async () => {
    const adapter = new MemoryStorageAdapter();
    render(<Harness source={SRC} adapter={adapter} />);
    pressView('grid');
    pressView('snapToGrid');
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        view: { grid: true, snapToGrid: true },
      }),
    );
    expect(localStorage.getItem('emiljs-editor:view-grid')).toBeNull();
  });

  test('a folder\u2019s saved settings are applied when it opens', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({
        view: { rulers: true, grid: true, gridStep: 40, guides: false },
        guides: [{ axis: 'x', at: 128 }],
      }),
    });
    render(<Harness source={SRC} adapter={adapter} />);
    await waitFor(() =>
      expect(document.querySelectorAll('[data-emiljs-ruler]')).toHaveLength(2),
    );
    expect(document.querySelector('[data-emiljs-grid]')).not.toBeNull();
    expect(gridCell()).toBe('40px 40px');
    // Guides is saved off, so the folder's guide is not drawn.
    expect(screen.queryByLabelText('Vertical guide at 128')).toBeNull();
  });

  test('with no folder open, toggles still persist through the app preferences', async () => {
    const first = render(<Harness source={SRC} />);
    pressView('grid');
    first.unmount();
    render(<Harness source={SRC} />);
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-grid]')).not.toBeNull(),
    );
  });
});

describe('EditorCanvas smart guides (#137)', () => {
  afterEach(() => localStorage.clear());

  // All blocks measure the same stubbed 1280x720 rect here, so the slide's own
  // 50% line is the one a 355px drag (49.3%) lands near.
  function dragDown(): void {
    const handle = screen.getByLabelText('Position b0');
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 0, clientY: 355, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 0, clientY: 355, pointerId: 1 });
  }

  test('is on by default, with no other snapping turned on', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);

    dragDown();
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(Number(source.match(/top=([-\d.]+)/)![1])).toBeCloseTo(50, 1);
  });

  test('turning it off stops the snapping', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);
    pressView('smartGuides');

    dragDown();
    const source = onChange.mock.calls[0]![0].slides[0].source as string;
    expect(Number(source.match(/top=([-\d.]+)/)![1])).toBeCloseTo(
      (355 / 720) * 100,
      1,
    );
  });

  test('with a folder open the choice is saved for that folder', async () => {
    const adapter = new MemoryStorageAdapter();
    render(<Harness source={SRC} adapter={adapter} />);
    pressView('smartGuides');
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        view: { smartGuides: false },
      }),
    );
  });
});
