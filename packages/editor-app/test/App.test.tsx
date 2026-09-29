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

const { pickFolderMock } = vi.hoisted(() => ({ pickFolderMock: vi.fn() }));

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
  listen: vi.fn(async () => () => {}),
}));

const { App } = await import('../src/App.js');

/** A `StorageAdapter`-shaped stub for `pickFolder` to resolve to in tests. */
function fakeFolder(files: Record<string, string>) {
  return {
    root: '/fake/folder',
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
      return new TextEncoder().encode(text);
    },
    async writeFile() {
      // Not exercised by these tests.
    },
  };
}

afterEach(cleanup);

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
});
