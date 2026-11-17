/**
 * A regression test for a real bug caught only by running the assembled app
 * in an actual browser (not unit tests, which render each editor component
 * pre-wrapped in its own `<Deck>`): components that call `useEmilDeck()`
 * throw "useEmilDeck must be used within a <Deck>" if rendered outside
 * `<Deck>`, and the whole app renders blank. This test exercises the full
 * `<App>` tree the way a browser actually would.
 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ChoiceItem } from '../src/nativeMenu.js';

const {
  pickFolderMock,
  pickNewFolderMock,
  adapterForPathMock,
  invokeMock,
  resolveOpenedPathMock,
  pickZipToSaveMock,
  pickPdfToSaveMock,
  pickZipToImportMock,
  writeBytesAtMock,
  listenMock,
  appWindow,
  prefsStore,
} = vi.hoisted(() => ({
  pickFolderMock: vi.fn(),
  pickNewFolderMock: vi.fn(),
  adapterForPathMock: vi.fn(),
  invokeMock: vi.fn(
    async (_command: string, _args?: unknown): Promise<unknown> => undefined,
  ),
  resolveOpenedPathMock: vi.fn(),
  pickZipToSaveMock: vi.fn(),
  pickPdfToSaveMock: vi.fn(),
  readBytesAtMock: vi.fn(
    async (_path: string) => new Uint8Array([37, 80, 68, 70]),
  ),
  pickZipToImportMock: vi.fn(),
  writeBytesAtMock: vi.fn(async (_path: string, _data: Uint8Array) => {}),
  prefsStore: new Map<string, unknown>(),
  listenMock: vi.fn(async (_event: string, _handler: () => void) => () => {}),
  appWindow: {
    closeHandler: null as
      null | ((event: { preventDefault: () => void }) => unknown),
    onCloseRequested: vi.fn(),
    destroy: vi.fn(async () => {}),
  },
}));

// The default deck has fenced code, so Shiki is on, and the highlighter loading mid-test
// would remount `<Deck>` (closing open menus); deckHighlight.test.tsx covers it.
vi.mock('../src/deckHighlight.js', () => ({ useDeckHighlighter: () => 0 }));
// Likewise for the deck's extensions: the loader's own test covers it.
vi.mock('../src/deckExtensions.js', () => ({
  useDeckExtensions: () => ({ registry: undefined, epoch: 0 }),
}));

vi.mock('../src/storage/tauriAdapter.js', () => ({
  isTauriRuntime: () => true,
  pickFolder: pickFolderMock,
  pickNewFolder: pickNewFolderMock,
  pickZipToSave: pickZipToSaveMock,
  pickPdfToSave: pickPdfToSaveMock,
  pickZipToImport: pickZipToImportMock,
  writeBytesAt: writeBytesAtMock,
  adapterForPath: adapterForPathMock,
  resolveOpenedPath: resolveOpenedPathMock,
  pickBackgroundImage: vi.fn(),
  TauriStorageAdapter: class {},
}));

// App-level prefs (autosave toggle) persist through `tauri-plugin-store` under
// the Tauri runtime; back it with a plain map instead of the IPC bridge.
vi.mock('@tauri-apps/plugin-store', () => ({
  LazyStore: class {
    async get(key: string) {
      return prefsStore.get(key);
    }
    async set(key: string, value: unknown) {
      prefsStore.set(key, value);
    }
    async save() {}
  },
}));

// `isTauriRuntime` returning true (above) also flips on `UndoRedoControls`'s
// `@tauri-apps/api/event` listener setup, which needs a real Tauri IPC
// bridge; stub it out so it no-ops instead of throwing in this DOM-only test.
vi.mock('@tauri-apps/api/event', () => ({
  listen: listenMock,
}));

// Present mode (issue #134) asks the native window for fullscreen via this
// same `isTauriRuntime() === true` path; stub it out for the same reason
// `@tauri-apps/api/event` is stubbed above -- no real Tauri IPC bridge here.
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    setFullscreen: vi.fn(async () => {}),
    onCloseRequested: appWindow.onCloseRequested,
    destroy: appWindow.destroy,
  }),
}));

// EditorCanvas's folder-relative image/background resolution (issues
// #136/#151) calls these directly, not through the mocked tauriAdapter.js
// above; the showcase deck (issue #250) this app now opens with carries both
// a relative image and a `background: url(...)`, so this test's "open a
// folder" flow reaches that code path for the first time. Same stub shape as
// test/storage/resolveFolderImages.test.ts and resolveFolderBackgrounds.test.ts.
vi.mock('@tauri-apps/api/path', () => ({
  join: vi.fn(async (root: string, path: string) => `${root}/${path}`),
}));
// Dev introspection (issue #253) invokes these two commands whenever state
// changes, under the same `isTauriRuntime() === true` path stubbed above; no
// real Tauri IPC bridge here, so stub them out rather than let them reject.
vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: vi.fn((path: string) => `asset://localhost/${path}`),
  invoke: invokeMock,
}));

const { App } = await import('../src/App.js');

/**
 * A `StorageAdapter`-shaped stub for `pickFolder` to resolve to in tests.
 * `writeFile` mutates `files` in place so a test can assert what got written
 * (and, just as importantly, what didn't).
 */
function fakeFolder(
  files: Record<string, Uint8Array | string>,
  root = '/fake/folder',
) {
  return {
    root,
    label: root,
    async resolveUrl(path: string) {
      return `asset://localhost/${root}/${path}`;
    },
    files,
    async listFiles() {
      return Object.keys(files).sort();
    },
    async listTopLevelFiles() {
      return Object.keys(files)
        .filter((path) => !path.includes('/'))
        .sort();
    },
    async readFile(path: string) {
      const text = files[path];
      if (text === undefined) throw new Error(`no file at ${path}`);
      return typeof text === 'string' ? new TextEncoder().encode(text) : text;
    },
    async deleteFile(path: string) {
      delete files[path];
    },
    async writeFile(path: string, data: Uint8Array) {
      files[path] = data;
    },
  };
}

afterEach(() => {
  cleanup();
  // A test that fails before the picker opens would leave its queued result
  // behind to be consumed by the next test's Open folder.
  pickFolderMock.mockReset();
  pickNewFolderMock.mockReset();
  adapterForPathMock.mockReset();
  resolveOpenedPathMock.mockReset();
  pickZipToSaveMock.mockReset();
  pickPdfToSaveMock.mockReset();
  writeBytesAtMock.mockClear();
  pickZipToImportMock.mockReset();
  writeBytesAtMock.mockClear();
  invokeMock.mockReset();
  invokeMock.mockResolvedValue(undefined);
});

// Autosave is on by default; most tests here are about explicit saving and
// would race it, so they start with it switched off (as a user can).
beforeEach(() => {
  prefsStore.clear();
  prefsStore.set('autosave', false);
});

