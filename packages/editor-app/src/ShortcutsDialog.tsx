/**
 * Keyboard shortcuts cheat sheet (issue #144): a modal listing the editor's
 * shortcuts, opened with `?`, Help > Keyboard Shortcuts (desktop) or the
 * toolbar button (browser). Rendered from the command registry
 * (`shortcuts/registry.ts`, issue #373), so it lists exactly the bindings that
 * work in the current runtime and cannot drift from the handlers or the native
 * menu.
 */
import { useEffect } from 'react';
import { isTauriRuntime } from './storage/tauriAdapter.js';
import {
  GESTURE_GROUPS,
  formatGestureModifiers,
  gesturesIn,
} from './shortcuts/gestures.js';
import {
  COMMANDS,
  GROUPS,
  detectPlatform,
  formatBinding,
  isBindable,
  matchesCommand,
  type Command,
} from './shortcuts/registry.js';

/** The mouse and trackpad gestures section (`shortcuts/gestures.ts`), which has no keys of its own to match. */
function GestureList(): React.JSX.Element {
  const platform = detectPlatform();
  return (
    <section aria-label="Mouse and trackpad">
      <h3 style={{ fontSize: '0.9rem', margin: '0 0 0.25rem' }}>
        Mouse and trackpad
      </h3>
      {GESTURE_GROUPS.map((group) => (
        <div key={group}>
          <h4
            style={{
              fontSize: '0.8rem',
              margin: '0.5rem 0 0.25rem',
              fontWeight: 600,
              color: 'var(--ed-text-muted)',
            }}
          >
            {group}
          </h4>
          <dl
            data-gestures=""
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.2fr)',
              gap: '0.25rem 1rem',
              margin: 0,
              fontSize: '0.85rem',
            }}
          >
            {gesturesIn(group).map((g) => (
              <div key={g.id} style={{ display: 'contents' }}>
                <dt>
                  {g.modifiers.length > 0 && (
                    <>
                      <kbd>
                        {formatGestureModifiers(g.modifiers, platform)}
                      </kbd>{' '}
                    </>
                  )}
                  {g.action}
                </dt>
                <dd style={{ margin: 0 }}>{g.effect}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}

/** The commands shown in the cheat sheet under `group`, in registry order. */
function groupCommands(group: string, tauri: boolean): Command[] {
  return (COMMANDS as readonly Command[]).filter(
    (c) => c.group === group && isBindable(c, tauri),
  );
}

export function ShortcutsDialog({
  onClose,
}: {
  onClose: () => void;
}): React.JSX.Element {
  const tauri = isTauriRuntime();
  // Capture phase and `stopPropagation` so the canvas's own Escape handler
  // doesn't also deselect the block the user had selected.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent): void {
      // The open command toggles: pressing it again closes the dialog.
      if (e.key !== 'Escape' && !matchesCommand(e, 'shortcuts')) return;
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
        background: 'var(--ed-overlay)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: 'var(--ed-surface)',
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
        {GROUPS.map((group) => (
          <section key={group}>
            <h3 style={{ fontSize: '0.9rem', margin: '0 0 0.25rem' }}>
              {group}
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
              {groupCommands(group, tauri).map((c) => (
                <div key={c.id} style={{ display: 'contents' }}>
                  <dt>
                    {c.keys.map((k, i) => (
                      <span key={k}>
                        {i > 0 && ' or '}
                        <kbd>{formatBinding(k)}</kbd>
                      </span>
                    ))}
                  </dt>
                  <dd style={{ margin: 0 }}>
                    {c.label}
                    {c.note ? ` (${c.note})` : ''}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <GestureList />
      </div>
    </div>
  );
}
