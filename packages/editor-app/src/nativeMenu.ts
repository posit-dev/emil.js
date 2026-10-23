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

/** Push whether the native menu item `name` (its `editor-*` id) is enabled. A no-op outside Tauri. */
export function useMenuEnabled(name: string, enabled: boolean): void {
  useEffect(() => {
    if (!isTauriRuntime()) return;
    void invoke('set_menu_enabled', { items: { [name]: enabled } }).catch(
      () => {},
    );
  }, [name, enabled]);
}
