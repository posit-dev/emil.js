import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { renderMarkdown } from '@emiljs/core';
import {
  extensionsKey,
  relativeDeckPath,
  useDeckExtensions,
} from '../src/deckExtensions.js';

const DOT = '```dot\ndigraph { a -> b }\n```\n';

describe('extensionsKey', () => {
  test('is stable across equal frontmatter, and ignores the built-ins and disabled entries', () => {
    const a = extensionsKey({ extensions: ['graphviz', 'shiki', 'katex'] });
    expect(extensionsKey({ extensions: ['graphviz'] })).toBe(a);
    expect(
      extensionsKey({
        extensions: ['graphviz', { name: 'shiki', options: {} }],
      }),
    ).toBe(a);
    expect(
      extensionsKey({
        extensions: ['graphviz', { name: 'x', enabled: false }],
      }),
    ).toBe(a);
    expect(extensionsKey({})).not.toBe(a);
  });

  test('options change the key', () => {
    expect(
      extensionsKey({
        extensions: [{ name: 'graphviz', options: { engine: 'circo' } }],
      }),
    ).not.toBe(extensionsKey({ extensions: ['graphviz'] }));
  });
});

describe('useDeckExtensions', () => {
  test('a deck that lists nothing loads nothing', () => {
    const { result } = renderHook(() => useDeckExtensions({}));
    expect(result.current).toEqual({ registry: undefined, epoch: 0 });
  });

  test('loads graphviz on demand, and the registry renders a dot fence', async () => {
    const { result } = renderHook(() =>
      useDeckExtensions({ extensions: ['graphviz'] }),
    );
    await waitFor(() => expect(result.current.epoch).toBe(1));
    const registry = result.current.registry!;
    const html = renderMarkdown(
      DOT,
      false,
      null,
      undefined,
      undefined,
      registry,
    );
    expect(html).toContain('<figure class="ext-graphviz-figure"');
    expect(html).toContain('role="img"');
  });

  test('passes the entry options through', async () => {
    const { result } = renderHook(() =>
      useDeckExtensions({
        extensions: [{ name: 'graphviz', options: { engine: 'circo' } }],
      }),
    );
    await waitFor(() => expect(result.current.epoch).toBe(1));
    const html = renderMarkdown(
      DOT,
      false,
      null,
      undefined,
      undefined,
      result.current.registry!,
    );
    expect(html).toContain('data-ext-graphviz="circo"');
  });

  test('an entry that cannot be found is reported once and not loaded; removing graphviz clears the registry', async () => {
    const onMessage = vi.fn();
    const files = {
      root: '/deck',
      readFile: () => Promise.reject(new Error('ENOENT')),
    };
    const { result, rerender } = renderHook(
      ({ list }) => useDeckExtensions({ extensions: list }, onMessage, files),
      { initialProps: { list: ['graphviz', './local.js'] as string[] } },
    );
    await waitFor(() => expect(result.current.epoch).toBe(1));
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage.mock.calls[0]![0]).toContain('./local.js');
    rerender({ list: ['graphviz', './local.js'] });
    expect(onMessage).toHaveBeenCalledTimes(1);
    rerender({ list: [] });
    await waitFor(() => expect(result.current.registry).toBeUndefined());
    expect(result.current.epoch).toBe(2);
  });

  test('loads a local folder extension from emiljs-extensions/ through the adapter', async () => {
    const enc = new TextEncoder();
    const tree: Record<string, string> = {
      'emiljs-extensions/hello/index.js':
        'export default { name: "hello", apiVersion: 1 };',
      'emiljs-extensions/hello/style.css': '.x{color:red}',
    };
    const files = {
      root: '/deck',
      readFile: (p: string) =>
        p in tree
          ? Promise.resolve(enc.encode(tree[p]!))
          : Promise.reject(new Error('ENOENT')),
    };
    const onMessage = vi.fn();
    const { result } = renderHook(() =>
      useDeckExtensions({ extensions: ['hello'] }, onMessage, files),
    );
    await waitFor(() => expect(result.current.epoch).toBe(1));
    expect(onMessage).not.toHaveBeenCalled();
    expect(result.current.registry?.report.map((e) => e.name)).toContain(
      'hello',
    );
  });

  test('a local name with no folder open is reported', async () => {
    const onMessage = vi.fn();
    renderHook(() => useDeckExtensions({ extensions: ['hello'] }, onMessage));
    await waitFor(() => expect(onMessage).toHaveBeenCalledTimes(1));
    expect(onMessage.mock.calls[0]![0]).toContain('hello');
  });

  test('validates the extensions key and the options against each extension schema', async () => {
    const onMessage = vi.fn();
    renderHook(() =>
      useDeckExtensions(
        { extensions: [{ name: 'graphviz', options: { engine: 'bogus' } }] },
        onMessage,
      ),
    );
    await waitFor(() => expect(onMessage).toHaveBeenCalledTimes(1));
    expect(onMessage.mock.calls[0]![0]).toContain('extensions/0');
  });

  test('a malformed entry is reported even when nothing loads', async () => {
    const onMessage = vi.fn();
    renderHook(() =>
      useDeckExtensions({ extensions: [42] } as never, onMessage),
    );
    await waitFor(() => expect(onMessage).toHaveBeenCalledTimes(1));
    expect(onMessage.mock.calls[0]![0]).toContain('extensions');
  });

  test('reports through the latest onMessage, not the one from the first render', async () => {
    const first = vi.fn();
    const latest = vi.fn();
    const { rerender } = renderHook(
      ({ list, cb }) => useDeckExtensions({ extensions: list }, cb),
      { initialProps: { list: [] as string[], cb: first } },
    );
    rerender({ list: ['./local.js'], cb: latest });
    await waitFor(() => expect(latest).toHaveBeenCalledTimes(1));
    expect(first).not.toHaveBeenCalled();
  });
});

describe('relativeDeckPath', () => {
  test('normalizes ./ paths and refuses ones that leave the folder', () => {
    expect(relativeDeckPath('./a/b.js')).toBe('a/b.js');
    expect(relativeDeckPath('./a/../b.js')).toBe('b.js');
    expect(relativeDeckPath('../x.js')).toBeUndefined();
    expect(relativeDeckPath('/abs/x.js')).toBeUndefined();
    expect(relativeDeckPath('name')).toBeUndefined();
  });
});
