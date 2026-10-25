/**
 * Custom guides' storage (issue #170): they live under `guides` in the
 * folder's `.emiljs/editor.json`, alongside whatever else is there.
 */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import {
  EDITOR_CONFIG_FILENAME,
  loadEditorConfig,
} from '../../src/storage/editorConfig.js';
import {
  parseGuides,
  useGuides,
  withGuides,
} from '../../src/storage/guides.js';
import { MemoryStorageAdapter } from './memoryAdapter.js';

afterEach(cleanup);

describe('parseGuides', () => {
  test('keeps well-formed guides', () => {
    expect(
      parseGuides([
        { axis: 'x', at: 640 },
        { axis: 'y', at: 100.5 },
      ]),
    ).toEqual([
      { axis: 'x', at: 640 },
      { axis: 'y', at: 100.5 },
    ]);
  });

  test('drops anything malformed and keeps the rest', () => {
    expect(
      parseGuides([
        { axis: 'z', at: 1 },
        { axis: 'x', at: '5' },
        { axis: 'x', at: Number.NaN },
        { axis: 'x' },
        null,
        'x',
        { axis: 'y', at: 7, extra: true },
      ]),
    ).toEqual([{ axis: 'y', at: 7 }]);
  });

  test('anything that is not an array is no guides', () => {
    expect(parseGuides(undefined)).toEqual([]);
    expect(parseGuides({ axis: 'x', at: 1 })).toEqual([]);
  });
});

describe('withGuides', () => {
  test('sets the key and keeps the rest of the config', () => {
    expect(
      withGuides({ activeFile: 'deck.md' }, [{ axis: 'x', at: 5 }]),
    ).toEqual({ activeFile: 'deck.md', guides: [{ axis: 'x', at: 5 }] });
  });

  test('removes the key when there are no guides', () => {
    expect(
      withGuides({ activeFile: 'deck.md', guides: [{ axis: 'x', at: 5 }] }, []),
    ).toEqual({ activeFile: 'deck.md' });
  });
});

describe('useGuides', () => {
  test('starts with none and without an adapter just holds them in memory', () => {
    const { result } = renderHook(() => useGuides(null));
    expect(result.current[0]).toEqual([]);
    act(() => result.current[1]([{ axis: 'x', at: 10 }]));
    expect(result.current[0]).toEqual([{ axis: 'x', at: 10 }]);
  });

  test("loads the folder's saved guides", async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({
        guides: [{ axis: 'y', at: 360 }],
      }),
    });
    const { result } = renderHook(() => useGuides(adapter));
    await waitFor(() =>
      expect(result.current[0]).toEqual([{ axis: 'y', at: 360 }]),
    );
  });

  test('saves a change to editor.json and keeps its other keys', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({ activeFile: 'deck.md' }),
    });
    const { result } = renderHook(() => useGuides(adapter));
    act(() => result.current[1]([{ axis: 'x', at: 640 }]));
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        activeFile: 'deck.md',
        guides: [{ axis: 'x', at: 640 }],
      }),
    );
  });

  test('clearing removes the key', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({
        activeFile: 'deck.md',
        guides: [{ axis: 'x', at: 640 }],
      }),
    });
    const { result } = renderHook(() => useGuides(adapter));
    await waitFor(() => expect(result.current[0]).toHaveLength(1));
    act(() => result.current[1]([]));
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        activeFile: 'deck.md',
      }),
    );
  });

  test('does not create editor.json just to record no guides', async () => {
    const adapter = new MemoryStorageAdapter();
    const { result } = renderHook(() => useGuides(adapter));
    act(() => result.current[1]([]));
    await act(async () => {
      await Promise.resolve();
    });
    expect(await adapter.listFiles()).toEqual([]);
  });

  test('a change made before the saved guides finish loading wins', async () => {
    const adapter = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({
        guides: [{ axis: 'y', at: 360 }],
      }),
    });
    const { result } = renderHook(() => useGuides(adapter));
    act(() => result.current[1]([{ axis: 'x', at: 1 }]));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current[0]).toEqual([{ axis: 'x', at: 1 }]);
  });

  test('opening another folder swaps in that folder’s guides', async () => {
    const a = new MemoryStorageAdapter({
      [EDITOR_CONFIG_FILENAME]: JSON.stringify({
        guides: [{ axis: 'x', at: 100 }],
      }),
    });
    const b = new MemoryStorageAdapter();
    const { result, rerender } = renderHook(
      ({ adapter }) => useGuides(adapter),
      { initialProps: { adapter: a } },
    );
    await waitFor(() => expect(result.current[0]).toHaveLength(1));
    rerender({ adapter: b });
    await waitFor(() => expect(result.current[0]).toEqual([]));
  });
});
