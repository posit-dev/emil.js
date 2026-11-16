/**
 * Issue #145: dirty tracking and the save pipeline, exercised against the
 * in-memory adapter (the hook only needs the `StorageAdapter` interface).
 */
import { act, renderHook } from '@testing-library/react';
import { parse, serialize } from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  AUTOSAVE_IDLE_MS,
  AUTOSAVE_MAX_WAIT_MS,
  useDocumentPersistence,
} from '../src/useDocumentPersistence.js';
import type { StorageAdapter } from '../src/storage/adapter.js';
import { MemoryStorageAdapter } from './storage/memoryAdapter.js';

const decode = (data: Uint8Array): string => new TextDecoder().decode(data);

interface Props {
  deck: Deck;
  adapter: StorageAdapter | null;
  fileName?: string;
  autosave?: boolean;
  autosavePaused?: boolean;
  onConflict?: () => void;
  onAutosaveError?: (message: string) => void;
}

function setup(initial: Props) {
  return renderHook(
    ({ deck, fileName = 'deck.md', ...rest }: Props) =>
      useDocumentPersistence({
        deck,
        source: serialize(deck),
        fileName,
        ...rest,
      }),
    { initialProps: initial },
  );
}

describe('useDocumentPersistence', () => {
  test('a freshly opened deck is clean', () => {
    const { result } = setup({ deck: parse('# One'), adapter: null });

    expect(result.current.isDirty).toBe(false);
    expect(result.current.saveState).toBe('clean');
  });

  test('editing makes it dirty, and undoing back to the saved source makes it clean again', () => {
    const original = parse('# One');
    const { result, rerender } = setup({ deck: original, adapter: null });

    rerender({ deck: parse('# Two'), adapter: null });
    expect(result.current.saveState).toBe('dirty');

    rerender({ deck: parse('# One'), adapter: null });
    expect(result.current.saveState).toBe('clean');
  });

  test('save writes the serialized deck to the current file and goes clean', async () => {
    const adapter = new MemoryStorageAdapter({
      'custom.md': serialize(parse('# One')),
    });
    const edited = parse('# Edited');
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter,
      fileName: 'custom.md',
    });
    rerender({ deck: edited, adapter, fileName: 'custom.md' });

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });

    expect(outcome).toEqual({ status: 'saved' });
    expect(decode(await adapter.readFile('custom.md'))).toBe(serialize(edited));
    expect(result.current.saveState).toBe('clean');
  });

  test('saving a clean deck writes nothing', async () => {
    const adapter = new MemoryStorageAdapter();
    const { result } = setup({ deck: parse('# One'), adapter });

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });

    expect(outcome).toEqual({ status: 'unchanged' });
    expect(await adapter.listFiles()).toEqual([]);
  });

  test('save without a folder reports there is nowhere to write', async () => {
    const { result, rerender } = setup({ deck: parse('# One'), adapter: null });
    rerender({ deck: parse('# Two'), adapter: null });

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });

    expect(outcome).toEqual({ status: 'no-folder' });
    expect(result.current.saveState).toBe('dirty');
  });

  test('a file that does not exist yet (markSaved(null)) is dirty even when unedited', async () => {
    const adapter = new MemoryStorageAdapter();
    const { result } = setup({ deck: parse('# One'), adapter });

    act(() => result.current.markSaved(null));
    expect(result.current.saveState).toBe('dirty');

    await act(async () => {
      await result.current.save();
    });
    expect(decode(await adapter.readFile('deck.md'))).toBe(
      serialize(parse('# One')),
    );
    expect(result.current.saveState).toBe('clean');
  });

  test('a failed write keeps the deck dirty, reports the error, and a retry can succeed', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    let failNext = true;
    const flaky: StorageAdapter = {
      listFiles: () => adapter.listFiles(),
      label: adapter.label,
      resolveUrl: (path) => adapter.resolveUrl(path),
      listTopLevelFiles: () => adapter.listTopLevelFiles(),
      deleteFile: (path) => adapter.deleteFile(path),
      readFile: (path) => adapter.readFile(path),
      writeFile: async (path, data) => {
        if (failNext) throw new Error('disk full');
        await adapter.writeFile(path, data);
      },
    };
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter: flaky,
    });
    rerender({ deck: parse('# Two'), adapter: flaky });

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });
    expect(outcome).toEqual({ status: 'error', message: 'disk full' });
    expect(result.current.saveState).toBe('error');

    failNext = false;
    await act(async () => {
      outcome = await result.current.save();
    });
    expect(outcome).toEqual({ status: 'saved' });
    expect(result.current.saveState).toBe('clean');
  });

  test('an edit made while a write is in flight stays dirty afterwards', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    let release: () => void = () => {};
    let writing = false;
    const slow: StorageAdapter = {
      listFiles: () => adapter.listFiles(),
      label: adapter.label,
      resolveUrl: (path) => adapter.resolveUrl(path),
      listTopLevelFiles: () => adapter.listTopLevelFiles(),
      deleteFile: (path) => adapter.deleteFile(path),
      readFile: (path) => adapter.readFile(path),
      writeFile: async (path, data) => {
        writing = true;
        await new Promise<void>((resolve) => (release = resolve));
        await adapter.writeFile(path, data);
      },
    };
    const { result, rerender } = setup({ deck: parse('# One'), adapter: slow });
    rerender({ deck: parse('# Two'), adapter: slow });

    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.save();
    });
    expect(result.current.saveState).toBe('saving');

    // The conflict check reads the file first, so the write starts a tick later.
    await vi.waitFor(() => expect(writing).toBe(true));
    rerender({ deck: parse('# Three'), adapter: slow });
    await act(async () => {
      release();
      await pending;
    });

    expect(decode(await adapter.readFile('deck.md'))).toBe(
      serialize(parse('# Two')),
    );
    expect(result.current.saveState).toBe('dirty');
  });

  test('concurrent saves share one write', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    let writes = 0;
    const counting: StorageAdapter = {
      listFiles: () => adapter.listFiles(),
      label: adapter.label,
      resolveUrl: (path) => adapter.resolveUrl(path),
      listTopLevelFiles: () => adapter.listTopLevelFiles(),
      deleteFile: (path) => adapter.deleteFile(path),
      readFile: (path) => adapter.readFile(path),
      writeFile: async (path, data) => {
        writes += 1;
        await adapter.writeFile(path, data);
      },
    };
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter: counting,
    });
    rerender({ deck: parse('# Two'), adapter: counting });

    await act(async () => {
      await Promise.all([result.current.save(), result.current.save()]);
    });

    expect(writes).toBe(1);
  });
});

