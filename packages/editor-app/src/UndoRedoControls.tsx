/**
 * Undo/redo toolbar buttons (issue #130): a thin consumer of `useEmilDeck()`'s
 * `undo`/`redo`/`canUndo`/`canRedo`, portaled into the menu bar's `historyRef`
 * slot. The Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z keyboard shortcuts are handled
 * directly by `@emiljs/react`'s `<Deck>` (scoped to its root element); these
 * buttons are a visible, discoverable, mouse-usable affordance for the same
 * two actions, disabled exactly when the corresponding shortcut would no-op.
 *
 * Under the Tauri desktop shell the buttons are not rendered; this is where
 * the native "Edit" menu's Undo/Redo items land instead: clicking a menu item never dispatches a `keydown` to
 * the webview, so `<Deck>`'s own key handler can't see it. `src-tauri/src/
 * main.rs` replaces those two items with custom ones that emit
 * `editor-undo`/`editor-redo` app events instead of invoking the (unused
 * here) native edit/undo manager; this listens for them and forwards to the
 * same `undo`/`redo` the button clicks and keyboard shortcut already call.
 */
import { useEmilDeck } from '@emiljs/react';
import { RedoIcon, UndoIcon } from './icons.js';
import { useMenuEnabled, useMenuEvents } from './nativeMenu.js';
import { BarItem } from './overflow/bar.js';
import { Tooltip } from './shortcuts/Tooltip.js';
import { isTauriRuntime } from './storage/tauriAdapter.js';

export function UndoRedoControls({
  historyEl,
}: {
  /** Portal target in the menu bar (the right section's row, `MenuBar`'s `rightRef`). */
  historyEl: HTMLDivElement | null;
}): React.JSX.Element | null {
  const { undo, redo, canUndo, canRedo } = useEmilDeck();

  useMenuEvents({
    'editor-undo': () => undo(),
    'editor-redo': () => redo(),
  });
  useMenuEnabled('editor-undo', canUndo);
  useMenuEnabled('editor-redo', canRedo);

  // The desktop app has the Edit menu instead; the buttons are the browser's.
  if (isTauriRuntime() || !historyEl) return null;

  return (
    <BarItem id="history" order={10} keep={100} target={historyEl}>
      <Tooltip label="Undo" command="undo" showLabel>
        <button
          type="button"
          className="ed-icon-button"
          aria-label="Undo"
          onClick={undo}
          disabled={!canUndo}
        >
          <UndoIcon />
        </button>
      </Tooltip>
      <Tooltip label="Redo" command="redo" showLabel>
        <button
          type="button"
          className="ed-icon-button"
          aria-label="Redo"
          onClick={redo}
          disabled={!canRedo}
        >
          <RedoIcon />
        </button>
      </Tooltip>
    </BarItem>
  );
}
