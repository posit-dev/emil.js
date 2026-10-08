/**
 * A regression test for a real bug caught only by running the assembled app
 * in an actual browser (not unit tests, which render each editor component
 * pre-wrapped in its own `<Deck>`): components that call `useEmilDeck()`
 * throw "useEmilDeck must be used within a <Deck>" if rendered outside
 * `<Deck>`, and the whole app renders blank. This test exercises the full
 * `<App>` tree the way a browser actually would.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';

const { pickFolderMock, listenMock } = vi.hoisted(() => ({
  pickFolderMock: vi.fn(),
  listenMock: vi.fn(async (_event: string, _handler: () => void) => () => {}),
}));

vi.mock('../src/storage/tauriAdapter.js', () => ({
  isTauriRuntime: () => true,
  pickFolder: pickFolderMock,
  pickBackgroundImage: vi.fn(),
  TauriStorageAdapter: class {},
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
  getCurrentWindow: () => ({ setFullscreen: vi.fn(async () => {}) }),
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
  invoke: vi.fn(async () => {}),
}));

const { App } = await import('../src/App.js');

/**
 * A `StorageAdapter`-shaped stub for `pickFolder` to resolve to in tests.
 * `writeFile` mutates `files` in place so a test can assert what got written
 * (and, just as importantly, what didn't).
 */
function fakeFolder(files: Record<string, Uint8Array | string>) {
  return {
    root: '/fake/folder',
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
    async writeFile(path: string, data: Uint8Array) {
      files[path] = data;
    },
  };
}

afterEach(cleanup);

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
  fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));
  await waitFor(() => {
    expect(
      screen.getByText(/^Opened .* in \/fake\/folder$|^\/fake\/folder has no /),
    ).not.toBeNull();
  });
  return folder;
}

const saveButton = (): HTMLButtonElement =>
  screen.getByRole('button', { name: 'Save' });
const saveIndicator = (): HTMLElement =>
  screen
    .getAllByRole('status')
    .find((el) => el.hasAttribute('data-save-state')) as HTMLElement;

describe('App', () => {
  test('renders without throwing, with the slide nav reachable', () => {
    render(<App />);

    expect(screen.getByText('emil.js editor')).not.toBeNull();
    expect(screen.getByText('Next slide')).not.toBeNull();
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

  // A folder with a single deck.md opens directly, matching the app's
  // pre-#226 behaviour.
  test('opening a folder with a single deck loads it without a prompt', async () => {
    pickFolderMock.mockResolvedValueOnce(
      fakeFolder({ 'deck.md': '# Only deck' }),
    );
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));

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

      fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));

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

    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));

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

    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));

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

    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));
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
    expect(
      (screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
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

    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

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
      expect(saveButton().disabled).toBe(true);
    });

    test('editing marks the deck unsaved and enables Save; saving marks it saved again', async () => {
      render(<App />);
      await openFolder({ 'deck.md': '# Only deck' });

      makeAnEdit();

      expect(saveIndicator().textContent).toContain('Unsaved changes');
      expect(saveButton().disabled).toBe(false);

      fireEvent.click(saveButton());

      await waitFor(() => {
        expect(saveIndicator().dataset.saveState).toBe('clean');
      });
      expect(saveButton().disabled).toBe(true);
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
      expect(saveButton().disabled).toBe(false);

      fireEvent.click(saveButton());

      await waitFor(() => {
        expect(folder.files['deck.md']).toBeDefined();
      });
      expect(saveIndicator().dataset.saveState).toBe('clean');
    });

    test('a failed save keeps the deck unsaved and says why', async () => {
      render(<App />);
      const folder = await openFolder({ 'deck.md': '# Only deck' });
      folder.writeFile = async () => {
        throw new Error('disk full');
      };
      makeAnEdit();

      fireEvent.click(saveButton());

      await waitFor(() => {
        expect(screen.getByText(/Save failed: disk full/)).not.toBeNull();
      });
      expect(saveIndicator().dataset.saveState).toBe('error');
      expect(saveButton().disabled).toBe(false);
    });

    test('the native File > Save menu event saves, and File > Open Folder opens', async () => {
      render(<App />);
      const folder = await openFolder({ 'deck.md': '# Only deck' });
      makeAnEdit();
      const handlerFor = (event: string): (() => void) => {
        // Earlier tests' (unmounted) Apps registered theirs too: take the latest.
        const call = [...listenMock.mock.calls]
          .reverse()
          .find(([name]) => name === event);
        if (!call) throw new Error(`no listener registered for ${event}`);
        return call[1];
      };

      handlerFor('editor-save')();

      await waitFor(() => {
        expect(saveIndicator().dataset.saveState).toBe('clean');
      });
      expect(folder.files['deck.md']).not.toBe('# Only deck');

      pickFolderMock.mockResolvedValueOnce(
        fakeFolder({ 'deck.md': '# Another' }),
      );
      const pickedBefore = pickFolderMock.mock.calls.length;
      handlerFor('editor-open-folder')();
      await waitFor(() => {
        expect(pickFolderMock).toHaveBeenCalledTimes(pickedBefore + 1);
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

    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));
    await waitFor(() => {
      expect(screen.getByText(/Opened deck\.md/)).not.toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Check assets' }));

    await waitFor(() => {
      expect(
        screen.getByRole('dialog', { name: 'Asset check' }),
      ).not.toBeNull();
    });
    expect(screen.getByText('assets/bg.png')).not.toBeNull();
    expect(screen.getByText('images/unused.png')).not.toBeNull();
    expect(screen.queryByText('images/cat.png')).toBeNull();
  });

  // Issue #134: present mode hides the editing chrome, leaving just the
  // deck; Escape (required since there's no menu bar left to click anything
  // from otherwise) is the only way back out.
  describe('present mode', () => {
    test('hides the editing chrome', () => {
      render(<App />);

      fireEvent.click(screen.getByRole('button', { name: 'Present' }));

      expect(screen.queryByText('emil.js editor')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Next slide' })).toBeNull();
    });

    test('Escape exits present mode', () => {
      render(<App />);

      fireEvent.click(screen.getByRole('button', { name: 'Present' }));
      fireEvent.keyDown(window, { key: 'Escape' });

      expect(screen.getByText('emil.js editor')).not.toBeNull();
    });
  });
});
