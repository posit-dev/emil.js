/**
 * Issue #145: dirty tracking and the save pipeline, exercised against the
 * in-memory adapter (the hook only needs the `StorageAdapter` interface).
 */
import { act, renderHook } from '@testing-library/react';
import { parse, serialize } from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { useDocumentPersistence } from '../src/useDocumentPersistence.js';
import type { StorageAdapter } from '../src/storage/adapter.js';
import { MemoryStorageAdapter } from './storage/memoryAdapter.js';

const decode = (data: Uint8Array): string => new TextDecoder().decode(data);

interface Props {
  deck: Deck;
  adapter: StorageAdapter | null;
  fileName?: string;
}

function setup(initial: Props) {
  return renderHook(
    ({ deck, adapter, fileName = 'deck.md' }: Props) =>
      useDocumentPersistence({
        deck,
        source: serialize(deck),
        adapter,
        fileName,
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
    const adapter = new MemoryStorageAdapter();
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
    const adapter = new MemoryStorageAdapter();
    let failNext = true;
    const flaky: StorageAdapter = {
      listFiles: () => adapter.listFiles(),
      listTopLevelFiles: () => adapter.listTopLevelFiles(),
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
    const adapter = new MemoryStorageAdapter();
    let release: () => void = () => {};
    const slow: StorageAdapter = {
      listFiles: () => adapter.listFiles(),
      listTopLevelFiles: () => adapter.listTopLevelFiles(),
      readFile: (path) => adapter.readFile(path),
      writeFile: async (path, data) => {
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
    const adapter = new MemoryStorageAdapter();
    let writes = 0;
    const counting: StorageAdapter = {
      listFiles: () => adapter.listFiles(),
      listTopLevelFiles: () => adapter.listTopLevelFiles(),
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
