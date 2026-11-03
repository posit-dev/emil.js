/**
 * Light/dark appearance of the editor's own chrome (issue #168), separate from
 * the deck's theme. The preference is `system` (follow the OS, the default),
 * `light` or `dark`; it is resolved to `light | dark` and written to
 * `<html data-theme>`, which `editor.css` keys its dark token set on.
 */
import { useEffect, useState } from 'react';
import { usePref } from './appPrefs.js';

export type Appearance = 'system' | 'light' | 'dark';
export type ResolvedAppearance = 'light' | 'dark';

/** The choices in the order the View > Appearance menu lists them. */
export const APPEARANCES: readonly Appearance[] = ['system', 'light', 'dark'];

/** The native menu's labels (the shell's menus are English, like the other choice menus). */
export const APPEARANCE_LABELS: Record<Appearance, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function isAppearance(value: unknown): value is Appearance {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function resolveAppearance(
  appearance: Appearance,
  systemDark: boolean,
): ResolvedAppearance {
  if (appearance === 'system') return systemDark ? 'dark' : 'light';
  return appearance;
}

function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(DARK_QUERY).matches
  );
}

/**
 * The appearance preference, kept in step with the OS setting and applied to
 * the document. Returns the stored choice, a setter, and the resolved value.
 */
export function useAppearance(): [
  appearance: Appearance,
  setAppearance: (next: Appearance) => void,
  resolved: ResolvedAppearance,
] {
  const [stored, setStored] = usePref<Appearance>('appearance', 'system');
  const appearance = isAppearance(stored) ? stored : 'system';
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(DARK_QUERY);
    const onChange = (event: MediaQueryListEvent): void =>
      setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolved = resolveAppearance(appearance, systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);

  return [appearance, setStored, resolved];
}
