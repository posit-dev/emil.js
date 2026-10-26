/**
 * Keyboard shortcuts cheat sheet (issue #144): a modal listing the editor's
 * shortcuts, opened with `?`, Help > Keyboard Shortcuts (desktop) or the
 * toolbar button (browser). The list is hand-maintained here; keep it in step
 * with the handlers in `EditorCanvas.tsx`, `FilmStrip.tsx` and the native menu
 * (`src-tauri/src/main.rs`).
 */
import { useEffect } from 'react';

interface Shortcut {
  keys: string;
  action: string;
}

interface ShortcutGroup {
  title: string;
  shortcuts: Shortcut[];
}

const MOD = /Mac|iPhone|iPad/.test(
  typeof navigator === 'undefined' ? '' : navigator.platform,
)
  ? 'Cmd'
  : 'Ctrl';

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'General',
    shortcuts: [
      { keys: `? or ${MOD}+/`, action: 'Show this list (also View menu)' },
      { keys: `${MOD}+S`, action: 'Save' },
      { keys: `${MOD}+Z`, action: 'Undo' },
      { keys: `${MOD}+Shift+Z`, action: 'Redo' },
      { keys: `${MOD}+F`, action: 'Find' },
      { keys: `${MOD}+Alt+F`, action: 'Find and replace' },
      { keys: `${MOD}+U`, action: 'View source' },
      { keys: `${MOD}+Shift+Enter`, action: 'Present' },
      { keys: 'Escape', action: 'Exit present mode, close a panel or dialog' },
    ],
  },
  {
    title: 'Slides',
    shortcuts: [
      { keys: `${MOD}+Alt+Left / Right`, action: 'Previous / next slide' },
      { keys: 'Up / Down (filmstrip)', action: 'Move between slides' },
      { keys: 'Alt+Up / Down (filmstrip)', action: 'Move the slide' },
      {
        keys: `${MOD}+C / X / V (filmstrip)`,
        action: 'Copy, cut, paste slide',
      },
      { keys: `${MOD}+D (filmstrip)`, action: 'Duplicate slide' },
      { keys: 'Delete (filmstrip)', action: 'Delete slide' },
    ],
  },
  {
    title: 'Elements',
    shortcuts: [
      { keys: `${MOD}+A`, action: 'Select all elements' },
      { keys: 'Escape', action: 'Deselect' },
      { keys: 'Enter or F2', action: 'Edit the selected element' },
      { keys: 'Tab / Shift+Tab', action: 'Next / previous placeholder' },
      { keys: 'Arrow keys', action: 'Nudge (hold Shift for larger steps)' },
      { keys: `${MOD}+C / X / V`, action: 'Copy, cut, paste' },
      { keys: `${MOD}+D`, action: 'Duplicate' },
      { keys: 'Delete or Backspace', action: 'Delete' },
      { keys: `${MOD}+] / [`, action: 'Bring forward / send backward' },
      { keys: `${MOD}+Shift+] / [`, action: 'Bring to front / send to back' },
    ],
  },
  {
    title: 'View',
    shortcuts: [
      { keys: `${MOD}+= / -`, action: 'Zoom in / out' },
      { keys: `${MOD}+0`, action: 'Actual size' },
      { keys: 'Space + drag', action: 'Pan the canvas' },
      { keys: `${MOD}+1 / 2`, action: 'Show slides / elements' },
      { keys: `${MOD}+\\`, action: 'Toggle sidebar' },
    ],
  },
];

/** Whether a `?` keydown should open the cheat sheet: not while typing, and not over another dialog. */
export function isShortcutsKey(e: KeyboardEvent): boolean {
  if (e.defaultPrevented || e.altKey) return false;
  const mod = e.metaKey || e.ctrlKey;
  if (mod ? e.key !== '/' : e.key !== '?') return false;
  const target = e.target as Element | null;
  if (
    target?.closest?.(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
    )
  ) {
    return false;
  }
  return !document.querySelector('dialog[open], [role="dialog"]');
}

export function ShortcutsDialog({
  onClose,
}: {
  onClose: () => void;
}): React.JSX.Element {
  // Capture phase and `stopPropagation` so the canvas's own Escape handler
  // doesn't also deselect the block the user had selected.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      // The open command toggles: pressing it again closes the dialog.
      const toggle =
        !e.altKey && (e.metaKey || e.ctrlKey ? e.key === '/' : e.key === '?');
      if (e.key !== 'Escape' && !toggle) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: '8px',
          padding: '1.5rem',
          width: 'min(640px, 90vw)',
          maxHeight: '80vh',
          overflow: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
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
          <h2 style={{ fontSize: '1rem', margin: 0 }}>Keyboard shortcuts</h2>
          <button type="button" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        {SHORTCUT_GROUPS.map((group) => (
          <section key={group.title}>
            <h3 style={{ fontSize: '0.9rem', margin: '0 0 0.25rem' }}>
              {group.title}
            </h3>
            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'max-content 1fr',
                gap: '0.25rem 1rem',
                margin: 0,
                fontSize: '0.85rem',
              }}
            >
              {group.shortcuts.map((s) => (
                <div key={s.keys + s.action} style={{ display: 'contents' }}>
                  <dt>
                    <kbd>{s.keys}</kbd>
                  </dt>
                  <dd style={{ margin: 0 }}>{s.action}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}