/** Make a real edit through the UI (adds a heading to the current slide), so the deck differs from what was opened. */
function makeAnEdit(): void {
  fireEvent.click(screen.getByRole('button', { name: 'Add element' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Heading' }));
}

/** Open a folder holding `files` through the Open folder button and wait for it to load. */
async function openFolder(
  files: Record<string, Uint8Array | string>,
): Promise<ReturnType<typeof fakeFolder>> {
  const folder = fakeFolder(files);
  pickFolderMock.mockResolvedValueOnce(folder);
  menu('editor-open-folder');
  await waitFor(() => {
    expect(
      screen.getByText(/^Opened .* in \/fake\/folder$|^\/fake\/folder has no /),
    ).not.toBeNull();
  });
  return folder;
}

/** Fire a native menu event, as the desktop shell does when a menu item is clicked. */
function menu(event: string, payload?: unknown): void {
  // Earlier tests' (unmounted) Apps registered theirs too: take the latest.
  const call = [...listenMock.mock.calls]
    .reverse()
    .find(([name]) => name === event);
  if (!call) throw new Error(`no listener registered for ${event}`);
  act(() => (call[1] as (e: unknown) => void)({ payload }));
}

/** Whether the app last told the shell to enable File > Save (undefined if it never said). */
function menuEnabled(item: string): boolean | undefined {
  const call = [...invokeMock.mock.calls]
    .reverse()
    .find(
      ([command, args]) =>
        command === 'set_menu_enabled' &&
        item in (args as { items: Record<string, boolean> }).items,
    );
  return (call?.[1] as { items: Record<string, boolean> } | undefined)?.items[
    item
  ];
}
const saveEnabled = (): boolean | undefined => menuEnabled('editor-save');
/** The entries the app last pushed to the native choice submenu `name` (undefined if it never said). */
function choiceMenu(name: string): ChoiceItem[] | undefined {
  const call = [...invokeMock.mock.calls]
    .reverse()
    .find(
      ([command, args]) =>
        command === 'set_choice_menu' &&
        (args as { name: string }).name === name,
    );
  return (call?.[1] as { items: ChoiceItem[] } | undefined)?.items;
}
/** Whether the app last told the shell to check File > Autosave. */
function autosaveChecked(): boolean | undefined {
  const call = [...invokeMock.mock.calls]
    .reverse()
    .find(([command]) => command === 'set_autosave_checked');
  return (call?.[1] as { checked: boolean } | undefined)?.checked;
}
const saveIndicator = (): HTMLElement =>
  screen
    .getAllByRole('status')
    .find((el) => el.hasAttribute('data-save-state')) as HTMLElement;

describe('App', () => {
  test('renders without throwing, with the filmstrip reachable', () => {
    render(<App />);

    expect(
      screen.getByRole('group', { name: 'Editor toolbar' }),
    ).not.toBeNull();
    expect(screen.getAllByLabelText(/^Slide \d+$/).length).toBeGreaterThan(0);
  });

  test('the desktop toolbar leaves file, history and view actions to the native menus', () => {
    render(<App />);

    for (const name of [
      'Undo',
      'Redo',
      'Save',
      'Save as...',
      'New deck',
      'Open folder',
      'Export zip',
      'Import zip...',
      'Check assets',
      'View source',
      'Present',
      'Deselect',
      'Reset position',
    ]) {
      expect(screen.queryByRole('button', { name }), name).toBeNull();
    }
    expect(screen.queryByRole('checkbox', { name: 'Autosave' })).toBeNull();
    // Slide navigation lives in the filmstrip and the Slide menu, not the bar.
    expect(screen.queryByRole('button', { name: 'Next slide' })).toBeNull();
    expect(screen.queryByText(/^Slide \d+ \/ \d+$/)).toBeNull();
    // Zoom stays beside the canvas.
    expect(screen.getByRole('slider', { name: 'Zoom level' })).not.toBeNull();
  });

  test('the native Slide, View and Edit menu events drive the canvas', async () => {
    render(<App />);
    // The filmstrip fills in after the first render; next-slide is a no-op
    // until there is a second slide (issue #513).
    await screen.findByLabelText(/^Slide 2(,|$)/);
    const current = (n: number): boolean =>
      // A thumbnail's label gains a suffix (", section", ", locked", ...)
      // depending on the showcase deck's slide, so match on the number only.
      screen
        .getByLabelText(new RegExp(`^Slide ${n}(,|$)`))
        .getAttribute('aria-current') === 'true';
    const zoom = (): string => screen.getByText(/^\d+%$/).textContent ?? '';

    expect(menuEnabled('editor-prev-slide')).toBe(false);
    menu('editor-next-slide');
    expect(current(2)).toBe(true);
    expect(menuEnabled('editor-prev-slide')).toBe(true);
    menu('editor-prev-slide');
    expect(current(1)).toBe(true);
    expect(menuEnabled('editor-prev-slide')).toBe(false);

    const before = zoom();
    menu('editor-zoom-in');
    expect(zoom()).not.toBe(before);
    menu('editor-zoom-reset');
    expect(zoom()).toBe('100%');

    menu('editor-view-source');
    expect(screen.getByRole('region', { name: 'Deck source' })).not.toBeNull();
  });

  test('the sidebar tab toggle switches between the filmstrip and the element list (#132)', () => {
    render(<App />);

    // The filmstrip's own thumbnail buttons are `aria-label="Slide N"`
    // exactly — distinct from each live slide `<section>`'s own
    // `aria-label="Slide N of M"`, which stays in the DOM either way.
    expect(screen.getAllByLabelText(/^Slide \d+$/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('list', { name: 'Elements' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Elements' }));

    expect(screen.getByRole('list', { name: 'Elements' })).not.toBeNull();
    expect(screen.queryAllByLabelText(/^Slide \d+$/)).toHaveLength(0);

    fireEvent.click(screen.getByRole('tab', { name: 'Slides' }));

    expect(screen.getAllByLabelText(/^Slide \d+$/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('list', { name: 'Elements' })).toBeNull();
  });

  test('the sidebar can be collapsed and brought back, and has a resize handle (#127)', () => {
    render(<App />);
    const thumbs = (): number =>
      screen.queryAllByLabelText(/^Slide \d+$/).length;

    expect(thumbs()).toBeGreaterThan(0);
    expect(
      screen.getByRole('separator', { name: 'Resize sidebar' }),
    ).not.toBeNull();

    menu('editor-toggle-sidebar');
    expect(thumbs()).toBe(0);
    expect(
      screen.queryByRole('separator', { name: 'Resize sidebar' }),
    ).toBeNull();

    menu('editor-toggle-sidebar');
    expect(thumbs()).toBeGreaterThan(0);
  });

  // A folder with a single deck.md opens directly, matching the app's
  // pre-#226 behaviour.
  test('opening a folder with a single deck loads it without a prompt', async () => {
    pickFolderMock.mockResolvedValueOnce(
      fakeFolder({ 'deck.md': '# Only deck' }),
    );
    render(<App />);

    menu('editor-open-folder');

    await waitFor(() => {
      expect(screen.getByText(/Opened deck\.md/)).not.toBeNull();
    });
    expect(
      screen.queryByRole('dialog', { name: 'Choose deck file' }),
    ).toBeNull();
  });

  // Issue #225: the status message is a transient toast, not a permanent
  // label -- it must disappear on its own after a few seconds.
  test('the "Opened" status message clears itself after a few seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': '# Only deck' }),
      );
      render(<App />);

      menu('editor-open-folder');

      await waitFor(() => {
        expect(screen.getByText(/Opened deck\.md/)).not.toBeNull();
      });

      vi.advanceTimersByTime(10_000);

      await waitFor(() => {
        expect(screen.queryByText(/Opened deck\.md/)).toBeNull();
      });
    } finally {
      vi.useRealTimers();
    }
  });

  // Issue #225: the toast also offers a manual dismiss control, for anyone
  // who doesn't want to wait out the auto-clear timeout.
  test('the status toast can be dismissed manually', async () => {
    pickFolderMock.mockResolvedValueOnce(
      fakeFolder({ 'deck.md': '# Only deck' }),
    );
    render(<App />);

    menu('editor-open-folder');

    await waitFor(() => {
      expect(screen.getByText(/Opened deck\.md/)).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));

    expect(screen.queryByText(/Opened deck\.md/)).toBeNull();
  });

  // Issue #226: a folder with several sibling `.md` decks can't be
  // disambiguated automatically, so the user picks which one to load.
  test('opening a folder with multiple decks prompts to pick one', async () => {
    pickFolderMock.mockResolvedValueOnce(
      fakeFolder({
        'deck.md': '# Default deck',
        'deck-custom.md': '# Custom deck',
      }),
    );
    render(<App />);

    menu('editor-open-folder');

    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: 'Choose deck file' }),
      ).not.toBeNull();
    });
    expect(screen.getByRole('button', { name: 'deck.md' })).not.toBeNull();
    expect(
      screen.getByRole('button', { name: 'deck-custom.md' }),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'deck-custom.md' }));

    await waitFor(() => {
      expect(screen.getByText(/Opened deck-custom\.md/)).not.toBeNull();
    });
    expect(
      screen.queryByRole('dialog', { name: 'Choose deck file' }),
    ).toBeNull();
  });

  // Clicking Cancel (or the overlay) dismisses the picker without adopting
  // any of the offered files or the picked folder.
  test('cancelling the deck picker leaves the current deck untouched', async () => {
    pickFolderMock.mockResolvedValueOnce(
      fakeFolder({
        'deck.md': '# Default deck',
        'deck-custom.md': '# Custom deck',
      }),
    );
    render(<App />);

    menu('editor-open-folder');
    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: 'Choose deck file' }),
      ).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(
      screen.queryByRole('dialog', { name: 'Choose deck file' }),
    ).toBeNull();
    expect(screen.queryByText(/Opened/)).toBeNull();
    // Save stays disabled -- no folder was ever adopted.
    expect(saveEnabled()).toBe(false);
  });

  // The bug this would catch: Save writing back to the hardcoded DECK_FILENAME
  // regardless of which sibling deck was actually opened (#226).
  test('saving after opening a non-default deck writes back to that same file', async () => {
    const folder = fakeFolder({
      'deck.md': '# Default deck',
      'deck-custom.md': '# Custom deck',
    });
    pickFolderMock.mockResolvedValueOnce(folder);
    render(<App />);

    menu('editor-open-folder');
    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: 'Choose deck file' }),
      ).not.toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: 'deck-custom.md' }));
    await waitFor(() => {
      expect(screen.getByText(/Opened deck-custom\.md/)).not.toBeNull();
    });

    makeAnEdit();
    menu('editor-save');

    await waitFor(() => {
      expect(screen.getByText(/Saved to deck-custom\.md/)).not.toBeNull();
    });
    expect(folder.files['deck-custom.md']).not.toBe('# Custom deck');
    const original = folder.files['deck.md'];
    expect(typeof original === 'string' ? original : '').toBe('# Default deck');
  });

  // Issues #145, #322: the menu bar always says whether there is anything to
  // save, and Save only does something when there is.
  describe('save state', () => {
    test('a freshly opened deck is saved, with Save disabled', async () => {
      render(<App />);
      expect(saveIndicator().textContent).toContain('Saved');

      await openFolder({ 'deck.md': '# Only deck' });

      expect(saveIndicator().textContent).toContain('Saved');
      expect(saveIndicator().dataset.saveState).toBe('clean');
      expect(saveEnabled()).toBe(false);
    });

    test('editing marks the deck unsaved and enables Save; saving marks it saved again', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });

      makeAnEdit();

      expect(saveIndicator().textContent).toContain('Unsaved changes');
      expect(saveEnabled()).toBe(true);

      menu('editor-save');

      await waitFor(() => {
        expect(saveIndicator().dataset.saveState).toBe('clean');
      });
      expect(saveEnabled()).toBe(false);
    });

    test('the window title carries the unsaved marker', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      expect(document.title).toBe('deck.md (folder) - emil.js editor');

      makeAnEdit();

      await waitFor(() => {
        expect(document.title).toBe('● deck.md (folder) - emil.js editor');
      });
    });

    test('a folder with no deck file yet counts as unsaved, so Save can create it', async () => {
      render(<App />);

      const folder = await openFolder({});

      expect(saveIndicator().dataset.saveState).toBe('dirty');
      expect(saveEnabled()).toBe(true);

      menu('editor-save');

      await waitFor(() => {
        expect(folder.files['deck.md']).toBeDefined();
      });
      expect(saveIndicator().dataset.saveState).toBe('clean');
    }, 20_000);

    test('a failed save keeps the deck unsaved and says why', async () => {
      render(<App />);
      const folder = await openFolder({ 'deck.md': '# Only deck' });
      folder.writeFile = async () => {
        throw new Error('disk full');
      };
      makeAnEdit();

      menu('editor-save');

      await waitFor(() => {
        expect(screen.getByText(/Save failed: disk full/)).not.toBeNull();
      });
      // The status text, the indicator and the native Save item's enabled flag
      // (pushed from an effect, after the 'saving' -> 'error' transition) land
      // in separate renders, so wait for them rather than read them at once.
      await waitFor(() => {
        expect(saveIndicator().dataset.saveState).toBe('error');
        expect(saveEnabled()).toBe(true);
      });
    });

    test('the native File > Save menu event saves, and File > Open Folder opens', async () => {
      render(<App />);
      const folder = await openFolder({ 'deck.md': '# Only deck' });
      makeAnEdit();

      menu('editor-save');

      await waitFor(() => {
        expect(saveIndicator().dataset.saveState).toBe('clean');
      });
      expect(folder.files['deck.md']).not.toBe('# Only deck');

      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': '# Another' }),
      );
      const pickedBefore = pickFolderMock.mock.calls.length;
      menu('editor-open-folder');
      await waitFor(
        () => {
          expect(pickFolderMock).toHaveBeenCalledTimes(pickedBefore + 1);
        },
        { timeout: 10_000 },
      );
    }, 20_000);
  });

  // Issue #114: zip export and import of a whole project.
  describe('Zip export and import', () => {
    const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

    test('Export zip is off until a folder is open', () => {
      render(<App />);

      expect(menuEnabled('editor-export-zip')).toBe(false);
    });

    test('Export zip writes the whole project into a zip under a folder named after it', async () => {
      render(<App />);
      await openFolder({
        'deck.md': '# Only deck',
        'assets/pic.png': 'png-bytes',
        'theme.css': 'body {}',
      });
      pickZipToSaveMock.mockResolvedValueOnce('/out/folder.zip');

      menu('editor-export-zip');

      await screen.findByText('Exported folder to /out/folder.zip');
      expect(writeBytesAtMock).toHaveBeenCalledTimes(1);
      const [path, bytes] = writeBytesAtMock.mock.calls[0]!;
      expect(path).toBe('/out/folder.zip');
      const entries = unzipSync(bytes);
      expect(Object.keys(entries).sort()).toEqual([
        'folder/assets/pic.png',
        'folder/deck.md',
        'folder/theme.css',
      ]);
      expect(text(entries['folder/deck.md']!)).toBe('# Only deck');
    });

    test('Export zip saves unsaved edits first, so they are in the zip', async () => {
      render(<App />);
      const folder = await openFolder({ 'deck.md': '# Only deck' });
      makeAnEdit();
      pickZipToSaveMock.mockResolvedValueOnce('/out/folder.zip');

      menu('editor-export-zip');

      await screen.findByText('Exported folder to /out/folder.zip');
      const entries = unzipSync(writeBytesAtMock.mock.calls[0]![1]);
      expect(text(entries['folder/deck.md']!)).not.toBe('# Only deck');
      expect(folder.files['deck.md']).not.toBe('# Only deck');
    });

    test('cancelling the export dialog writes nothing', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      pickZipToSaveMock.mockResolvedValueOnce(null);

      menu('editor-export-zip');

      await waitFor(() => expect(pickZipToSaveMock).toHaveBeenCalled());
      expect(writeBytesAtMock).not.toHaveBeenCalled();
    });

    test('Export PDF asks where to save, then renders straight to that file', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      pickPdfToSaveMock.mockResolvedValueOnce('/out/intro.pdf');

      menu('editor-export-pdf');

      await screen.findByText('Exported deck.pdf to /out/intro.pdf');
      expect(pickPdfToSaveMock).toHaveBeenCalledWith(
        'deck.pdf',
        '/fake/folder',
      );
      expect(invokeMock).toHaveBeenCalledWith('export_pdf', {
        deckPath: '/fake/folder/deck.md',
        outPath: '/out/intro.pdf',
      });
      expect(invokeMock).not.toHaveBeenCalledWith(
        'open_in_default_app',
        expect.anything(),
      );
    });

    test('Export PDF shows the error when the render fails', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      pickPdfToSaveMock.mockResolvedValueOnce('/out/intro.pdf');
      invokeMock.mockImplementation(async (command: string) => {
        if (command === 'export_pdf') throw 'PDF export needs Node.js';
        return undefined;
      });

      menu('editor-export-pdf');

      await screen.findByText('PDF export failed: PDF export needs Node.js');
    });

    test('cancelling the PDF save dialog renders nothing', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      pickPdfToSaveMock.mockResolvedValueOnce(null);

      menu('editor-export-pdf');

      await waitFor(() => expect(pickPdfToSaveMock).toHaveBeenCalled());
      expect(invokeMock).not.toHaveBeenCalledWith(
        'export_pdf',
        expect.anything(),
      );
    });

    test('Import zip unpacks into a new folder and opens the deck', async () => {
      render(<App />);
      pickZipToImportMock.mockResolvedValueOnce({
        name: 'talk.zip',
        bytes: zipSync({
          'talk/deck.md': strToU8('# From a zip'),
          'talk/assets/pic.png': strToU8('png-bytes'),
          '__MACOSX/talk/._deck.md': strToU8('junk'),
        }),
      });
      const target = fakeFolder({}, '/imported/talk');
      pickNewFolderMock.mockResolvedValueOnce(target);

      menu('editor-import-zip');

      await screen.findByText('Opened deck.md in /imported/talk');
      expect(Object.keys(target.files).sort()).toEqual([
        'assets/pic.png',
        'deck.md',
      ]);
      expect(pickNewFolderMock).toHaveBeenCalledWith('talk', undefined);
    });

    test('Import zip says what is wrong with a bad zip, before asking for a folder', async () => {
      render(<App />);
      pickZipToImportMock.mockResolvedValueOnce({
        name: 'bad.zip',
        bytes: zipSync({ 'theme.css': strToU8('body {}') }),
      });

      menu('editor-import-zip');

      await screen.findByText(/no deck/);
      expect(pickNewFolderMock).not.toHaveBeenCalled();
    });

    test('Import zip refuses a folder that already has files', async () => {
      render(<App />);
      pickZipToImportMock.mockResolvedValueOnce({
        name: 'talk.zip',
        bytes: zipSync({ 'deck.md': strToU8('# From a zip') }),
      });
      const target = fakeFolder({ 'notes.txt': 'mine' }, '/taken');
      pickNewFolderMock.mockResolvedValueOnce(target);

      menu('editor-import-zip');

      await screen.findByText(/already has files in it/);
      expect(Object.keys(target.files)).toEqual(['notes.txt']);
    });

    test('Import zip asks about unsaved changes first, and Cancel stops before any dialog', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      makeAnEdit();

      menu('editor-import-zip');

      const dialog = await screen.findByRole('dialog', {
        name: 'Unsaved changes',
      });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: 'Unsaved changes' }),
        ).toBeNull();
      });
      expect(pickZipToImportMock).not.toHaveBeenCalled();
    });
  });

  // Issues #167 and #353: the launch screen, recents and session restore. The
  // launch flow is off under `tauri dev` (`import.meta.env.DEV`), so these
  // tests switch that off to behave like a release build.
  describe('Launch screen, recents and session restore', () => {
    const THREE_SLIDES = '# One\n\n***\n\n# Two\n\n***\n\n# Three\n';
    const folders = new Map<string, ReturnType<typeof fakeFolder>>();
    const welcome = (): HTMLElement =>
      screen.getByRole('main', { name: 'Welcome' });
    const storedRecents = (): { path: string; file: string }[] =>
      (prefsStore.get('recents') as { path: string; file: string }[]) ?? [];

    beforeEach(() => {
      vi.stubEnv('DEV', false);
      folders.clear();
      adapterForPathMock.mockImplementation(
        (path: string) => folders.get(path) ?? fakeFolder({}, path),
      );
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    test('with nothing to restore, the launch screen replaces the demo deck, and Try the demo dismisses it', async () => {
      render(<App />);

      await within(welcome()).findByText('Decks you open will show up here.');
      fireEvent.click(
        within(welcome()).getByRole('button', { name: 'Try the demo' }),
      );

      expect(screen.queryByRole('main', { name: 'Welcome' })).toBeNull();
    });

    test('opening a folder from the launch screen dismisses it and records a recent', async () => {
      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': '# Only deck' }, '/talks/intro'),
      );
      render(<App />);
      await within(welcome()).findByText('Decks you open will show up here.');

      fireEvent.click(
        within(welcome()).getByRole('button', { name: 'Open folder' }),
      );

      await waitFor(() => {
        expect(screen.queryByRole('main', { name: 'Welcome' })).toBeNull();
      });
      await waitFor(() => {
        expect(storedRecents()).toMatchObject([
          { path: '/talks/intro', file: 'deck.md', label: 'intro' },
        ]);
      });
      expect(invokeMock).toHaveBeenCalledWith('set_choice_menu', {
        name: 'recent',
        items: [{ label: 'intro' }],
      });
    });

    test('recents are listed, a missing one is marked and cannot be opened, and Remove drops it', async () => {
      folders.set(
        '/talks/intro',
        fakeFolder({ 'deck.md': '# Intro' }, '/talks/intro'),
      );
      folders.set('/talks/gone', fakeFolder({}, '/talks/gone'));
      prefsStore.set('recents', [
        {
          kind: 'folder',
          path: '/talks/intro',
          file: 'deck.md',
          label: 'intro',
          lastOpened: 2,
        },
        {
          kind: 'folder',
          path: '/talks/gone',
          file: 'deck.md',
          label: 'gone',
          lastOpened: 1,
        },
      ]);
      render(<App />);

      const gone = await within(welcome()).findByText('gone (not found)');
      expect((gone.closest('button') as HTMLButtonElement).disabled).toBe(true);
      expect(within(welcome()).queryByText('intro (not found)')).toBeNull();

      fireEvent.click(
        within(welcome()).getByRole('button', {
          name: 'Remove gone from recents',
        }),
      );
      await waitFor(() => {
        expect(storedRecents().map((entry) => entry.path)).toEqual([
          '/talks/intro',
        ]);
      });

      fireEvent.click(within(welcome()).getByText('intro'));
      await screen.findByText('Opened deck.md in /talks/intro');
      await waitFor(() => {
        expect(screen.queryByRole('main', { name: 'Welcome' })).toBeNull();
      });
    });

    // Issue #354: a path the OS hands to the app opens through the same flow
    // as Open folder, whether it was waiting at launch or arrives later.
    describe('opening from the OS', () => {
      const handlerFor = (event: string): ((e: unknown) => void) => {
        const call = [...listenMock.mock.calls]
          .reverse()
          .find(([name]) => name === event);
        if (!call) throw new Error(`no listener registered for ${event}`);
        return call[1] as (e: unknown) => void;
      };

      test('a deck waiting at launch opens in place of the last session', async () => {
        const folder = fakeFolder({ 'talk.md': '# Talk' }, '/talks/intro');
        resolveOpenedPathMock.mockResolvedValue({
          adapter: folder,
          file: 'talk.md',
        });
        invokeMock.mockImplementation(async (command: string) =>
          command === 'take_pending_open' ? '/talks/intro/talk.md' : undefined,
        );
        folders.set(
          '/other',
          fakeFolder({ 'deck.md': '# Last session' }, '/other'),
        );
        prefsStore.set('session', {
          path: '/other',
          file: 'deck.md',
          index: 0,
          sidebar: 'slides',
        });

        render(<App />);

        await screen.findByText('Opened talk.md in /talks/intro');
        expect(resolveOpenedPathMock).toHaveBeenCalledWith(
          '/talks/intro/talk.md',
        );
        expect(screen.queryByText(/in \/other$/)).toBeNull();
        await waitFor(() => {
          expect(screen.queryByRole('main', { name: 'Welcome' })).toBeNull();
        });
      });

      test('a folder with several decks opens the chooser, even over the launch screen', async () => {
        resolveOpenedPathMock.mockResolvedValue({
          adapter: fakeFolder({ 'a.md': '# A', 'b.md': '# B' }, '/talks/many'),
          file: null,
        });
        render(<App />);
        await within(welcome()).findByText('Decks you open will show up here.');

        handlerFor('editor-open-path')({ payload: '/talks/many' });

        await screen.findByRole('dialog', { name: 'Choose deck file' });
      });

      test('something that is not a deck or folder is refused with a message', async () => {
        resolveOpenedPathMock.mockResolvedValue(null);
        render(<App />);
        await within(welcome()).findByText('Decks you open will show up here.');

        handlerFor('editor-open-path')({ payload: '/pics/cat.png' });

        await screen.findByText(/Cannot open \/pics\/cat\.png/);
        expect(screen.getByRole('main', { name: 'Welcome' })).not.toBeNull();
      });

      test('with unsaved changes it asks first, and Cancel keeps the open deck', async () => {
        pickFolderMock.mockResolvedValueOnce(
          fakeFolder({ 'deck.md': '# Open now' }, '/talks/intro'),
        );
        render(<App />);
        fireEvent.click(
          await within(welcome()).findByRole('button', { name: 'Open folder' }),
        );
        await screen.findByText('Opened deck.md in /talks/intro');
        await waitFor(() => {
          expect(screen.queryByRole('main', { name: 'Welcome' })).toBeNull();
        });
        makeAnEdit();
        resolveOpenedPathMock.mockResolvedValue({
          adapter: fakeFolder({ 'new.md': '# New' }, '/talks/new'),
          file: 'new.md',
        });

        handlerFor('editor-open-path')({ payload: '/talks/new/new.md' });

        const dialog = await screen.findByRole('dialog', {
          name: 'Unsaved changes',
        });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
        await waitFor(() => {
          expect(
            screen.queryByRole('dialog', { name: 'Unsaved changes' }),
          ).toBeNull();
        });
        expect(screen.queryByText(/Opened new\.md/)).toBeNull();
      });
    });

    test('the native File > Open Recent submenu is kept in sync, and its events open and clear recents', async () => {
      folders.set(
        '/talks/intro',
        fakeFolder({ 'deck.md': '# Intro' }, '/talks/intro'),
      );
      prefsStore.set('recents', [
        {
          kind: 'folder',
          path: '/talks/intro',
          file: 'deck.md',
          label: 'intro',
          lastOpened: 2,
        },
        {
          kind: 'folder',
          path: '/talks/intro',
          file: 'talk.md',
          label: 'intro',
          lastOpened: 1,
        },
      ]);
      render(<App />);
      await waitFor(() => {
        expect(choiceMenu('recent')).toEqual([
          { label: 'intro' },
          { label: 'intro / talk.md' },
        ]);
      });
      const handlerFor = (event: string): ((e: unknown) => void) => {
        const call = [...listenMock.mock.calls]
          .reverse()
          .find(([name]) => name === event);
        if (!call) throw new Error(`no listener registered for ${event}`);
        return call[1] as (e: unknown) => void;
      };

      handlerFor('editor-open-recent')({ payload: 0 });
      await screen.findByText('Opened deck.md in /talks/intro');

      menu('editor-clear-recents');
      // An empty list is how the shell is told to show "No Recent Decks".
      await waitFor(() => expect(choiceMenu('recent')).toEqual([]));
      expect(storedRecents()).toEqual([]);
    });

    test('Clear recents empties the list', async () => {
      prefsStore.set('recents', [
        {
          kind: 'folder',
          path: '/talks/intro',
          file: 'deck.md',
          label: 'intro',
          lastOpened: 2,
        },
      ]);
      render(<App />);

      fireEvent.click(
        await within(welcome()).findByRole('button', { name: 'Clear recents' }),
      );

      await within(welcome()).findByText('Decks you open will show up here.');
      await waitFor(() => expect(storedRecents()).toEqual([]));
    });

    test('the last session is reopened on launch: deck, sidebar tab, and no launch screen', async () => {
      folders.set(
        '/talks/intro',
        fakeFolder({ 'deck.md': THREE_SLIDES }, '/talks/intro'),
      );
      prefsStore.set('session', {
        path: '/talks/intro',
        file: 'deck.md',
        index: 2,
        sidebar: 'elements',
      });

      render(<App />);

      await screen.findByText('Opened deck.md in /talks/intro');
      await waitFor(() => {
        expect(screen.queryByRole('main', { name: 'Welcome' })).toBeNull();
      });
      expect(
        screen
          .getByRole('tab', { name: 'Elements' })
          .getAttribute('aria-selected'),
      ).toBe('true');
    });

    test('a session whose folder has gone falls back to the launch screen without an error', async () => {
      prefsStore.set('session', {
        path: '/talks/gone',
        file: 'deck.md',
        index: 0,
        sidebar: 'slides',
      });

      render(<App />);

      await within(welcome()).findByText('Decks you open will show up here.');
      expect(screen.queryByText(/Opened deck\.md/)).toBeNull();
    });

    test('where the user is gets remembered for the next launch', async () => {
      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': THREE_SLIDES }, '/talks/intro'),
      );
      render(<App />);
      fireEvent.click(
        await within(welcome()).findByRole('button', { name: 'Open folder' }),
      );
      await screen.findByText('Opened deck.md in /talks/intro');

      fireEvent.click(screen.getByRole('tab', { name: 'Elements' }));

      await waitFor(() => {
        expect(prefsStore.get('session')).toMatchObject({
          path: '/talks/intro',
          file: 'deck.md',
          sidebar: 'elements',
        });
      });
    });

    test('the dev scratch folder is never recorded', async () => {
      vi.stubGlobal('__DEV_DECK_FOLDER__', '/repo/.dev-deck');
      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': '# Scratch' }, '/repo/.dev-deck'),
      );
      render(<App />);
      fireEvent.click(
        await within(welcome()).findByRole('button', { name: 'Open folder' }),
      );
      await screen.findByText('Opened deck.md in /repo/.dev-deck');

      expect(storedRecents()).toEqual([]);
      expect(prefsStore.get('session')).toBeUndefined();
    });
  });

  // Issue #351: Save As, New deck and switching decks inside the open folder.
  describe('Save As, New deck and the deck switcher', () => {
    /** The File > Switch Deck submenu as last pushed to the shell. */
    const deckMenu = (): { files: string[]; current: string | undefined } => {
      const items = choiceMenu('decks');
      if (!items) throw new Error('the deck menu was never pushed');
      return {
        files: items.map((item) => item.label),
        current: items.find((item) => item.checked)?.label,
      };
    };

    test('Save as copies the whole project into a new folder and carries on there', async () => {
      render(<App />);
      const folder = await openFolder({
        'deck.md': '# Only deck',
        'assets/pic.png': 'png-bytes',
        'theme.css': 'body {}',
        '.emiljs/editor.json': '{}',
      });
      makeAnEdit();
      const target = fakeFolder({}, '/elsewhere/project');
      pickNewFolderMock.mockResolvedValueOnce(target);

      menu('editor-save-as');

      await waitFor(() => {
        expect(target.files['deck.md']).toBeDefined();
      });
      expect(Object.keys(target.files).sort()).toEqual([
        '.emiljs/editor.json',
        'assets/pic.png',
        'deck.md',
        'theme.css',
      ]);
      expect(
        new TextDecoder().decode(target.files['deck.md'] as Uint8Array),
      ).not.toBe('# Only deck');
      expect(saveIndicator().dataset.saveState).toBe('clean');
      // The original folder is untouched: Save As moves on rather than saving it.
      expect(folder.files['deck.md']).toBe('# Only deck');
      await screen.findByText(/to a new folder, \/elsewhere\/project/);
    });

    test('Save as works before any folder is open, and cancelling changes nothing', async () => {
      render(<App />);
      pickNewFolderMock.mockResolvedValueOnce(null);
      menu('editor-save-as');
      await waitFor(() => expect(pickNewFolderMock).toHaveBeenCalledTimes(1));
      expect(saveEnabled()).toBe(false);

      const target = fakeFolder({}, '/new/home');
      pickNewFolderMock.mockResolvedValueOnce(target);
      menu('editor-save-as');
      await waitFor(() => {
        expect(target.files['deck.md']).toBeDefined();
      });
      expect(saveIndicator().dataset.saveState).toBe('clean');
    });

    test('Save as refuses a folder that already has files', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      const target = fakeFolder({ 'notes.txt': 'mine' }, '/taken');
      pickNewFolderMock.mockResolvedValueOnce(target);

      menu('editor-save-as');

      await screen.findByText(/already has files in it/);
      expect(Object.keys(target.files)).toEqual(['notes.txt']);
    });

    test('New deck creates a blank deck in a new folder and adopts it', async () => {
      render(<App />);
      const target = fakeFolder({}, '/fresh');
      pickNewFolderMock.mockResolvedValueOnce(target);

      menu('editor-new-deck');

      await screen.findByText('Created deck.md in /fresh');
      expect(
        new TextDecoder().decode(target.files['deck.md'] as Uint8Array),
      ).toContain('# Untitled deck');
      expect(saveIndicator().dataset.saveState).toBe('clean');
    });

    test('New deck asks about unsaved edits before the save dialog opens', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });
      makeAnEdit();

      menu('editor-new-deck');

      await screen.findByRole('dialog', { name: 'Unsaved changes' });
      expect(pickNewFolderMock).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: 'Unsaved changes' }),
        ).toBeNull();
      });
      expect(pickNewFolderMock).not.toHaveBeenCalled();
    });

    test('the switcher lists sibling decks and opens the chosen one', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# First' });
      // One deck: nothing to switch between, so the submenu gets no entries
      // and shows its disabled "No Other Decks" placeholder.
      await waitFor(() => expect(deckMenu().files).toEqual([]));

      cleanup();
      render(<App />);
      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': '# First', 'talk.md': '# Second' }),
      );
      menu('editor-open-folder');
      fireEvent.click(await screen.findByRole('button', { name: 'deck.md' }));
      await screen.findByText(/^Opened deck.md in /);

      await waitFor(() => expect(deckMenu().files.length).toBe(2));
      menu('editor-switch-deck', deckMenu().files.indexOf('talk.md'));

      await screen.findByText(/^Opened talk.md in /);
      await waitFor(() => expect(deckMenu().current).toBe('talk.md'));
    });

    test('switching decks with unsaved edits asks first, and Cancel stays put', async () => {
      render(<App />);
      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': '# First', 'talk.md': '# Second' }),
      );
      menu('editor-open-folder');
      fireEvent.click(await screen.findByRole('button', { name: 'deck.md' }));
      await screen.findByText(/^Opened deck.md in /);
      await waitFor(() => expect(deckMenu().files.length).toBe(2));
      makeAnEdit();

      menu('editor-switch-deck', deckMenu().files.indexOf('talk.md'));
      await screen.findByRole('dialog', { name: 'Unsaved changes' });
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      await waitFor(() => {
        expect(
          screen.queryByRole('dialog', { name: 'Unsaved changes' }),
        ).toBeNull();
      });
      expect(deckMenu().current).toBe('deck.md');
      expect(saveIndicator().dataset.saveState).toBe('dirty');
    });
  });

  // Issue #145: autosave, remembered through the app prefs store.
  describe('autosave', () => {
    afterEach(() => {
      pickFolderMock.mockReset();
    });

    test('is on by default and saves after a pause in editing', async () => {
      prefsStore.clear();
      render(<App />);
      const folder = await openFolder({ 'deck.md': '# Only deck' });
      await waitFor(() => expect(autosaveChecked()).toBe(true));

      makeAnEdit();
      expect(saveIndicator().dataset.saveState).toBe('dirty');

      await waitFor(
        () => expect(saveIndicator().dataset.saveState).toBe('clean'),
        { timeout: 6000 },
      );
      expect(folder.files['deck.md']).not.toBe('# Only deck');
    }, 10_000);

    test('turning it off is remembered and stops saving by itself', async () => {
      prefsStore.clear();
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });

      menu('editor-autosave');

      await waitFor(() => expect(prefsStore.get('autosave')).toBe(false));
      expect(autosaveChecked()).toBe(false);
    });

    test('a stored off choice is respected on launch', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });

      expect(autosaveChecked()).toBe(false);
    });

    test('opening another folder saves pending changes instead of asking', async () => {
      render(<App />);
      const first = await openFolder({ 'deck.md': '# First' });
      menu('editor-autosave');
      makeAnEdit();
      const next = fakeFolder({ 'deck.md': '# Second' }, '/other/folder');
      pickFolderMock.mockResolvedValueOnce(next);

      menu('editor-open-folder');

      await waitFor(() => {
        expect(
          screen.getByText(/^Opened deck.md in \/other\/folder$/),
        ).not.toBeNull();
      });
      expect(
        screen.queryByRole('dialog', { name: 'Unsaved changes' }),
      ).toBeNull();
      expect(first.files['deck.md']).not.toBe('# First');
    });
  });

  // Issues #145, #242: a save never silently overwrites a file changed elsewhere.
  describe('file changed on disk', () => {
    const conflictDialog = () =>
      screen.queryByRole('dialog', { name: 'File changed on disk' });

    async function withConflict() {
      render(<App />);
      const folder = await openFolder({ 'deck.md': '# Original' });
      makeAnEdit();
      folder.files['deck.md'] = '# Changed by something else';
      menu('editor-save');
      await screen.findByRole('dialog', { name: 'File changed on disk' });
      return folder;
    }

    const choose = (name: string): void => {
      fireEvent.click(
        within(
          screen.getByRole('dialog', { name: 'File changed on disk' }),
        ).getByRole('button', { name }),
      );
    };

    test('Save stops with a dialog and writes nothing', async () => {
      const folder = await withConflict();

      expect(folder.files['deck.md']).toBe('# Changed by something else');
      expect(saveIndicator().dataset.saveState).toBe('conflict');
    });

    test('Cancel keeps the edits unsaved, and Save raises the dialog again', async () => {
      const folder = await withConflict();

      choose('Cancel');
      expect(conflictDialog()).toBeNull();
      expect(saveIndicator().dataset.saveState).toBe('conflict');
      expect(folder.files['deck.md']).toBe('# Changed by something else');

      menu('editor-save');
      expect(
        await screen.findByRole('dialog', { name: 'File changed on disk' }),
      ).not.toBeNull();
    });

    test('Overwrite replaces the file with the editor version', async () => {
      const folder = await withConflict();

      choose('Overwrite');

      await waitFor(() => expect(conflictDialog()).toBeNull());
      expect(folder.files['deck.md']).not.toBe('# Changed by something else');
      expect(saveIndicator().dataset.saveState).toBe('clean');
    });

    test('Reload from disk drops the edits and loads the other version', async () => {
      const folder = await withConflict();

      choose('Reload from disk');

      await waitFor(() => expect(conflictDialog()).toBeNull());
      expect(folder.files['deck.md']).toBe('# Changed by something else');
      expect(saveIndicator().dataset.saveState).toBe('clean');
    });

    test('Save as copy writes the editor version next to the file and leaves the original alone', async () => {
      const folder = await withConflict();

      choose('Save as copy');

      await waitFor(() => expect(folder.files['deck-copy.md']).toBeDefined());
      expect(folder.files['deck.md']).toBe('# Changed by something else');
      // Still unsaved against the changed original.
      expect(saveIndicator().dataset.saveState).toBe('conflict');
    });
  });

  // Issue #322: throwing away unsaved edits always asks first.
  describe('unsaved changes guard', () => {
    const promptDialog = () =>
      screen.queryByRole('dialog', { name: 'Unsaved changes' });

    /** The prompt's own Save button (the menu bar has one too, so a page-wide query is ambiguous). */
    const promptSaveButton = async (): Promise<HTMLElement> =>
      within(
        await screen.findByRole('dialog', { name: 'Unsaved changes' }),
      ).getByRole('button', { name: 'Save' });

    /** Start opening a second folder (at `/other/folder`) while the first has unsaved edits. */
    async function openSecondFolder(files: Record<string, string>) {
      const next = fakeFolder(files, '/other/folder');
      pickFolderMock.mockResolvedValueOnce(next);
      menu('editor-open-folder');
      return next;
    }

    async function withUnsavedEdits() {
      render(<App />);
      const first = await openFolder({ 'deck.md': '# First' });
      makeAnEdit();
      return first;
    }

    afterEach(() => {
      vi.unstubAllEnvs();
      // A cancelled prompt never opens the picker, leaving its queued
      // result behind for the next test to trip over.
      pickFolderMock.mockReset();
    });

    test('asks before the folder picker opens, not after', async () => {
      await withUnsavedEdits();
      const pickedBefore = pickFolderMock.mock.calls.length;
      await openSecondFolder({ 'deck.md': '# Second' });

      await screen.findByRole('dialog', { name: 'Unsaved changes' });
      expect(pickFolderMock).toHaveBeenCalledTimes(pickedBefore);

      fireEvent.click(screen.getByRole('button', { name: 'Don’t save' }));
      await waitFor(() => {
        expect(pickFolderMock).toHaveBeenCalledTimes(pickedBefore + 1);
      });
    });

    test('Cancel never opens the picker and keeps the current deck unsaved', async () => {
      await withUnsavedEdits();
      const pickedBefore = pickFolderMock.mock.calls.length;
      await openSecondFolder({ 'deck.md': '# Second' });

      await screen.findByRole('dialog', { name: 'Unsaved changes' });
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      await waitFor(() => expect(promptDialog()).toBeNull());
      expect(pickFolderMock).toHaveBeenCalledTimes(pickedBefore);
      expect(screen.queryByText(/\/other\/folder/)).toBeNull();
      expect(saveIndicator().dataset.saveState).toBe('dirty');
    });

    test("Don't save discards the edits and opens the other deck", async () => {
      const first = await withUnsavedEdits();
      await openSecondFolder({ 'deck.md': '# Second' });

      fireEvent.click(
        await screen.findByRole('button', { name: 'Don’t save' }),
      );

      await waitFor(() => {
        expect(
          screen.getByText('Opened deck.md in /other/folder'),
        ).not.toBeNull();
      });
      expect(first.files['deck.md']).toBe('# First');
      expect(saveIndicator().dataset.saveState).toBe('clean');
    });

    test('Save writes the edits to the first folder, then opens the other deck', async () => {
      const first = await withUnsavedEdits();
      await openSecondFolder({ 'deck.md': '# Second' });

      fireEvent.click(await promptSaveButton());

      await waitFor(() => {
        expect(
          screen.getByText('Opened deck.md in /other/folder'),
        ).not.toBeNull();
      });
      expect(first.files['deck.md']).not.toBe('# First');
      expect(first.files['deck.md']).toBeDefined();
    });

    test('a failed save stays on the current deck instead of discarding it', async () => {
      const first = await withUnsavedEdits();
      first.writeFile = async () => {
        throw new Error('disk full');
      };
      await openSecondFolder({ 'deck.md': '# Second' });

      fireEvent.click(await promptSaveButton());

      await waitFor(() => {
        expect(screen.getByText(/Save failed: disk full/)).not.toBeNull();
      });
      await waitFor(() => expect(promptDialog()).toBeNull());
      expect(screen.queryByText(/\/other\/folder/)).toBeNull();
      expect(saveIndicator().dataset.saveState).toBe('error');
    });

    test('asks once, up front, even when the chosen folder turns out to have no deck', async () => {
      await withUnsavedEdits();
      await openSecondFolder({});

      fireEvent.click(
        await screen.findByRole('button', { name: 'Don’t save' }),
      );

      await waitFor(() => {
        expect(
          screen.getByText(/^\/other\/folder has no deck\.md yet/),
        ).not.toBeNull();
      });
      expect(promptDialog()).toBeNull();
    });

    test('a multi-deck folder shows its chooser after the prompt, with no second prompt', async () => {
      await withUnsavedEdits();
      await openSecondFolder({
        'deck.md': '# Default deck',
        'deck-custom.md': '# Custom deck',
      });

      fireEvent.click(
        await screen.findByRole('button', { name: 'Don’t save' }),
      );
      await screen.findByRole('dialog', { name: 'Choose deck file' });
      fireEvent.click(screen.getByRole('button', { name: 'deck-custom.md' }));

      await waitFor(() => {
        expect(
          screen.getByText('Opened deck-custom.md in /other/folder'),
        ).not.toBeNull();
      });
      expect(promptDialog()).toBeNull();
    });

    // With no folder open there is nowhere to save, and opening a folder is
    // how an unsaved deck gets saved, so the picker must stay reachable.
    describe('with no folder open yet', () => {
      test('the picker opens without a prompt', async () => {
        render(<App />);
        makeAnEdit();
        const pickedBefore = pickFolderMock.mock.calls.length;

        await openSecondFolder({});

        await waitFor(() => {
          expect(pickFolderMock).toHaveBeenCalledTimes(pickedBefore + 1);
        });
        await waitFor(() => {
          expect(
            screen.getByText(/^\/other\/folder has no deck\.md yet/),
          ).not.toBeNull();
        });
        expect(promptDialog()).toBeNull();
      });

      test('a folder that has a deck asks after picking, since it would replace the edits', async () => {
        render(<App />);
        makeAnEdit();
        await openSecondFolder({ 'deck.md': '# Second' });

        await screen.findByRole('dialog', { name: 'Unsaved changes' });
        expect(
          screen.getByText(
            'Discard your changes before opening another folder?',
          ),
        ).not.toBeNull();
        fireEvent.click(
          screen.getByRole('button', { name: 'Discard changes' }),
        );

        await waitFor(() => {
          expect(
            screen.getByText('Opened deck.md in /other/folder'),
          ).not.toBeNull();
        });
      });
    });

    test('no prompt when there are no unsaved changes', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# First' });
      await openSecondFolder({ 'deck.md': '# Second' });

      await waitFor(() => {
        expect(
          screen.getByText('Opened deck.md in /other/folder'),
        ).not.toBeNull();
      });
      expect(promptDialog()).toBeNull();
    });

    describe('closing the window', () => {
      const registerCloseHandler = () => {
        appWindow.closeHandler = null;
        appWindow.onCloseRequested.mockReset();
        appWindow.destroy.mockClear();
        appWindow.onCloseRequested.mockImplementation(async (handler) => {
          appWindow.closeHandler = handler;
          return () => {};
        });
      };

      test('with the guard on, unsaved changes hold the close until you choose', async () => {
        vi.stubEnv('EMILJS_EDITOR_CLOSE_GUARD', '1');
        registerCloseHandler();
        await withUnsavedEdits();
        await waitFor(() => expect(appWindow.closeHandler).not.toBeNull());

        const event = { preventDefault: vi.fn() };
        let closing: unknown;
        act(() => {
          closing = appWindow.closeHandler?.(event);
        });
        expect(event.preventDefault).toHaveBeenCalled();
        await screen.findByRole('dialog', { name: 'Unsaved changes' });
        expect(
          screen.getByText('Save changes to deck.md before closing?'),
        ).not.toBeNull();
        expect(appWindow.destroy).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Don’t save' }));
        await closing;
        expect(appWindow.destroy).toHaveBeenCalled();
      });

      test('with the guard on, Cancel keeps the window open', async () => {
        vi.stubEnv('EMILJS_EDITOR_CLOSE_GUARD', '1');
        registerCloseHandler();
        await withUnsavedEdits();
        await waitFor(() => expect(appWindow.closeHandler).not.toBeNull());

        let closing: unknown;
        act(() => {
          closing = appWindow.closeHandler?.({ preventDefault: vi.fn() });
        });
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
        await closing;

        expect(appWindow.destroy).not.toHaveBeenCalled();
      });

      test('in a dev build the guard is off by default, so debugging never prompts', async () => {
        registerCloseHandler();
        await withUnsavedEdits();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(appWindow.onCloseRequested).not.toHaveBeenCalled();
      });
    });
  });

  // Issue #176: a "Check assets" scan surfaces both a broken reference and an
  // unreferenced file in the open folder in one dialog.
  test('Check assets reports missing and orphaned assets', async () => {
    pickFolderMock.mockResolvedValueOnce(
      fakeFolder({
        'deck.md': '![cat](images/cat.png)\n\n![bg](assets/bg.png)\n',
        'images/cat.png': 'cat-bytes',
        'images/unused.png': 'unused-bytes',
        // assets/bg.png deliberately absent
      }),
    );
    render(<App />);

    menu('editor-open-folder');
    await waitFor(() => {
      expect(screen.getByText(/Opened deck\.md/)).not.toBeNull();
    });

    menu('editor-check-assets');

    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: 'Asset check' }),
      ).not.toBeNull();
    });
    expect(screen.getByText('assets/bg.png')).not.toBeNull();
    expect(screen.getByText('images/unused.png')).not.toBeNull();
    expect(screen.queryByText('images/cat.png')).toBeNull();
  });

  // Issue #356: the asset check can delete unreferenced files, after a confirm.
  test('Check assets deletes orphaned files only after confirmation', async () => {
    const folder = fakeFolder({
      'deck.md': '![cat](images/cat.png)\n',
      'images/cat.png': 'cat-bytes',
      'images/unused.png': 'unused-bytes',
    });
    pickFolderMock.mockResolvedValueOnce(folder);
    render(<App />);
    menu('editor-open-folder');
    await waitFor(() => {
      expect(screen.getByText(/Opened deck\.md/)).not.toBeNull();
    });
    menu('editor-check-assets');
    await waitFor(() => {
      expect(screen.getByText('images/unused.png')).not.toBeNull();
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete unused files' }),
    );
    // Nothing is deleted until confirmed.
    expect(folder.files['images/unused.png']).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(folder.files['images/unused.png']).toBeDefined();

    fireEvent.click(
      screen.getByRole('button', { name: 'Delete unused files' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Delete 1 file' }));
    await waitFor(() => {
      expect(folder.files['images/unused.png']).toBeUndefined();
    });
    expect(folder.files['images/cat.png']).toBeDefined();
    expect(screen.queryByText('images/unused.png')).toBeNull();
  });

  // File > Check Overflow...: needs no folder, and lists nothing for a deck
  // whose slides fit (happy-dom does no layout, so nothing can overflow here;
  // the measuring itself is covered by the runtime's `overflow.test.ts`).
  test('Check overflow opens a docked pane and reports a deck that fits', async () => {
    render(<App />);

    menu('editor-check-overflow');

    // A column beside the canvas (like the source pane), not a popup.
    expect(
      screen.getByRole('region', { name: 'Overflow check' }),
    ).not.toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Overflow check' })).toBeNull();
    await waitFor(() => {
      expect(
        screen.getByText('No content runs past a slide edge.'),
      ).not.toBeNull();
    });

    // Recheck measures again, and Close takes the pane away.
    fireEvent.click(screen.getByRole('button', { name: 'Recheck' }));
    await waitFor(() => {
      expect(
        screen.getByText('No content runs past a slide edge.'),
      ).not.toBeNull();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Overflow check' })).toBeNull();
  });

  // Issue #134: present mode hides the editing chrome, leaving just the
  // deck; Escape (required since there's no menu bar left to click anything
  // from otherwise) is the only way back out.
  describe('present mode', () => {
    test('hides the editing chrome', () => {
      render(<App />);

      menu('editor-present');

      expect(
        screen.queryByRole('group', { name: 'Editor toolbar' }),
      ).toBeNull();
      expect(screen.queryByRole('slider', { name: 'Zoom level' })).toBeNull();
    });

    test('Escape exits present mode', () => {
      render(<App />);

      menu('editor-present');
      fireEvent.keyDown(window, { key: 'Escape' });

      expect(
        screen.getByRole('group', { name: 'Editor toolbar' }),
      ).not.toBeNull();
    });
  });

  // Issues #474, #165: the source pane docks beside the canvas with View Source
  // (Cmd/Ctrl+U), and the same shortcut, or Escape, closes it again.
  describe('source view', () => {
    const sourceDialog = (): HTMLElement | null =>
      screen.queryByRole('region', { name: 'Deck source' });

    test('View Source toggles the pane', () => {
      render(<App />);

      menu('editor-view-source');
      expect(sourceDialog()).not.toBeNull();

      menu('editor-view-source');
      expect(sourceDialog()).toBeNull();

      menu('editor-view-source');
      expect(sourceDialog()).not.toBeNull();
    });

    test('Escape closes the pane', () => {
      render(<App />);

      menu('editor-view-source');
      fireEvent.keyDown(document.body, { key: 'Escape' });

      expect(sourceDialog()).toBeNull();
    });

    test('other keys leave the pane open', () => {
      render(<App />);

      menu('editor-view-source');
      fireEvent.keyDown(document.body, { key: 'Enter' });

      expect(sourceDialog()).not.toBeNull();
    });

    test('the Escape that closes it does not reach the canvas, which would deselect the block', () => {
      render(<App />);
      const seen = vi.fn();
      window.addEventListener('keydown', seen);

      try {
        menu('editor-view-source');
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(seen).not.toHaveBeenCalled();

        // With the pane gone, Escape is the canvas's again.
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(seen).toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener('keydown', seen);
      }
    });

    test('the pane sits beside the canvas, which stays visible', () => {
      render(<App />);

      menu('editor-view-source');

      expect(
        screen.getByRole('textbox', { name: 'Deck source' }),
      ).not.toBeNull();
      expect(screen.getByRole('slider', { name: 'Zoom level' })).not.toBeNull();
    });
  });
});

// Issue #345: switching between the deck's slides and its template of layouts.
// The save and the file read go through the fake folder's async calls, which a
// loaded CI runner can stretch past waitFor's one second.
const WAIT_MS = 5000;

describe('template mode', () => {
  /** A file the fake folder holds, as text (writes store raw bytes). */
  const textOf = (file: Uint8Array | string | undefined): string =>
    typeof file === 'string'
      ? file
      : file
        ? new TextDecoder().decode(file)
        : '';
  const templateToggle = (): HTMLElement =>
    screen.getByRole('button', { name: 'Template' });

  test('the Template toggle needs an open folder', () => {
    render(<App />);

    expect((templateToggle() as HTMLButtonElement).disabled).toBe(true);
  });

  test('the first edit asks before creating the template, which is then unsaved until written', async () => {
    render(<App />);
    const folder = await openFolder({ 'deck.md': '# Only deck' });

    fireEvent.click(templateToggle());
    expect(
      screen.getByRole('dialog', { name: 'Create a template for this deck?' }),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Create template' }));

    expect(
      screen.getByText('Editing the layouts in deck.template.md'),
    ).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Title' })).not.toBeNull();
    expect(templateToggle().getAttribute('aria-pressed')).toBe('true');
    expect(folder.files['deck.template.md']).toBeUndefined();
    expect(saveIndicator().dataset.saveState).toBe('dirty');

    menu('editor-save');
    await waitFor(
      () => {
        expect(screen.getByText(/Saved to deck\.template\.md/)).not.toBeNull();
      },
      { timeout: WAIT_MS },
    );
    // The bundled skeleton keeps its original quoting (issue #350).
    expect(textOf(folder.files['deck.template.md'])).toMatch(
      /layout-name: "?Title"?$/m,
    );
    expect(folder.files['deck.md']).toBe('# Only deck');
  });

  test('a template created while the template file is still being read is not wiped when the read finishes', async () => {
    // Hold the read of `deck.template.md` open, as a slow disk would.
    const folder = fakeFolder({ 'deck.md': '# Only deck' });
    let release = (): void => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const readFile = folder.readFile.bind(folder);
    folder.readFile = async (path: string) => {
      if (path === 'deck.template.md') await held;
      return readFile(path);
    };
    pickFolderMock.mockResolvedValueOnce(folder);
    render(<App />);
    menu('editor-open-folder');
    await waitFor(
      () => {
        expect(screen.getByText(/^Opened deck\.md/)).not.toBeNull();
      },
      { timeout: WAIT_MS },
    );

    fireEvent.click(templateToggle());
    fireEvent.click(screen.getByRole('button', { name: 'Create template' }));
    await act(async () => {
      release();
      await held;
    });

    expect(
      screen.getByText('Editing the layouts in deck.template.md'),
    ).not.toBeNull();
    expect(saveIndicator().dataset.saveState).toBe('dirty');
    menu('editor-save');
    await waitFor(
      () => {
        expect(textOf(folder.files['deck.template.md'])).toMatch(
          /layout-name: "?Title"?$/m,
        );
      },
      { timeout: WAIT_MS },
    );
  });

  test('cancelling the create dialog stays on the slides and writes nothing', async () => {
    render(<App />);
    const folder = await openFolder({ 'deck.md': '# Only deck' });

    fireEvent.click(templateToggle());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText(/Editing the layouts in/)).toBeNull();
    expect(folder.files['deck.template.md']).toBeUndefined();
  });

  test('a renamed layout is what the Add layout picker offers after going back to the slides', async () => {
    render(<App />);
    const folder = await openFolder({ 'deck.md': '# Only deck' });
    fireEvent.click(templateToggle());
    fireEvent.click(screen.getByRole('button', { name: 'Create template' }));

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Content' }));
    const input = screen.getByLabelText('Layout name');
    fireEvent.change(input, { target: { value: 'Agenda' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    menu('editor-save');
    await waitFor(
      () => {
        expect(textOf(folder.files['deck.template.md'])).toContain(
          'layout-name: Agenda',
        );
      },
      { timeout: WAIT_MS },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back to slides' }));
    expect(screen.queryByText(/Editing the layouts in/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add layout' })).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    expect(screen.getByRole('gridcell', { name: 'Agenda' })).not.toBeNull();
    expect(screen.queryByRole('gridcell', { name: 'Content' })).toBeNull();
  });

  test('a deck that already has a template opens it without asking', async () => {
    render(<App />);
    await openFolder({
      'deck.md': '# Only deck',
      'deck.template.md':
        '---\n---\n\n---\nlayout-name: "Only one"\n---\n\n# Only\n',
    });

    await waitFor(
      () => {
        expect((templateToggle() as HTMLButtonElement).disabled).toBe(false);
      },
      { timeout: WAIT_MS },
    );
    fireEvent.click(templateToggle());

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: 'Only one' })).not.toBeNull();
  });

  test('the template is not offered as a deck to open', async () => {
    const folder = fakeFolder({
      'deck.md': '# Only deck',
      'deck.template.md': '---\n---\n\n---\nlayout-name: "A"\n---\n\n# A\n',
    });
    pickFolderMock.mockResolvedValueOnce(folder);
    render(<App />);

    menu('editor-open-folder');

    await waitFor(
      () => {
        expect(screen.getByText(/^Opened deck\.md/)).not.toBeNull();
      },
      { timeout: WAIT_MS },
    );
    expect(
      screen.queryByRole('dialog', { name: 'Choose deck file' }),
    ).toBeNull();
  });
});
