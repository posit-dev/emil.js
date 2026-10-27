/**
 * The one `keydown` listener for editor shortcuts (issue #373). Components
 * register handlers by command id (`useCommandHandlers`); the dispatcher looks
 * the key up in the registry and offers it to the matching commands' handlers,
 * instead of each component keeping its own listener and re-implementing the
 * same guards:
 *
 * - a key already handled (`defaultPrevented`) or typed during IME composition
 *   is left alone;
 * - a key aimed at a text field is left alone, unless the command opts in
 *   (`inEditable`);
 * - a key pressed while a dialog is open is left alone, unless the command opts
 *   in (`inDialog`);
 * - `filmstrip` and `elementList` commands only fire when focus is on a
 *   thumbnail or a row, since the same key means something else elsewhere.
 *
 * A handler returns `false` to decline (nothing selected, wrong mode), and the
 * key moves on to the next handler or command; anything else means it handled
 * the key, and the dispatcher calls `preventDefault`. A command carried by the
 * desktop app's native menu has its menu key delivered by the menu under Tauri
 * (as an `editor-*` event), and is dispatched in a browser only if it sets
 * `web`.
 */
import { useEffect, useRef } from 'react';
import { isEditableTarget } from '@emiljs/runtime';
import { isTauriRuntime } from '../storage/tauriAdapter.js';
import {
  COMMANDS,
  matchesBinding,
  type Command,
  type CommandId,
} from './registry.js';

/** Returns `false` to decline the key; anything else handles it. */
export type CommandHandler = (e: KeyboardEvent) => boolean | void;

export const FILMSTRIP_THUMB_SELECTOR = '.filmstrip-thumb';
export const ELEMENT_ROW_SELECTOR = '.element-list-row';

const handlers = new Map<CommandId, Set<CommandHandler>>();

function dialogOpen(): boolean {
  return !!document.querySelector('dialog[open], [role="dialog"]');
}

function inRegion(command: Command, target: Element | null): boolean {
  if (command.scope === 'filmstrip') {
    return !!target?.closest?.(FILMSTRIP_THUMB_SELECTOR);
  }
  if (command.scope === 'elementList') {
    return !!target?.closest?.(ELEMENT_ROW_SELECTOR);
  }
  return true;
}

/**
 * The bindings the dispatcher answers to. A command with a native menu item
 * has its menu key delivered by the menu under Tauri (as an `editor-*` event),
 * so only its other keys (`?` for the cheat sheet) are dispatched there; in a
 * browser tab, with no menu, it is dispatched only if it sets `web`.
 */
function dispatchedKeys(command: Command, tauri: boolean): readonly string[] {
  if (command.external) return [];
  if (!command.native) return command.keys;
  if (!tauri) return command.web ? command.keys : [];
  const menuKey = command.native.key ?? command.keys[0];
  return command.keys.filter((k) => k !== menuKey);
}

export function dispatchKey(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.isComposing) return;
  const tauri = isTauriRuntime();
  const target = e.target as Element | null;
  for (const command of COMMANDS as readonly Command[]) {
    const registered = handlers.get(command.id as CommandId);
    if (!registered || registered.size === 0) continue;
    if (!dispatchedKeys(command, tauri).some((k) => matchesBinding(e, k))) {
      continue;
    }
    if (!inRegion(command, target)) continue;
    if (!command.inEditable && isEditableTarget(target)) continue;
    if (!command.inDialog && dialogOpen()) continue;
    // Most recently registered first, so an inner component can claim a key
    // before the one that wraps it.
    for (const handler of [...registered].reverse()) {
      if (handler(e) === false) continue;
      if (!command.passive) e.preventDefault();
      return;
    }
  }
}

function register(id: CommandId, handler: CommandHandler): () => void {
  let set = handlers.get(id);
  if (!set) {
    set = new Set();
    handlers.set(id, set);
  }
  // Idempotent: the same function is only ever attached once.
  window.addEventListener('keydown', dispatchKey);
  set.add(handler);
  return () => {
    set.delete(handler);
    if (set.size === 0) handlers.delete(id);
    if (handlers.size === 0) window.removeEventListener('keydown', dispatchKey);
  };
}

/**
 * Register handlers for commands while the calling component is mounted. The
 * handlers are read through a ref, so they may close over fresh state without
 * re-registering; pass `enabled: false` to unregister them all (present mode).
 */
export function useCommandHandlers(
  map: Partial<Record<CommandId, CommandHandler>>,
  enabled = true,
): void {
  const latest = useRef(map);
  latest.current = map;
  const ids = Object.keys(map).sort().join('\n');
  useEffect(() => {
    if (!enabled || ids === '') return;
    const unregister = ids.split('\n').map((id) =>
      register(id as CommandId, (e) => {
        const handler = latest.current[id as CommandId];
        return handler ? handler(e) : false;
      }),
    );
    return () => {
      for (const off of unregister) off();
    };
  }, [ids, enabled]);
}
