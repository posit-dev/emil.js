/**
 * Reading a deck's `shiki` entry out of its `extensions:` list. It has no Shiki
 * in it (a type import only), so the CLI's embedded build and the editor can
 * both read a deck's highlighting settings without loading a highlighter.
 */
import type { ExtensionEntry } from '@emiljs/extension';

/** The `options` of the deck's `shiki` extension entry (see `SHIKI_OPTIONS_SCHEMA`). */
export interface ShikiOptions {
  style?: string;
  /** A light and a dark theme (each a name or a theme file path); the slide's `color-scheme` picks one. */
  themes?: { light?: string; dark?: string };
  langs?: Array<string | { path: string; name?: string; aliases?: string[] }>;
  aliases?: Record<string, string>;
}

/** What the deck's `shiki` entry says: `enabled`, and its `options`. */
export interface ShikiSetting {
  enabled?: boolean;
  options: ShikiOptions;
}

/**
 * The deck's `shiki` entry in `extensions:` (a bare `shiki`, or an object with
 * `name: shiki`), or the defaults when there is none. It configures the built-in
 * in place rather than adding a second copy. The last entry wins.
 */
export function shikiSetting(
  entries: readonly ExtensionEntry[] | undefined,
): ShikiSetting {
  let setting: ShikiSetting = { options: {} };
  for (const entry of entries ?? []) {
    if (entry === 'shiki') setting = { options: {} };
    else if (typeof entry === 'object' && entry?.name === 'shiki') {
      setting = {
        enabled: entry.enabled,
        options: (entry.options ?? {}) as ShikiOptions,
      };
    }
  }
  return setting;
}
