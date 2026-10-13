import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { renderMarkdown, setMarkdownHooks } from '@emiljs/core';
import { highlightKey, useDeckHighlighter } from '../src/deckHighlight.js';

const FENCE = '```js\nconst x = 1;\n```\n';

afterEach(() => {
  setMarkdownHooks({});
  document.getElementById('emiljs-shiki')?.remove();
});

describe('highlightKey', () => {
  test('is on by default, off for `shiki: false`', () => {
    expect(highlightKey({})).not.toBeNull();
    expect(highlightKey({ shiki: false })).toBeNull();
    expect(highlightKey({ shiki: true })).not.toBeNull();
  });

  test('a deck with no fenced code does not load the highlighter, unless shiki is true', () => {
    expect(highlightKey({}, false)).toBeNull();
    expect(highlightKey({ shiki: true }, false)).not.toBeNull();
  });

  test('a dark theme defaults the style to github-dark', () => {
    expect(highlightKey({ theme: 'dark' })).toBe(
      highlightKey({ 'shiki-style': 'github-dark' }),
    );
  });

  test('is stable across equal frontmatter and changes with the style', () => {
    const a = highlightKey({ shiki: true, 'shiki-style': 'github-dark' });
    expect(highlightKey({ shiki: true, 'shiki-style': 'github-dark' })).toBe(a);
    expect(highlightKey({ shiki: true })).not.toBe(a);
  });
});

describe('useDeckHighlighter', () => {
  test('registers the hook and stylesheet, then clears them when shiki is turned off', async () => {
    const { result, rerender } = renderHook(
      ({ shiki }) => useDeckHighlighter({ shiki }),
      { initialProps: { shiki: true as boolean | undefined } },
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown(FENCE, false)).toContain('class="shiki');
    expect(document.getElementById('emiljs-shiki')).not.toBeNull();

    rerender({ shiki: false });
    await waitFor(() => expect(result.current).toBe(2));
    expect(renderMarkdown(FENCE, false)).not.toContain('class="shiki');
    expect(document.getElementById('emiljs-shiki')).toBeNull();
  });

  test('changing shiki-style swaps the registered theme', async () => {
    const { result, rerender } = renderHook(
      ({ style }) => useDeckHighlighter({ 'shiki-style': style }),
      { initialProps: { style: 'github-light' } },
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown(FENCE, false)).toContain('shiki github-light');

    rerender({ style: 'github-dark' });
    await waitFor(() => expect(result.current).toBe(2));
    expect(renderMarkdown(FENCE, false)).toContain('shiki github-dark');
  });

  test('shiki-aliases highlight an alias fence as the target language', async () => {
    const { result } = renderHook(() =>
      useDeckHighlighter({ 'shiki-aliases': { rscript: 'r' } }),
    );
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown('```rscript\nx <- 1\n```\n', false)).toContain(
      'class="shiki',
    );
  });

  test('a highlighted block keeps its block anchor', async () => {
    const { result } = renderHook(() => useDeckHighlighter({ shiki: true }));
    await waitFor(() => expect(result.current).toBe(1));
    expect(renderMarkdown(FENCE, false)).toMatch(
      /<pre data-emiljs-anchor="b0" class="shiki/,
    );
  });

  test('an unavailable theme is reported and leaves the code plain', async () => {
    const errors: string[] = [];
    renderHook(() =>
      useDeckHighlighter({ shiki: true, 'shiki-style': 'dracula' }, (m) =>
        errors.push(m),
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
