/**
 * Issue #162: the shared "pick an image" flow behind `AddElementMenu`'s Image
 * entry, `EditorCanvas`'s placeholder-fill gesture (direct click/double-click
 * and the toolbar's "Add image" button, issue #318), and `ImageToolbar`'s
 * Add/Replace image button -- all three need the exact same decision: if the
 * open deck folder already has image assets, offer to reuse one via
 * `ImageLibraryDialog` before falling back to the native OS file dialog each
 * caller already knows how to drive itself (`importImageFile`). With no
 * adapter (no folder open) or an empty asset list, there's nothing to choose
 * from, so `request` skips the dialog entirely and goes straight to the
 * caller's own file picker, exactly as every caller behaved before #162.
 */
import { useState } from 'react';
import { ImageLibraryDialog } from './ImageLibraryDialog.js';
import type { StorageAdapter } from './storage/adapter.js';
import { listImageAssets } from './storage/assetLibrary.js';

interface PendingLibrary {
  paths: string[];
  onChoose: (path: string) => void;
  onImportNew: () => void;
  onCancel: () => void;
}

export function useImagePicker(adapter: StorageAdapter | null | undefined): {
  /** Render this once, anywhere -- it portals to `document.body` itself. */
  dialog: React.JSX.Element | null;
  /**
   * Starts the flow. `onChoose` fires with an existing asset's relative path
   * if one was picked from the library; `onImportNew` fires if the user
   * clicked "Import new file..." *or* there was nothing to choose from in
   * the first place (no adapter, or no existing image assets); `onCancel`
   * (optional) fires only if the library dialog was dismissed without either
   * -- Escape/backdrop/Close -- so a caller tracking "a picker is open for
   * this thing" (e.g. `EditorCanvas`'s double-click dedupe guard) can reset.
   */
  request: (opts: {
    onChoose: (path: string) => void;
    onImportNew: () => void;
    onCancel?: () => void;
  }) => void;
} {
  const [pending, setPending] = useState<PendingLibrary | null>(null);

  function request(opts: {
    onChoose: (path: string) => void;
    onImportNew: () => void;
    onCancel?: () => void;
  }): void {
    if (!adapter) {
      opts.onImportNew();
      return;
    }
    void listImageAssets(adapter).then((paths) => {
      if (paths.length === 0) {
        opts.onImportNew();
        return;
      }
      setPending({
        paths,
        onChoose: opts.onChoose,
        onImportNew: opts.onImportNew,
        onCancel: opts.onCancel ?? (() => {}),
      });
    });
  }

  const dialog =
    pending && adapter ? (
      <ImageLibraryDialog
        adapter={adapter}
        paths={pending.paths}
        onClose={() => {
          const current = pending;
          setPending(null);
          current.onCancel();
        }}
        onChoose={(path) => {
          const current = pending;
          setPending(null);
          current.onChoose(path);
        }}
        onImportNew={() => {
          const current = pending;
          setPending(null);
          current.onImportNew();
        }}
      />
    ) : null;

  return { dialog, request };
}
