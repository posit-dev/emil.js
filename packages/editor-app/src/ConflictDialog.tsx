/**
 * "The file changed on disk" (issues #145, #242): shown when a save finds the
 * deck file is no longer what the editor last read or wrote, e.g. an AI skill,
 * git or another editor changed it. Nothing has been written yet; the author
 * picks which version wins. Autosave stays paused until this is resolved.
 */
import { useEffect } from 'react';

export function ConflictDialog({
  fileName,
  busy,
  onOverwrite,
  onReload,
  onSaveCopy,
  onCancel,
}: {
  fileName: string;
  /** A resolution is running; the buttons are disabled meanwhile. */
  busy: boolean;
  /** Replace the file on disk with the editor's version. */
  onOverwrite: () => void;
  /** Discard the editor's unsaved changes and load the file from disk. */
  onReload: () => void;
  /** Keep both: write the editor's version to a new file next to it. */
  onSaveCopy: () => void;
  /** Decide later; the deck stays unsaved and autosave stays paused. */
  onCancel: () => void;
}): React.JSX.Element {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !busy) onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, busy]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="File changed on disk"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--ed-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
      }}
    >
      <div
        style={{
          background: 'var(--ed-surface)',
          borderRadius: '8px',
          padding: '1.5rem',
          width: 'min(480px, 90vw)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <h2 style={{ fontSize: '1rem', margin: 0 }}>
          {fileName} changed on disk
        </h2>
        <p style={{ margin: 0, fontSize: '0.9rem' }}>
          Something else edited this file since you opened it, so saving now
          would overwrite those changes. Nothing has been written. Autosave is
          paused until you choose.
        </p>
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            justifyContent: 'flex-end',
            flexWrap: 'wrap',
          }}
        >
          <button type="button" onClick={onCancel} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" onClick={onReload} disabled={busy}>
            Reload from disk
          </button>
          <button type="button" onClick={onSaveCopy} disabled={busy}>
            Save as copy
          </button>
          <button type="button" onClick={onOverwrite} disabled={busy}>
            Overwrite
          </button>
        </div>
      </div>
    </div>
  );
}
