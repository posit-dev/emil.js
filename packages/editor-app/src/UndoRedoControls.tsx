/**
 * Undo/redo toolbar buttons (issue #130): a thin consumer of `useEmilDeck()`'s
 * `undo`/`redo`/`canUndo`/`canRedo`, portaled into the menu bar's `historyRef`
 * slot. The Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z keyboard shortcuts are handled
 * directly by `@emiljs/react`'s `<Deck>` (scoped to its root element); these
 * buttons are a visible, discoverable, mouse-usable affordance for the same
 * two actions, disabled exactly when the corresponding shortcut would no-op.
 *
 * Under the Tauri desktop shell, this is also where the native "Edit" menu's
 * Undo/Redo items land: clicking a menu item never dispatches a `keydown` to
 * the webview, so `<Deck>`'s own key handler can't see it. `src-tauri/src/
 * main.rs` replaces those two items with custom ones that emit
 * `editor-undo`/`editor-redo` app events instead of invoking the (unused
 * here) native edit/undo manager; this listens for them and forwards to the
 * same `undo`/`redo` the button clicks and keyboard shortcut already call.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { listen } from '@tauri-apps/api/event';
import { useEmilDeck } from '@emiljs/react';
import { isTauriRuntime } from './storage/tauriAdapter.js';

export function UndoRedoControls({
  historyEl,
}: {
  /** Portal target in the menu bar (`MenuBar`'s `historyRef`). */
  historyEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { undo, redo, canUndo, canRedo } = useEmilDeck();

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const unlistenPromises = [
      listen('editor-undo', () => undo()),
      listen('editor-redo', () => redo()),
    ];
    return () => {
      // `listen` is async, so the unlisten function may not exist yet at
      // cleanup time; chain onto the same promise rather than dropping it.
      for (const p of unlistenPromises) void p.then((unlisten) => unlisten());
    };
  }, [undo, redo]);

  if (!historyEl) return null;

  return createPortal(
    <>
      <button type="button" onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type="button" onClick={redo} disabled={!canRedo}>
        Redo
      </button>
    </>,
    historyEl,
  );
}
