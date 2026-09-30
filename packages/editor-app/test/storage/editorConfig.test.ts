/**
 * The editor-config sidecar (issue #229): a per-folder JSON file for
 * editor-only UI state, read/written alongside `deck.md` but never mixed
 * into it. Uses `MemoryStorageAdapter` for the same reason as
 * `deckFolder.test.ts` -- no real Tauri IPC bridge in a headless test run.
 */
import { describe, expect, test } from 'vitest';
import {
  EDITOR_CONFIG_FILENAME,
  loadEditorConfig,
  saveEditorConfig,
} from '../../src/storage/editorConfig.js';
import { MemoryStorageAdapter } from './memoryAdapter.js';

describe('loadEditorConfig', () => {
  test('returns {} when the folder has no sidecar file yet', async () => {
    const adapter = new MemoryStorageAdapter();

    expect(await loadEditorConfig(adapter)).toEqual({});
  });

  test('returns {} when the sidecar file is not valid JSON', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: 'not json',
    });

    expect(await loadEditorConfig(adapter)).toEqual({});
  });

  test('returns {} when the sidecar file holds a JSON value that is not an object', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: '[1, 2, 3]',
    });

    expect(await loadEditorConfig(adapter)).toEqual({});
  });

  test('parses an existing sidecar file', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: '{"hiddenElementIds": ["a", "b"]}',
    });

    expect(await loadEditorConfig(adapter)).toEqual({
      hiddenElementIds: ['a', 'b'],
    });
  });
});

describe('saveEditorConfig', () => {
  test('writes the sidecar file such that loading it back round-trips', async () => {
    const adapter = new MemoryStorageAdapter();
    const config = { activeFile: 'deck-custom.md' };

    await saveEditorConfig(adapter, config);

    expect(await loadEditorConfig(adapter)).toEqual(config);
  });

  test('writes to EDITOR_CONFIG_FILENAME, not deck.md or anything else in the folder root', async () => {
    const adapter = new MemoryStorageAdapter();

    await saveEditorConfig(adapter, { panelLayout: 'wide' });

    const text = new TextDecoder().decode(
      await adapter.readFile(EDITOR_CONFIG_FILENAME),
    );
    expect(JSON.parse(text)).toEqual({ panelLayout: 'wide' });
  });
});
