/**
 * The window title carries the open deck and its unsaved state, so the
 * taskbar, window switcher and Mission Control show it without opening the
 * window. The Tauri shell sets the native window title (needs the
 * `core:window:allow-set-title` capability); a plain browser tab sets
 * `document.title`. Best-effort like `presentMode.ts`: a rejection is
 * swallowed rather than surfaced.
 */
import { isTauriRuntime } from './storage/tauriAdapter.js';

const APP_NAME = 'emil.js editor';

/** The last path segment of a folder path, for either `/` or `\` separators. */
function folderName(folderRoot: string): string {
  const parts = folderRoot.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? folderRoot;
}

export function formatWindowTitle({
  fileName,
  folderRoot,
  dirty,
}: {
  fileName: string;
  folderRoot: string | null;
  dirty: boolean;
}): string {
  const mark = dirty ? '● ' : '';
  if (!folderRoot) return `${mark}${APP_NAME}`;
  return `${mark}${fileName} (${folderName(folderRoot)}) - ${APP_NAME}`;
}

export async function setWindowTitle(title: string): Promise<void> {
  document.title = title;
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setTitle(title);
  } catch {
    // Best-effort, see module doc comment above.
  }
}