describe('useDocumentPersistence conflict check', () => {
  const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

  test('a file changed on disk since it was read is not overwritten', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    const onConflict = vi.fn();
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter,
      onConflict,
    });
    await adapter.writeFile('deck.md', encode('# Changed elsewhere'));
    rerender({ deck: parse('# Mine'), adapter, onConflict });

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });

    expect(outcome).toEqual({ status: 'conflict' });
    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe('conflict');
    expect(decode(await adapter.readFile('deck.md'))).toBe(
      '# Changed elsewhere',
    );
  });

  test('overwrite writes anyway and clears the conflict', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    const { result, rerender } = setup({ deck: parse('# One'), adapter });
    await adapter.writeFile('deck.md', encode('# Changed elsewhere'));
    rerender({ deck: parse('# Mine'), adapter });
    await act(async () => {
      await result.current.save();
    });

    let outcome;
    await act(async () => {
      outcome = await result.current.save({ overwrite: true });
    });

    expect(outcome).toEqual({ status: 'saved' });
    expect(decode(await adapter.readFile('deck.md'))).toBe(
      serialize(parse('# Mine')),
    );
    expect(result.current.saveState).toBe('clean');
  });

  test('notifyConflict: false still reports the conflict but does not call onConflict', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    const onConflict = vi.fn();
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter,
      onConflict,
    });
    await adapter.writeFile('deck.md', encode('# Changed elsewhere'));
    rerender({ deck: parse('# Mine'), adapter, onConflict });

    let outcome;
    await act(async () => {
      outcome = await result.current.save({ notifyConflict: false });
    });

    expect(outcome).toEqual({ status: 'conflict' });
    expect(onConflict).not.toHaveBeenCalled();
  });

  test('the baseline is the raw file text, so a file the editor would format differently is not a conflict', async () => {
    const raw = '# One\n\n\n\nextra blank lines the serializer drops\n';
    const adapter = new MemoryStorageAdapter({ 'deck.md': raw });
    const { result, rerender } = setup({ deck: parse(raw), adapter });
    act(() => result.current.markSaved(serialize(parse(raw)), raw));
    rerender({ deck: parse('# Mine'), adapter });

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });

    expect(outcome).toEqual({ status: 'saved' });
  });

  test('a file deleted since it was read is a conflict', async () => {
    const adapter = new MemoryStorageAdapter();
    const { result, rerender } = setup({ deck: parse('# One'), adapter });
    // The editor believes deck.md holds '# One'; it is not there at all.
    rerender({ deck: parse('# Mine'), adapter });

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });

    expect(outcome).toEqual({ status: 'conflict' });
  });

  test('a file that appeared since the editor adopted an empty folder is a conflict', async () => {
    const adapter = new MemoryStorageAdapter();
    const { result } = setup({ deck: parse('# One'), adapter });
    act(() => result.current.markSaved(null));
    await adapter.writeFile('deck.md', encode('# Someone else made this'));

    let outcome;
    await act(async () => {
      outcome = await result.current.save();
    });

    expect(outcome).toEqual({ status: 'conflict' });
    expect(decode(await adapter.readFile('deck.md'))).toBe(
      '# Someone else made this',
    );
  });

  test('markSaved (reloading from disk) clears the conflict', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    const { result, rerender } = setup({ deck: parse('# One'), adapter });
    await adapter.writeFile('deck.md', encode('# Changed elsewhere'));
    rerender({ deck: parse('# Mine'), adapter });
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.saveState).toBe('conflict');

    rerender({ deck: parse('# Changed elsewhere'), adapter });
    act(() =>
      result.current.markSaved(
        serialize(parse('# Changed elsewhere')),
        '# Changed elsewhere',
      ),
    );

    expect(result.current.saveState).toBe('clean');
  });
});

