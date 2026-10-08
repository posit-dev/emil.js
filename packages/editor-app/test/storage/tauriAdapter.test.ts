/**
 * `TauriStorageAdapter`, `pickFolder`, and `pickBackgroundImage` (issue #136)
 * had zero test coverage before this file: every other adapter-facing test
 * in this suite (`deckFolder.test.ts`, the drop/paste tests in
 * `EditorCanvas.test.tsx`) goes through `MemoryStorageAdapter` instead,
 * since `TauriStorageAdapter`'s own methods and `pickBackgroundImage` call
 * `@tauri-apps/plugin-fs`/`@tauri-apps/plugin-dialog`/`@tauri-apps/api/path`
 * directly, which need a real Tauri IPC bridge to run (see
 * `resolveFolderImages.test.ts`'s doc comment for the same constraint) --
 * so those are mocked here to exercise the copy/uniquify logic for real,
 * closing the gap identified alongside issues #151/#163's own test coverage.
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  isTauriRuntime,
  pickBackgroundImage,
  pickFolder,
  pickSaveLocation,
  TauriStorageAdapter,
} from '../../src/storage/tauriAdapter.js';

const {
  openMock,
  saveMock,
  readDirMock,
  readFileMock,
  writeFileMock,
  mkdirMock,
  renameMock,
  removeMock,
  joinMock,
} = vi.hoisted(() => ({
  openMock: vi.fn(),
  saveMock: vi.fn(),
  readDirMock: vi.fn(),
  readFileMock: vi.fn(),
  writeFileMock: vi.fn(),
  mkdirMock: vi.fn(),
  renameMock: vi.fn(async () => {}),
  removeMock: vi.fn(async () => {}),
  joinMock: vi.fn(async (...parts: string[]) => parts.join('/')),
}));

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: openMock,
  save: saveMock,
}));
vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: readDirMock,
  readFile: readFileMock,
  writeFile: writeFileMock,
  mkdir: mkdirMock,
  rename: renameMock,
  remove: removeMock,
}));
vi.mock('@tauri-apps/api/path', () => ({
  join: joinMock,
  basename: vi.fn(async (path: string) => path.split('/').pop()!),
  dirname: vi.fn(async (path: string) =>
    path.split('/').slice(0, -1).join('/'),
  ),
  normalize: vi.fn(async (path: string) => path),
  sep: vi.fn(async () => '/'),
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe('isTauriRuntime', () => {
  test('is false outside the Tauri desktop shell', () => {
    expect(isTauriRuntime()).toBe(false);
  });

  test('is true once __TAURI_INTERNALS__ is present on window', () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    try {
      expect(isTauriRuntime()).toBe(true);
    } finally {
      delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    }
  });
});

describe('TauriStorageAdapter', () => {
  test('listFiles walks readDir recursively into relative, sorted paths', async () => {
    readDirMock.mockImplementation(async (dir: string) => {
      if (dir === '/deck') {
        return [
          { name: 'z.md', isDirectory: false },
          { name: 'assets', isDirectory: true },
        ];
      }
      if (dir === '/deck/assets') {
        return [{ name: 'a.png', isDirectory: false }];
      }
      return [];
    });

    const adapter = new TauriStorageAdapter('/deck');
    const files = await adapter.listFiles();

    expect(files).toEqual(['assets/a.png', 'z.md']);
  });

  // Issue #226's picker needs sibling `.md` files without paying the cost
  // (and risk) of `listFiles`'s full recursive walk into a picked folder's
  // `node_modules`/`dist`/etc.
  test('listTopLevelFiles reads only the root directory, not subdirectories', async () => {
    readDirMock.mockImplementation(async (dir: string) => {
      if (dir === '/deck') {
        return [
          { name: 'deck.md', isDirectory: false },
          { name: 'deck-custom.md', isDirectory: false },
          { name: 'node_modules', isDirectory: true },
        ];
      }
      throw new Error(`unexpected readDir(${dir})`);
    });

    const adapter = new TauriStorageAdapter('/deck');
    const files = await adapter.listTopLevelFiles();

    expect(files).toEqual(['deck-custom.md', 'deck.md']);
    expect(readDirMock).toHaveBeenCalledTimes(1);
  });

  test('readFile/writeFile join the path against the adapter root', async () => {
    readFileMock.mockResolvedValue(new Uint8Array([1, 2, 3]));
    const adapter = new TauriStorageAdapter('/deck');

    const data = await adapter.readFile('photo.png');
    await adapter.writeFile('photo.png', data);

    expect(readFileMock).toHaveBeenCalledWith('/deck/photo.png');
    expect(writeFileMock).toHaveBeenCalledWith(
      '/deck/photo.png.emiljs-tmp',
      data,
    );
    expect(renameMock).toHaveBeenCalledWith(
      '/deck/photo.png.emiljs-tmp',
      '/deck/photo.png',
    );
  });

  // The editor-config sidecar (issue #229) is the first file written under a
  // subdirectory; writeFile has to create it first since the fs plugin won't.
  test('writeFile creates the destination directory before writing to a nested path', async () => {
    const adapter = new TauriStorageAdapter('/deck');

    await adapter.writeFile('.emiljs/editor.json', new Uint8Array([1]));

    expect(mkdirMock).toHaveBeenCalledWith('/deck/.emiljs', {
      recursive: true,
    });
    expect(writeFileMock).toHaveBeenCalledWith(
      '/deck/.emiljs/editor.json.emiljs-tmp',
      new Uint8Array([1]),
    );
  });

  // A crash mid-write must never leave a truncated target: the bytes go to a
  // temp file first and only a rename replaces the real one.
  test('writeFile never writes the target path directly', async () => {
    const adapter = new TauriStorageAdapter('/deck');

    await adapter.writeFile('deck.md', new Uint8Array([1]));

    const written = writeFileMock.mock.calls.map((call) => call[0]);
    expect(written).not.toContain('/deck/deck.md');
    expect(renameMock).toHaveBeenCalledTimes(1);
  });

  test('a failed write cleans up its temp file and rethrows, leaving the target alone', async () => {
    writeFileMock.mockRejectedValueOnce(new Error('disk full'));
    const adapter = new TauriStorageAdapter('/deck');

    await expect(
      adapter.writeFile('deck.md', new Uint8Array([1])),
    ).rejects.toThrow('disk full');

    expect(renameMock).not.toHaveBeenCalled();
    expect(removeMock).toHaveBeenCalledWith('/deck/deck.md.emiljs-tmp');
  });

  test('a failed rename also cleans up the temp file', async () => {
    renameMock.mockRejectedValueOnce(new Error('permission denied'));
    removeMock.mockRejectedValueOnce(new Error('already gone'));
    const adapter = new TauriStorageAdapter('/deck');

    await expect(
      adapter.writeFile('deck.md', new Uint8Array([1])),
    ).rejects.toThrow('permission denied');

    expect(removeMock).toHaveBeenCalledWith('/deck/deck.md.emiljs-tmp');
  });
});

describe('pickFolder', () => {
  test('returns an adapter rooted at the picked directory', async () => {
    openMock.mockResolvedValue('/Users/demo/MyDeck');

    const adapter = await pickFolder();

    expect(adapter?.root).toBe('/Users/demo/MyDeck');
  });

  test('returns null when the dialog is cancelled', async () => {
    openMock.mockResolvedValue(null);

    expect(await pickFolder()).toBeNull();
  });
});

describe('pickSaveLocation', () => {
  test('splits the chosen path into a folder adapter and a file name', async () => {
    saveMock.mockResolvedValue('/Users/demo/Talks/intro.md');

    const target = await pickSaveLocation('deck.md', '/Users/demo/Old');

    expect(target?.adapter.root).toBe('/Users/demo/Talks');
    expect(target?.fileName).toBe('intro.md');
    expect(saveMock).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: '/Users/demo/Old/deck.md' }),
    );
  });

  test('appends .md when the name has no extension', async () => {
    saveMock.mockResolvedValue('/Users/demo/Talks/intro');

    expect((await pickSaveLocation('deck.md'))?.fileName).toBe('intro.md');
  });

  test('is null when the dialog is cancelled', async () => {
    saveMock.mockResolvedValue(null);

    expect(await pickSaveLocation('deck.md')).toBeNull();
  });
});

describe('pickBackgroundImage', () => {
  test('resolves to the existing relative path when the picked file is already inside the folder', async () => {
    openMock.mockResolvedValue('/deck/assets/bg.png');
    const adapter = new TauriStorageAdapter('/deck');

    const result = await pickBackgroundImage(adapter);

    expect(result).toBe('assets/bg.png');
    expect(readFileMock).not.toHaveBeenCalled();
    expect(writeFileMock).not.toHaveBeenCalled();
  });

  test('copies a file from outside the folder into assets/, uniquifying on a name collision', async () => {
    openMock.mockResolvedValue('/Users/demo/Desktop/bg.png');
    readDirMock.mockImplementation(async (dir: string) => {
      if (dir === '/deck') return [{ name: 'assets', isDirectory: true }];
      if (dir === '/deck/assets')
        return [{ name: 'bg.png', isDirectory: false }];
      return [];
    });
    readFileMock.mockResolvedValue(new Uint8Array([9, 9, 9]));
    const adapter = new TauriStorageAdapter('/deck');

    const result = await pickBackgroundImage(adapter);

    expect(result).toBe('assets/bg-1.png');
    expect(readFileMock).toHaveBeenCalledWith('/Users/demo/Desktop/bg.png');
    expect(writeFileMock).toHaveBeenCalledWith(
      '/deck/assets/bg-1.png.emiljs-tmp',
      new Uint8Array([9, 9, 9]),
    );
  });

  test('returns null when the dialog is cancelled', async () => {
    openMock.mockResolvedValue(null);
    const adapter = new TauriStorageAdapter('/deck');

    expect(await pickBackgroundImage(adapter)).toBeNull();
  });
});
