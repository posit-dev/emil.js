import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  isAppearance,
  resolveAppearance,
  useAppearance,
} from '../src/appearance.js';

describe('resolveAppearance', () => {
  test('follows the system only for "system"', () => {
    expect(resolveAppearance('system', true)).toBe('dark');
    expect(resolveAppearance('system', false)).toBe('light');
    expect(resolveAppearance('light', true)).toBe('light');
    expect(resolveAppearance('dark', false)).toBe('dark');
  });

  test('isAppearance rejects stray stored values', () => {
    expect(isAppearance('dark')).toBe(true);
    expect(isAppearance('sepia')).toBe(false);
    expect(isAppearance(undefined)).toBe(false);
  });
});

describe('useAppearance', () => {
  let systemDark = false;
  let listeners: Array<(event: { matches: boolean }) => void> = [];

  beforeEach(() => {
    systemDark = false;
    listeners = [];
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        get matches() {
          return systemDark;
        },
        addEventListener: (_: string, fn: (e: { matches: boolean }) => void) =>
          listeners.push(fn),
        removeEventListener: (
          _: string,
          fn: (e: { matches: boolean }) => void,
        ) => (listeners = listeners.filter((l) => l !== fn)),
      })),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  test('defaults to the system look and applies it to <html>', () => {
    systemDark = true;
    const { result } = renderHook(() => useAppearance());
    expect(result.current[0]).toBe('system');
    expect(result.current[2]).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  test('an explicit choice overrides the system and is persisted', () => {
    const { result } = renderHook(() => useAppearance());
    expect(document.documentElement.dataset.theme).toBe('light');
    act(() => result.current[1]('dark'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('emiljs-editor:appearance')).toBe('"dark"');
  });

  test('tracks live OS changes while on "system"', () => {
    const { result } = renderHook(() => useAppearance());
    expect(result.current[2]).toBe('light');
    act(() => {
      systemDark = true;
      for (const l of listeners) l({ matches: true });
    });
    expect(result.current[2]).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
