import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import {
  useCommandHandlers,
  type CommandHandler,
} from '../src/shortcuts/dispatcher.js';
import type { CommandId } from '../src/shortcuts/registry.js';

const tauri = vi.hoisted(() => ({ value: false }));
vi.mock('../src/storage/tauriAdapter.js', () => ({
  isTauriRuntime: () => tauri.value,
}));

function Handlers({
  map,
  enabled,
}: {
  map: Partial<Record<CommandId, CommandHandler>>;
  enabled?: boolean;
}): null {
  useCommandHandlers(map, enabled);
  return null;
}

afterEach(() => {
  cleanup();
  tauri.value = false;
  document.body.innerHTML = '';
});

describe('shortcut dispatcher', () => {
  it('calls the handler for a registered binding and prevents the default', () => {
    const duplicateBlock = vi.fn();
    render(<Handlers map={{ duplicateBlock }} />);
    const proceeded = fireEvent.keyDown(document.body, {
      key: 'd',
      ctrlKey: true,
    });
    expect(duplicateBlock).toHaveBeenCalledTimes(1);
    expect(proceeded).toBe(false);
  });

  it('ignores keys that do not match, and unregisters on unmount', () => {
    const duplicateBlock = vi.fn();
    const { unmount } = render(<Handlers map={{ duplicateBlock }} />);
    fireEvent.keyDown(document.body, { key: 'd' });
    fireEvent.keyDown(document.body, {
      key: 'd',
      ctrlKey: true,
      shiftKey: true,
    });
    expect(duplicateBlock).not.toHaveBeenCalled();
    unmount();
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true });
    expect(duplicateBlock).not.toHaveBeenCalled();
  });

  it('stays out of text fields unless the command opts in', () => {
    const duplicateBlock = vi.fn();
    const find = vi.fn();
    render(<Handlers map={{ duplicateBlock, find }} />);
    const input = document.createElement('input');
    document.body.append(input);
    fireEvent.keyDown(input, { key: 'd', ctrlKey: true });
    expect(duplicateBlock).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'f', ctrlKey: true });
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('stays out of open dialogs unless the command opts in', () => {
    const duplicateBlock = vi.fn();
    const find = vi.fn();
    render(<Handlers map={{ duplicateBlock, find }} />);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.append(dialog);
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true });
    expect(duplicateBlock).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'f', ctrlKey: true });
    expect(find).toHaveBeenCalledTimes(1);
  });

  it('moves on when a handler declines, and leaves the key alone', () => {
    const decline = vi.fn(() => false);
    render(<Handlers map={{ duplicateBlock: decline }} />);
    const proceeded = fireEvent.keyDown(document.body, {
      key: 'd',
      ctrlKey: true,
    });
    expect(decline).toHaveBeenCalledTimes(1);
    expect(proceeded).toBe(true);
  });

  it('offers a key to the next command when the first one declines', () => {
    // A selected block's Delete wins; with none selected it falls through to
    // the focused thumbnail's slide Delete.
    const deleteBlock = vi.fn(() => false);
    const filmstripDelete = vi.fn();
    render(<Handlers map={{ deleteBlock, filmstripDelete }} />);
    const thumb = document.createElement('button');
    thumb.className = 'filmstrip-thumb';
    document.body.append(thumb);
    fireEvent.keyDown(thumb, { key: 'Delete' });
    expect(deleteBlock).toHaveBeenCalledTimes(1);
    expect(filmstripDelete).toHaveBeenCalledTimes(1);
  });

  it('lets a block claim Delete before the slide when both could take it', () => {
    const deleteBlock = vi.fn();
    const filmstripDelete = vi.fn();
    render(<Handlers map={{ deleteBlock, filmstripDelete }} />);
    const thumb = document.createElement('button');
    thumb.className = 'filmstrip-thumb';
    document.body.append(thumb);
    fireEvent.keyDown(thumb, { key: 'Delete' });
    expect(deleteBlock).toHaveBeenCalledTimes(1);
    expect(filmstripDelete).not.toHaveBeenCalled();
  });

  it('only offers filmstrip and element list keys to their own region', () => {
    const filmstripDelete = vi.fn();
    const listDelete = vi.fn();
    render(<Handlers map={{ filmstripDelete, listDelete }} />);
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(filmstripDelete).not.toHaveBeenCalled();
    expect(listDelete).not.toHaveBeenCalled();
    const row = document.createElement('button');
    row.className = 'element-list-row';
    document.body.append(row);
    fireEvent.keyDown(row, { key: 'Delete' });
    expect(listDelete).toHaveBeenCalledTimes(1);
    expect(filmstripDelete).not.toHaveBeenCalled();
  });

  it('does not prevent the default of a passive command (Escape)', () => {
    const deselect = vi.fn();
    render(<Handlers map={{ deselect }} />);
    const proceeded = fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(deselect).toHaveBeenCalledTimes(1);
    expect(proceeded).toBe(true);
  });

  it('skips a key something else already handled', () => {
    const duplicateBlock = vi.fn();
    render(<Handlers map={{ duplicateBlock }} />);
    const e = new KeyboardEvent('keydown', {
      key: 'd',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    e.preventDefault();
    document.body.dispatchEvent(e);
    expect(duplicateBlock).not.toHaveBeenCalled();
  });

  it('can be switched off without unmounting (present mode)', () => {
    const duplicateBlock = vi.fn();
    const { rerender } = render(<Handlers map={{ duplicateBlock }} />);
    rerender(<Handlers map={{ duplicateBlock }} enabled={false} />);
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true });
    expect(duplicateBlock).not.toHaveBeenCalled();
  });

  it('reads the latest handlers without re-registering', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Handlers map={{ duplicateBlock: first }} />);
    rerender(<Handlers map={{ duplicateBlock: second }} />);
    fireEvent.keyDown(document.body, { key: 'd', ctrlKey: true });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  describe('commands carried by the native menu', () => {
    it('answers to `?` in a browser tab and under Tauri, and to Mod+/ only in the browser', () => {
      const shortcuts = vi.fn();
      render(<Handlers map={{ shortcuts }} />);
      fireEvent.keyDown(document.body, { key: '?', shiftKey: true });
      fireEvent.keyDown(document.body, { key: '/', ctrlKey: true });
      expect(shortcuts).toHaveBeenCalledTimes(2);

      shortcuts.mockClear();
      tauri.value = true;
      fireEvent.keyDown(document.body, { key: '?', shiftKey: true });
      fireEvent.keyDown(document.body, { key: '/', ctrlKey: true });
      expect(shortcuts).toHaveBeenCalledTimes(1);
    });

    it('leaves Cmd+F to the native menu under Tauri', () => {
      const find = vi.fn();
      render(<Handlers map={{ find }} />);
      tauri.value = true;
      fireEvent.keyDown(document.body, { key: 'f', ctrlKey: true });
      expect(find).not.toHaveBeenCalled();
    });

    it('does not take Cmd+S in a browser tab, where the browser owns it', () => {
      const save = vi.fn();
      render(<Handlers map={{ save }} />);
      fireEvent.keyDown(document.body, { key: 's', ctrlKey: true });
      expect(save).not.toHaveBeenCalled();
    });
  });
});