describe('useDocumentPersistence autosave', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A seeded adapter whose writes are counted (and optionally failing). */
  function counted(options: { failWrites?: () => boolean } = {}) {
    const inner = new MemoryStorageAdapter({
      'deck.md': serialize(parse('# One')),
    });
    const stats = { writes: 0, attempts: 0 };
    const adapter: StorageAdapter = {
      listFiles: () => inner.listFiles(),
      label: inner.label,
      resolveUrl: (path) => inner.resolveUrl(path),
      listTopLevelFiles: () => inner.listTopLevelFiles(),
      deleteFile: (path) => inner.deleteFile(path),
      readFile: (path) => inner.readFile(path),
      writeFile: async (path, data) => {
        stats.attempts += 1;
        if (options.failWrites?.()) throw new Error('disk full');
        stats.writes += 1;
        await inner.writeFile(path, data);
      },
    };
    return { adapter, inner, stats };
  }

  async function advance(ms: number): Promise<void> {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  }

  test('saves after the idle delay, not before', async () => {
    vi.useFakeTimers();
    const { adapter, stats } = counted();
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter,
      autosave: true,
    });
    rerender({ deck: parse('# Two'), adapter, autosave: true });

    await advance(AUTOSAVE_IDLE_MS - 1);
    expect(stats.writes).toBe(0);
    expect(result.current.saveState).toBe('dirty');

    await advance(1);
    expect(stats.writes).toBe(1);
    expect(result.current.saveState).toBe('clean');
  });

  test('each edit restarts the idle delay', async () => {
    vi.useFakeTimers();
    const { adapter, stats } = counted();
    const { rerender } = setup({
      deck: parse('# One'),
      adapter,
      autosave: true,
    });
    rerender({ deck: parse('# Two'), adapter, autosave: true });
    await advance(AUTOSAVE_IDLE_MS - 500);
    rerender({ deck: parse('# Three'), adapter, autosave: true });
    await advance(AUTOSAVE_IDLE_MS - 500);
    expect(stats.writes).toBe(0);

    await advance(500);
    expect(stats.writes).toBe(1);
  });

  test('continuous typing is still saved once the max wait is reached', async () => {
    vi.useFakeTimers();
    const { adapter, stats } = counted();
    const { rerender } = setup({
      deck: parse('# One'),
      adapter,
      autosave: true,
    });
    let n = 0;
    // An edit every second never leaves a 2s gap.
    for (let t = 0; t < AUTOSAVE_MAX_WAIT_MS + 1000; t += 1000) {
      n += 1;
      rerender({ deck: parse('# Edit ' + n), adapter, autosave: true });
      await advance(1000);
    }

    expect(stats.writes).toBeGreaterThanOrEqual(1);
  });

  test('does nothing when autosave is off', async () => {
    vi.useFakeTimers();
    const { adapter, stats } = counted();
    const { result, rerender } = setup({ deck: parse('# One'), adapter });
    rerender({ deck: parse('# Two'), adapter });

    await advance(AUTOSAVE_MAX_WAIT_MS * 2);

    expect(stats.writes).toBe(0);
    expect(result.current.saveState).toBe('dirty');
  });

  test('waits while paused, then saves once resumed', async () => {
    vi.useFakeTimers();
    const { adapter, stats } = counted();
    const { rerender } = setup({
      deck: parse('# One'),
      adapter,
      autosave: true,
      autosavePaused: true,
    });
    rerender({
      deck: parse('# Two'),
      adapter,
      autosave: true,
      autosavePaused: true,
    });
    await advance(AUTOSAVE_MAX_WAIT_MS * 2);
    expect(stats.writes).toBe(0);

    rerender({
      deck: parse('# Two'),
      adapter,
      autosave: true,
      autosavePaused: false,
    });
    await advance(AUTOSAVE_IDLE_MS);
    expect(stats.writes).toBe(1);
  });

  test('never writes without a folder', async () => {
    vi.useFakeTimers();
    const { rerender } = setup({
      deck: parse('# One'),
      adapter: null,
      autosave: true,
    });
    rerender({ deck: parse('# Two'), adapter: null, autosave: true });

    await advance(AUTOSAVE_MAX_WAIT_MS * 2);
    // Nothing to assert on a store that does not exist: the point is that it
    // neither throws nor leaves a pending timer behind.
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a conflict raises the prompt once and pauses autosave until it is resolved', async () => {
    vi.useFakeTimers();
    const { adapter, inner, stats } = counted();
    const onConflict = vi.fn();
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter,
      autosave: true,
      onConflict,
    });
    await inner.writeFile('deck.md', new TextEncoder().encode('# Elsewhere'));
    rerender({ deck: parse('# Two'), adapter, autosave: true, onConflict });
    await advance(AUTOSAVE_IDLE_MS);
    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe('conflict');

    rerender({ deck: parse('# Three'), adapter, autosave: true, onConflict });
    await advance(AUTOSAVE_MAX_WAIT_MS * 2);

    expect(onConflict).toHaveBeenCalledTimes(1);
    expect(stats.writes).toBe(0);
    expect(decode(await inner.readFile('deck.md'))).toBe('# Elsewhere');
  });

  test('a failed autosave is reported once and retried with a growing delay', async () => {
    vi.useFakeTimers();
    let failing = true;
    const { adapter, stats } = counted({ failWrites: () => failing });
    const onAutosaveError = vi.fn();
    const { result, rerender } = setup({
      deck: parse('# One'),
      adapter,
      autosave: true,
      onAutosaveError,
    });
    rerender({
      deck: parse('# Two'),
      adapter,
      autosave: true,
      onAutosaveError,
    });

    await advance(AUTOSAVE_IDLE_MS);
    expect(stats.attempts).toBe(1);
    expect(result.current.saveState).toBe('error');
    expect(onAutosaveError).toHaveBeenCalledWith('disk full');

    // Backed off: not retried after another idle delay...
    await advance(AUTOSAVE_IDLE_MS);
    expect(stats.attempts).toBe(1);
    // ...but retried after the doubled one, without a second error report.
    await advance(AUTOSAVE_IDLE_MS * 2);
    expect(stats.attempts).toBe(2);
    expect(onAutosaveError).toHaveBeenCalledTimes(1);

    failing = false;
    await advance(AUTOSAVE_IDLE_MS * 8);
    expect(stats.writes).toBe(1);
    expect(result.current.saveState).toBe('clean');
  });

  test('losing window focus saves right away', async () => {
    vi.useFakeTimers();
    const { adapter, stats } = counted();
    const { rerender } = setup({
      deck: parse('# One'),
      adapter,
      autosave: true,
    });
    rerender({ deck: parse('# Two'), adapter, autosave: true });

    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(stats.writes).toBe(1);
  });

  test('losing window focus does not save when autosave is off', async () => {
    vi.useFakeTimers();
    const { adapter, stats } = counted();
    const { rerender } = setup({ deck: parse('# One'), adapter });
    rerender({ deck: parse('# Two'), adapter });

    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(stats.writes).toBe(0);
  });
});
