/**
 * Frontend side of the desktop shell's native menus (`src-tauri/src/main.rs`).
 * Under Tauri the menu bar carries the actions that used to be toolbar buttons
 * (undo/redo, slide navigation, zoom, save, ...); clicks arrive as `editor-*`
 * app events, and the native items can't react to React state, so each owner
 * pushes its enabled state back with `useMenuEnabled`. In a browser tab there
 * is no native menu, so components keep rendering their buttons there
 * (`isTauriRuntime()` is the switch).
 */
import { useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isTauriRuntime } from './storage/tauriAdapter.js';

/**
 * Subscribe to native menu events by name, once. The handlers are read through
 * a ref, so they may close over fresh state without resubscribing. A no-op
 * outside Tauri.
 */
export function useMenuEvents(
  handlers: Record<string, (payload: unknown) => void>,
): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  const names = Object.keys(handlers).sort().join('\n');
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const unlistenPromises = names
      .split('\n')
      .map((name) =>
        listen(name, (event) => latest.current[name]?.(event.payload)),
      );
    return () => {
      // `listen` is async, so the unlisten function may not exist yet at
      // cleanup time; chain onto the same promise rather than dropping it.
      for (const p of unlistenPromises) void p.then((unlisten) => unlisten());
    };
  }, [names]);
}

/** An entry in a native choice submenu. `checked` makes it a checkmark item (the current choice). */
export interface ChoiceItem {
  label: string;
  checked?: boolean;
}

/** The choice submenus the shell builds (`ChoiceMenuSpec`s in `src-tauri/src/main.rs`), by name. */
export type ChoiceMenuName = 'recent' | 'decks' | 'grid-step' | 'appearance';

/**
 * Keep a native choice submenu (issue #362) in step with `items`: the shell
 * rebuilds it whenever they change, showing its disabled placeholder while the
 * list is empty. A click comes back as the menu's own `editor-*` event carrying
 * the entry's index into this same list. Pass `null` while the list is not
 * known yet, so a stale default never replaces the real one. A no-op outside
 * Tauri.
 */
export function useChoiceMenu(
  name: ChoiceMenuName,
  items: readonly ChoiceItem[] | null,
): void {
  // Compared by content: callers build a fresh array every render.
  const key = items && JSON.stringify(items);
  useEffect(() => {
    if (!isTauriRuntime() || key === null) return;
    void invoke('set_choice_menu', { name, items: JSON.parse(key) }).catch(
      () => {},
    );
  }, [name, key]);
}

/** Push whether the native menu item `name` (its `editor-*` id) is enabled. A no-op outside Tauri. */
export function useMenuEnabled(name: string, enabled: boolean): void {
  useEffect(() => {
    if (!isTauriRuntime()) return;
    void invoke('set_menu_enabled', { items: { [name]: enabled } }).catch(
      () => {},
    );
  }, [name, enabled]);
}

/**
 * Push whether the native checkmark item `name` (its `editor-*` id, one of the
 * View > canvas toggles) is checked. Clicking such an item flips it natively,
 * so this also puts it back in step with the real setting, which the frontend
 * owns. A no-op outside Tauri.
 */
export function useMenuChecked(name: string, checked: boolean): void {
  useEffect(() => {
    if (!isTauriRuntime()) return;
    void invoke('set_menu_checked', { items: { [name]: checked } }).catch(
      () => {},
    );
  }, [name, checked]);
}
