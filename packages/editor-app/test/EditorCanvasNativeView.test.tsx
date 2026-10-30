/**
 * The canvas view toggles under the desktop shell: View > Show Rulers / Show
 * Grid / Snap to Grid / Show Guides / Smart Guides / Clear Guides arrive as
 * `editor-view-*` app events, the Grid Step submenu as `editor-grid-step` with
 * the entry's index, and the frontend pushes back the checkmarks, Clear
 * Guides' enabled state and the Grid Step entries. The browser's keyboard
 * route is covered in `EditorCanvas.test.tsx`.
 */
import { useState } from 'react';
import type { Event } from '@tauri-apps/api/event';
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { Deck } from '@emiljs/react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EditorCanvas } from '../src/EditorCanvas.js';
import { EDITOR_CONFIG_FILENAME } from '../src/storage/editorConfig.js';
import { MemoryStorageAdapter } from './storage/memoryAdapter.js';

vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

const SRC = `# One\n\ntext one\n`;

const RECT = {
  left: 0,
  top: 0,
  width: 1280,
  height: 720,
  right: 1280,
  bottom: 720,
};

const listenMock = vi.mocked(listen);
const invokeMock = vi.mocked(invoke);

/** Handlers registered through the mocked `listen`, by event name. */
let handlers: Map<string, (event: Event<unknown>) => void>;

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ ...RECT, x: 0, y: 0, toJSON: () => RECT }) as DOMRect,
  );
  handlers = new Map();
  listenMock.mockImplementation(async (event, handler) => {
    handlers.set(event as string, handler);
    return () => {};
  });
  invokeMock.mockResolvedValue(undefined);
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  listenMock.mockReset();
  invokeMock.mockReset();
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

function Harness({
  adapter,
}: {
  adapter?: MemoryStorageAdapter;
}): React.JSX.Element {
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [cropping, setCropping] = useState(false);
  return (
    <Deck source={SRC}>
      <EditorCanvas
        navBarEl={null}
        selected={selected}
        onSelectChange={setSelected}
        editing={editing}
        onEditingChange={setEditing}
        cropping={cropping}
        onCroppingChange={setCropping}
        adapter={adapter}
      />
    </Deck>
  );
}

async function mount(adapter?: MemoryStorageAdapter): Promise<void> {
  render(<Harness adapter={adapter} />);
  await act(async () => {
    await Promise.resolve();
  });
}

function emit(name: string, payload?: unknown): void {
  act(() => handlers.get(name)!({ payload } as Event<unknown>));
}

/** The last value pushed for `key` through `command` (`set_menu_checked` / `set_menu_enabled`). */
function pushed(command: string, key: string): boolean | undefined {
  const calls = invokeMock.mock.calls.filter(([name]) => name === command);
  const values = calls
    .map(([, args]) => (args as { items: Record<string, boolean> }).items[key])
    .filter((value) => value !== undefined);
  return values.at(-1);
}

describe('EditorCanvas view toggles under the desktop shell', () => {
  test('listens for every View menu event', async () => {
    await mount();
    expect([...handlers.keys()]).toEqual(
      expect.arrayContaining([
        'editor-view-rulers',
        'editor-view-grid',
        'editor-view-snap-to-grid',
        'editor-view-guides',
        'editor-view-smart-guides',
        'editor-view-clear-guides',
        'editor-grid-step',
      ]),
    );
  });

  test('View > Show Grid toggles the overlay, and Show Rulers the rulers', async () => {
    await mount();
    expect(document.querySelector('[data-emiljs-grid]')).toBeNull();

    emit('editor-view-grid');
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-grid]')).not.toBeNull(),
    );
    emit('editor-view-grid');
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-grid]')).toBeNull(),
    );

    emit('editor-view-rulers');
    await waitFor(() =>
      expect(document.querySelectorAll('[data-emiljs-ruler]')).toHaveLength(2),
    );
  });

  test('the keyboard shortcut is left to the menu accelerator (not dispatched twice)', async () => {
    await mount();
    fireEvent.keyDown(window, { key: "'", code: 'Quote', ctrlKey: true });
    expect(document.querySelector('[data-emiljs-grid]')).toBeNull();
  });

  test('View > Grid Step sets the step from the entry index', async () => {
    await mount();
    emit('editor-view-grid');
    await waitFor(() =>
      expect(document.querySelector('[data-emiljs-grid]')).not.toBeNull(),
    );
    const cell = (): string | undefined =>
      document.querySelector<HTMLElement>('[data-emiljs-grid]')?.style
        .backgroundSize;
    expect(cell()).toBe('80px 80px');

    emit('editor-grid-step', 0);
    await waitFor(() => expect(cell()).toBe('20px 20px'));
    emit('editor-grid-step', 3);
    await waitFor(() => expect(cell()).toBe('160px 160px'));
    // An index past the list is ignored.
    emit('editor-grid-step', 9);
    expect(cell()).toBe('160px 160px');
  });

  test('pushes the checkmarks, and keeps them in step with the setting', async () => {
    await mount();
    // The defaults: rulers, grid and snapping off; guides and smart guides on.
    expect(pushed('set_menu_checked', 'editor-view-rulers')).toBe(false);
    expect(pushed('set_menu_checked', 'editor-view-grid')).toBe(false);
    expect(pushed('set_menu_checked', 'editor-view-snap-to-grid')).toBe(false);
    expect(pushed('set_menu_checked', 'editor-view-guides')).toBe(true);
    expect(pushed('set_menu_checked', 'editor-view-smart-guides')).toBe(true);

    emit('editor-view-guides');
    await waitFor(() =>
      expect(pushed('set_menu_checked', 'editor-view-guides')).toBe(false),
    );
  });

  test('pushes the Grid Step entries with the current step checked', async () => {
    await mount();
    const calls = invokeMock.mock.calls.filter(
      ([name]) => name === 'set_choice_menu',
    );
    expect(calls.at(-1)![1]).toEqual({
      name: 'grid-step',
      items: [
        { label: '20 units', checked: false },
        { label: '40 units', checked: false },
        { label: '80 units', checked: true },
        { label: '160 units', checked: false },
      ],
    });

    emit('editor-grid-step', 1);
    await waitFor(() => {
      const latest = invokeMock.mock.calls
        .filter(([name]) => name === 'set_choice_menu')
        .at(-1)![1] as { items: Array<{ checked: boolean }> };
      expect(latest.items.map((item) => item.checked)).toEqual([
        false,
        true,
        false,
        false,
      ]);
    });
  });

  test('Clear Guides is enabled only while there are guides, and clears them', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({
        guides: [{ axis: 'x', at: 128 }],
      }),
    });
    await mount(adapter);
    await waitFor(() =>
      expect(pushed('set_menu_enabled', 'editor-view-clear-guides')).toBe(true),
    );

    emit('editor-view-clear-guides');
    await waitFor(() =>
      expect(pushed('set_menu_enabled', 'editor-view-clear-guides')).toBe(
        false,
      ),
    );
  });

  test('Clear Guides with no guides does nothing', async () => {
    await mount();
    expect(pushed('set_menu_enabled', 'editor-view-clear-guides')).toBe(false);
    emit('editor-view-clear-guides');
    expect(pushed('set_menu_enabled', 'editor-view-clear-guides')).toBe(false);
  });
});
