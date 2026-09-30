/**
 * Present mode's OS/window-level fullscreen toggle (issue #134): the Tauri
 * shell wraps a native window, so present mode asks it for real OS
 * fullscreen rather than only a CSS-level chrome toggle; a plain browser tab
 * (no Tauri bridge) falls back to the standard Fullscreen API. Either path
 * is best-effort -- a browser without permission, or a Tauri window without
 * the fullscreen capability, still leaves App.tsx's CSS-level chrome toggle
 * doing the actual work, so a rejection here is swallowed rather than
 * surfaced.
 */
import { isTauriRuntime } from './storage/tauriAdapter.js';

export async function setAppFullscreen(fullscreen: boolean): Promise<void> {
  try {
    if (isTauriRuntime()) {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().setFullscreen(fullscreen);
      return;
    }
    if (fullscreen) {
      await document.documentElement.requestFullscreen();
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Best-effort, see module doc comment above.
  }
}
