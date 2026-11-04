import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { renderMarkdown, setMarkdownHooks } from '@emiljs/core';
import { highlightKey, useDeckHighlighter } from '../src/deckHighlight.js';

const FENCE = '```js\nconst x = 1;\n```\n';

/** The frontmatter that configures the built-in shiki extension. */
const shiki = (entry: {
  enabled?: boolean;
  options?: Record<string, unknown>;
}) => ({ extensions: [{ name: 'shiki', ...entry }] });

afterEach(() => {
  setMarkdownHooks({});
  document.getElementById('emiljs-shiki')?.remove();
});

describe('highlightKey', () => {
  test('is on by default, off for `enabled: false`', () => {
    expect(highlightKey({})).not.toBeNull();
    expect(highlightKey(shiki({ enabled: false }))).toBeNull();
    expect(highlightKey(shiki({ enabled: true }))).not.toBeNull();
  });

  test('a deck with no fenced code does not load the highlighter, unless enabled is true', () => {
    expect(highlightKey({}, false)).toBeNull();
    expect(highlightKey(shiki({ enabled: true }), false)).not.toBeNull();
  });

  test('a dark theme does not change the setup: the slide picks the palette', () => {
    // The default renders a light and a dark theme, so a dark deck's
    // color-scheme does the choosing and the key stays the same.
    expect(highlightKey({ theme: 'dark' })).toBe(highlightKey({}));
    expect(highlightKey({ theme: 'dark' })).not.toBe(
      highlightKey(shiki({ options: { style: 'github-dark' } })),
    );
  });

  test('is stable across equal frontmatter and changes with the style and themes', () => {
    const dark = () =>
      shiki({ enabled: true, options: { style: 'github-dark' } });
    const a = highlightKey(dark());
    expect(highlightKey(dark())).toBe(a);
    expect(highlightKey(shiki({ enabled: true }))).not.toBe(a);
    const themes = (dark: string) =>
      shiki({ options: { themes: { light: 'github-light', dark } } });
    expect(highlightKey(themes('github-dark'))).toBe(
      highlightKey(themes('github-dark')),
    );
    expect(highlightKey(themes('github-dark'))).not.toBe(
      highlightKey(themes('github-light')),
    );
  });
});

describe('useDeckHighlighter', () => {
  test('registers the hook and stylesheet, then clears them when shiki is turned off', async () => {
    const { result, rerender } = renderHook(
      ({ enabled }) => useDeckHighlighter(shiki({ enabled })),
      { initialProps: { enabled: true } },
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown(FENCE, false)).toContain('class="shiki');
    expect(document.getElementById('emiljs-shiki')).not.toBeNull();

    rerender({ enabled: false });
    await waitFor(() => expect(result.current).toBe(2));
    expect(renderMarkdown(FENCE, false)).not.toContain('class="shiki');
    expect(document.getElementById('emiljs-shiki')).toBeNull();
  });

  test('changing the style option swaps the registered theme', async () => {
    const { result, rerender } = renderHook(
      ({ style }) => useDeckHighlighter(shiki({ options: { style } })),
      { initialProps: { style: 'github-light' } },
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown(FENCE, false)).toContain('shiki github-light');

    rerender({ style: 'github-dark' });
    await waitFor(() => expect(result.current).toBe(2));
    expect(renderMarkdown(FENCE, false)).toContain('shiki github-dark');
  });

  test('the themes option registers a light and dark pair, and the default does too', async () => {
    const { result } = renderHook(() =>
      useDeckHighlighter(
        shiki({
          options: { themes: { light: 'github-dark', dark: 'github-light' } },
        }),
      ),
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown(FENCE, false)).toContain(
      'shiki-themes github-dark github-light',
    );
    expect(document.getElementById('emiljs-shiki')?.textContent).toContain(
      'light-dark(',
    );
  });

  test('the aliases option highlights an alias fence as the target language', async () => {
    const { result } = renderHook(() =>
      useDeckHighlighter(shiki({ options: { aliases: { rscript: 'r' } } })),
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown('```rscript\nx <- 1\n```\n', false)).toContain(
      'class="shiki',
    );
  });

  test('a highlighted block keeps its block anchor', async () => {
    const { result } = renderHook(() =>
      useDeckHighlighter(shiki({ enabled: true })),
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown(FENCE, false)).toMatch(
      /<pre data-emiljs-anchor="b0" class="shiki/,
    );
  });

  test('an unavailable theme is reported and leaves the code plain', async () => {
    const errors: string[] = [];
    renderHook(() =>
      useDeckHighlighter(
        shiki({ enabled: true, options: { style: 'dracula' } }),
        (m) => errors.push(m),
      ),
    );
    await waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toContain('dracula');
    expect(renderMarkdown(FENCE, false)).not.toContain('class="shiki');
  });

  test('does nothing for a deck without shiki', () => {
    const { result } = renderHook(() => useDeckHighlighter({}));
    expect(result.current).toBe(0);
    expect(document.getElementById('emiljs-shiki')).toBeNull();
  });
});
