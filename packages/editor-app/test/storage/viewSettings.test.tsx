/**
 * The canvas view toggles' storage (issues #147, #170): app preferences are
 * the default, and an open folder's `.emiljs/editor.json` overrides them.
 */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import {
  EDITOR_CONFIG_FILENAME,
  loadEditorConfig,
  updateEditorConfig,
} from '../../src/storage/editorConfig.js';
import {
  DEFAULT_VIEW_SETTINGS,
  parseViewSettings,
  useViewSettings,
} from '../../src/storage/viewSettings.js';
import { useGuides } from '../../src/storage/guides.js';
import { MemoryStorageAdapter } from './memoryAdapter.js';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const folderWith = (config: object): MemoryStorageAdapter =>
  new MemoryStorageAdapter({
    [EDITOR_CONFIG_FILENAME]: JSON.stringify(config),
  });

describe('parseViewSettings', () => {
  test('keeps valid fields', () => {
    expect(
      parseViewSettings({
        rulers: true,
        grid: true,
        snapToGrid: false,
        guides: false,
        smartGuides: false,
        gridStep: 40,
      }),
    ).toEqual({
      rulers: true,
      grid: true,
      snapToGrid: false,
      guides: false,
      smartGuides: false,
      gridStep: 40,
    });
  });

  test('leaves out anything malformed and keeps the rest', () => {
    expect(
      parseViewSettings({
        rulers: 'yes',
        grid: true,
        gridStep: -5,
        guides: 1,
        extra: true,
      }),
    ).toEqual({ grid: true });
    expect(parseViewSettings({ gridStep: Number.NaN })).toEqual({});
    expect(parseViewSettings({ gridStep: 0 })).toEqual({});
  });

  test('anything that is not an object is no settings', () => {
    expect(parseViewSettings(undefined)).toEqual({});
    expect(parseViewSettings(null)).toEqual({});
    expect(parseViewSettings([true])).toEqual({});
    expect(parseViewSettings('rulers')).toEqual({});
  });
});

describe('useViewSettings without a folder', () => {
  test('starts at the defaults: everything off except guides and smart guides', () => {
    const { result } = renderHook(() => useViewSettings(null));
    expect(result.current[0]).toEqual(DEFAULT_VIEW_SETTINGS);
    expect(result.current[0]).toMatchObject({
      rulers: false,
      grid: false,
      snapToGrid: false,
      guides: true,
      smartGuides: true,
      gridStep: 80,
    });
  });

  test('a change is kept in the app preferences, so it survives a remount', async () => {
    const first = renderHook(() => useViewSettings(null));
    act(() => first.result.current[1]({ rulers: true, gridStep: 40 }));
    expect(first.result.current[0]).toMatchObject({
      rulers: true,
      gridStep: 40,
    });
    first.unmount();

    const second = renderHook(() => useViewSettings(null));
    await waitFor(() =>
      expect(second.result.current[0]).toMatchObject({
        rulers: true,
        gridStep: 40,
      }),
    );
  });
});

describe('useViewSettings with a folder', () => {
  test("loads the folder's saved settings over the app preferences", async () => {
    localStorage.setItem('emiljs-editor:view-grid', JSON.stringify(false));
    const adapter = folderWith({ view: { grid: true, gridStep: 160 } });
    const { result } = renderHook(() => useViewSettings(adapter));
    await waitFor(() =>
      expect(result.current[0]).toMatchObject({ grid: true, gridStep: 160 }),
    );
  });

  test('a field the folder never set keeps following the app preference', async () => {
    localStorage.setItem('emiljs-editor:view-rulers', JSON.stringify(true));
    const adapter = folderWith({ view: { grid: true } });
    const { result } = renderHook(() => useViewSettings(adapter));
    await waitFor(() => expect(result.current[0].grid).toBe(true));
    expect(result.current[0].rulers).toBe(true);
  });

  test('a change is saved to editor.json, keeping its other keys and fields', async () => {
    const adapter = folderWith({
      activeFile: 'deck.md',
      view: { gridStep: 40 },
    });
    const { result } = renderHook(() => useViewSettings(adapter));
    await waitFor(() => expect(result.current[0].gridStep).toBe(40));
    act(() => result.current[1]({ rulers: true }));
    expect(result.current[0].rulers).toBe(true);
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        activeFile: 'deck.md',
        view: { gridStep: 40, rulers: true },
      }),
    );
  });

  test('a folder change is not written to the app preferences', async () => {
    const adapter = new MemoryStorageAdapter();
    const { result } = renderHook(() => useViewSettings(adapter));
    act(() => result.current[1]({ rulers: true }));
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        view: { rulers: true },
      }),
    );
    expect(localStorage.getItem('emiljs-editor:view-rulers')).toBeNull();
  });

  test('a change made before the saved settings finish loading is kept', async () => {
    const adapter = folderWith({ view: { rulers: true, grid: true } });
    const { result } = renderHook(() => useViewSettings(adapter));
    act(() => result.current[1]({ rulers: false }));
    await waitFor(() => expect(result.current[0].grid).toBe(true));
    expect(result.current[0].rulers).toBe(false);
  });

  test('opening another folder swaps in that folder’s settings', async () => {
    const a = folderWith({ view: { grid: true } });
    const b = new MemoryStorageAdapter();
    const { result, rerender } = renderHook(
      ({ adapter }) => useViewSettings(adapter),
      { initialProps: { adapter: a } },
    );
    await waitFor(() => expect(result.current[0].grid).toBe(true));
    rerender({ adapter: b });
    await waitFor(() => expect(result.current[0].grid).toBe(false));
  });
});

describe('writes to the same editor.json do not lose each other', () => {
  test('view settings and guides changed together are both saved', async () => {
    const adapter = new MemoryStorageAdapter();
    const view = renderHook(() => useViewSettings(adapter));
    const guides = renderHook(() => useGuides(adapter));
    act(() => {
      view.result.current[1]({ grid: true });
      guides.result.current[1]([{ axis: 'x', at: 640 }]);
      view.result.current[1]({ gridStep: 40 });
    });
    await waitFor(async () =>
      expect(await loadEditorConfig(adapter)).toEqual({
        view: { grid: true, gridStep: 40 },
        guides: [{ axis: 'x', at: 640 }],
      }),
    );
  });
});

describe('updateEditorConfig', () => {
  test('saves what the update returns', async () => {
    const adapter = folderWith({ a: 1 });
    await updateEditorConfig(adapter, (c) => ({ ...c, b: 2 }));
    expect(await loadEditorConfig(adapter)).toEqual({ a: 1, b: 2 });
  });

  test('returning null leaves the folder untouched, without creating the file', async () => {
    const adapter = new MemoryStorageAdapter();
    await updateEditorConfig(adapter, () => null);
    expect(await adapter.listFiles()).toEqual([]);
  });

  test('runs updates to one folder in order', async () => {
    const adapter = new MemoryStorageAdapter();
    await Promise.all([
      updateEditorConfig(adapter, (c) => ({ ...c, n: 1 })),
      updateEditorConfig(adapter, (c) => ({ ...c, n: (c.n as number) + 1 })),
      updateEditorConfig(adapter, (c) => ({ ...c, n: (c.n as number) + 1 })),
    ]);
    expect(await loadEditorConfig(adapter)).toEqual({ n: 3 });
  });

  test('a throwing update does not block the next one', async () => {
    const adapter = new MemoryStorageAdapter();
    await updateEditorConfig(adapter, () => {
      throw new Error('boom');
    });
    await updateEditorConfig(adapter, () => ({ ok: true }));
    expect(await loadEditorConfig(adapter)).toEqual({ ok: true });
  });
});
