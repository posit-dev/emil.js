import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { LAYOUT_VARIANTS } from '@emiljs/themes';
import {
  loadedCss,
  loadedVariants,
  useLoadedVariants,
} from '../src/loadedVariants.js';

function addStyle(css: string): HTMLStyleElement {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  return style;
}

afterEach(() => {
  cleanup();
  document.head.querySelectorAll('style').forEach((el) => el.remove());
});

describe('loadedVariants', () => {
  test('is the bundled starter set when the page styles no other variant', () => {
    addStyle('.emiljs .slide { color: red; }');
    expect(loadedVariants()).toEqual([...LAYOUT_VARIANTS]);
  });

  test('adds the variants the page CSS styles, after the bundled ones', () => {
    addStyle('.emiljs .slide[data-variant~="dusk"] { --emiljs-bg: #431407; }');
    addStyle('.emiljs .slide[data-variant~="title"] { color: red; }');
    expect(loadedVariants()).toEqual([...LAYOUT_VARIANTS, 'dusk']);
  });

  test('reads the text of every stylesheet in the document', () => {
    addStyle('.a { color: red; }');
    addStyle('.b { color: blue; }');
    const css = loadedCss();
    expect(css).toContain('color: red');
    expect(css).toContain('color: blue');
  });
});

describe('useLoadedVariants', () => {
  test('starts from the CSS already loaded and follows a stylesheet being added', async () => {
    addStyle('.emiljs .slide[data-variant~="dusk"] { color: red; }');
    const { result } = renderHook(() => useLoadedVariants());
    expect(result.current).toEqual([...LAYOUT_VARIANTS, 'dusk']);

    // A theme change or an extension's CSS lands in the head after mount.
    act(() => {
      addStyle('.emiljs .slide[data-variant~="ember"] { color: red; }');
    });
    await waitFor(() =>
      expect(result.current).toEqual([...LAYOUT_VARIANTS, 'dusk', 'ember']),
    );
  });

  test('keeps the same array when a stylesheet change adds no variant', async () => {
    addStyle('.emiljs .slide[data-variant~="dusk"] { color: red; }');
    const { result } = renderHook(() => useLoadedVariants());
    const before = result.current;

    act(() => {
      addStyle('.other { color: blue; }');
    });
    // Let the observer's microtask run, then check nothing was re-set.
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current).toBe(before);
  });
});
