import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { renderMarkdown } from '@emiljs/core';
import { extensionsKey, useDeckExtensions } from '../src/deckExtensions.js';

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

  test('another extension is reported once and not loaded; removing graphviz clears the registry', async () => {
    const onMessage = vi.fn();
    const { result, rerender } = renderHook(
      ({ list }) => useDeckExtensions({ extensions: list }, onMessage),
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
