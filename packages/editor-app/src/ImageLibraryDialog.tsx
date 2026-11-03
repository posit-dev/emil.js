/**
 * Issue #162: a modal grid of an open deck folder's existing image assets,
 * so an author can reuse one instead of re-importing a file they already
 * have in the folder. Portals straight to `document.body` (not a menu-bar
 * slot like `AddElementMenu`/`LayoutPicker`) since every one of its three
 * callers (`AddElementMenu`'s Image entry, `EditorCanvas`'s placeholder-fill
 * gesture, `ImageToolbar`'s Add/Replace image button, all via
 * `ImagePicker.tsx`'s shared `useImagePicker` hook) renders deep inside
 * `<Deck>`, at a different DOM depth each time -- a full-screen overlay
 * doesn't care where in the tree it's mounted, unlike a popover anchored to a
 * specific toolbar slot.
 *
 * Thumbnails are read via the adapter (`readFile` + `URL.createObjectURL`)
 * rather than Tauri's `convertFileSrc`: the adapter interface is
 * storage-agnostic (this same dialog is exercised against
 * `MemoryStorageAdapter` in tests), so resolving a preview has to go through
 * it too instead of assuming a real filesystem path exists.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { imageMimeType } from './storage/assetLibrary.js';
import type { StorageAdapter } from './storage/adapter.js';

export function ImageLibraryDialog({
  adapter,
  paths,
  onChoose,
  onImportNew,
  onClose,
}: {
  adapter: StorageAdapter;
  paths: string[];
  /** Picked an existing asset: its path relative to the folder root. */
  onChoose: (path: string) => void;
  /** "Import new file..." was clicked instead. */
  onImportNew: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    void (async () => {
      for (const path of paths) {
        let data: Uint8Array;
        try {
          data = await adapter.readFile(path);
        } catch {
          // Listed but unreadable (e.g. a race with a concurrent delete):
          // skip its thumbnail, keep the rest of the grid working.
          continue;
        }
        if (cancelled) return;
        // `readFile`'s `Uint8Array<ArrayBufferLike>` return type isn't
        // guaranteed backed by a plain `ArrayBuffer` (vs. a
        // `SharedArrayBuffer`), which is all `Blob`'s constructor accepts --
        // copy into a fresh one rather than assume the adapter's backing.
        const bytes = new Uint8Array(data);
        const url = URL.createObjectURL(
          new Blob([bytes], { type: imageMimeType(path) }),
        );
        urls.push(url);
        setThumbs((prev) => ({ ...prev, [path]: url }));
      }
    })();
    return () => {
      cancelled = true;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [adapter, paths]);

  return createPortal(
    <div
      role="dialog"
      aria-label="Choose an image"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--ed-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--ed-surface)',
          borderRadius: '8px',
          padding: '1.5rem',
          width: 'min(560px, 90vw)',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <h2 style={{ fontSize: '1rem', margin: 0 }}>Choose an image</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))',
            gap: '0.5rem',
            overflow: 'auto',
          }}
        >
          {paths.map((path) => (
            <button
              key={path}
              type="button"
              onClick={() => onChoose(path)}
              aria-label={path}
              title={path}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.25rem',
                border: '1px solid var(--ed-border)',
                borderRadius: '6px',
                background: 'none',
                cursor: 'pointer',
                overflow: 'hidden',
              }}
            >
              {thumbs[path] ? (
                <img
                  src={thumbs[path]}
                  alt=""
                  style={{
                    width: '100%',
                    height: '72px',
                    objectFit: 'cover',
                    borderRadius: '4px',
                  }}
                />
              ) : (
                <div style={{ width: '100%', height: '72px' }} />
              )}
              <span
                style={{
                  fontSize: '0.7rem',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '100%',
                }}
              >
                {path}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onImportNew}
          style={{ alignSelf: 'flex-start' }}
        >
          Import new file...
        </button>
      </div>
    </div>,
    document.body,
  );
}
