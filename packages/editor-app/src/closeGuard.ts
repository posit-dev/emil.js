/**
 * The "you have unsaved changes" guard for leaving the app (issue #322):
 * closing the window, quitting, or (in a plain browser tab) closing or
 * reloading the tab. In-app navigation that would discard edits (opening
 * another folder) goes through `useDiscardGuard` directly and is not affected
 * by the debugging bypass below.
 *
 * Debugging bypass: `tauri dev` re-seeds a disposable scratch folder on every
 * launch (see `App.tsx`), so a prompt on every close while debugging is pure
 * friction. The guard is therefore off in dev builds, and `release` builds
 * always have it. Set `EMILJS_EDITOR_CLOSE_GUARD=1` to turn it back on under
 * `tauri dev`, so the guard itself stays testable:
 *
 *   EMILJS_EDITOR_CLOSE_GUARD=1 pnpm --filter @emiljs/editor-app tauri dev
 *
 * Window close (the red button, Cmd/Ctrl+W, Window > Close) and Quit
 * (Cmd/Ctrl+Q, which the Rust shell routes through a window close, see
 * `src-tauri/src/main.rs`) arrive here as one Tauri `onCloseRequested` event.
 */
import { useEffect, useRef } from 'react';
import { isTauriRuntime } from './storage/tauriAdapter.js';
import type { DiscardContext } from './useDiscardGuard.js';

/** Whether leaving the app with unsaved changes should prompt, given the build's `import.meta.env`. */
export function isCloseGuardEnabled(env: {
  DEV: boolean;
  EMILJS_EDITOR_CLOSE_GUARD?: string;
}): boolean {
  return !env.DEV || env.EMILJS_EDITOR_CLOSE_GUARD === '1';
}

export function useCloseGuard({
  enabled,
  isDirty,
  confirmDiscard,
}: {
  enabled: boolean;
  isDirty: boolean;
  confirmDiscard: (context: DiscardContext) => Promise<boolean>;
}): void {
  // Read through a ref so the window listener registers once, not per edit.
  const latest = useRef({ isDirty, confirmDiscard });
  useEffect(() => {
    latest.current = { isDirty, confirmDiscard };
  });

  useEffect(() => {
    if (!enabled) return;

    // A browser tab: the browser's own generic prompt is all it allows.
    if (!isTauriRuntime()) {
      const onBeforeUnload = (event: BeforeUnloadEvent): void => {
        if (!latest.current.isDirty) return;
        event.preventDefault();
        // Legacy browsers only show the prompt if returnValue is set.
        event.returnValue = '';
      };
      window.addEventListener('beforeunload', onBeforeUnload);
      return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }

    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const appWindow = getCurrentWindow();
      const stop = await appWindow.onCloseRequested(async (event) => {
        if (!latest.current.isDirty) return;
        event.preventDefault();
        if (await latest.current.confirmDiscard('close')) {
          // `destroy`, not `close`: `close` would raise another close request.
          await appWindow.destroy();
        }
      });
      if (cancelled) stop();
      else unlisten = stop;
    })().catch(() => {
      // No window API (e.g. a missing capability): leave closing unguarded
      // rather than break the app.
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [enabled]);
}
