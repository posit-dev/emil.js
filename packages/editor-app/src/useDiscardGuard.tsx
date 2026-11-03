/**
 * "Save changes before ...?" (issue #322): one place that decides whether an
 * action that would throw away the open deck's unsaved changes may proceed.
 * `confirmDiscard` resolves immediately when there is nothing to lose, and
 * otherwise shows `UnsavedChangesDialog` and resolves with the user's choice:
 * Save (then proceed, unless the save fails), Don't save (proceed), or
 * Cancel (stay put). Used by Open folder and, via `closeGuard.ts`, by window
 * close and quit.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/** What the user is about to do, so the dialog can say so. */
export type DiscardContext = 'close' | 'open' | 'new' | 'switch';

const ACTION_LABELS: Record<DiscardContext, string> = {
  close: 'closing',
  open: 'opening another folder',
  new: 'starting a new deck',
  switch: 'switching decks',
};

interface Prompt {
  context: DiscardContext;
  resolve: (proceed: boolean) => void;
}

export function useDiscardGuard({
  isDirty,
  canSave,
  fileName,
  save,
}: {
  isDirty: boolean;
  /** False when no folder is open, so there is nowhere to save to. */
  canSave: boolean;
  fileName: string;
  /** Save the deck; resolves true when it is safe to proceed (saved, or nothing to save). */
  save: () => Promise<boolean>;
}): {
  confirmDiscard: (context: DiscardContext) => Promise<boolean>;
  dialog: ReactNode;
} {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [saving, setSaving] = useState(false);
  // Assigned during render, not in an effect: an effect runs after the commit,
  // so for a moment the UI already says "saved" while this still said dirty,
  // and a menu event landing in that gap (Open folder right after a save)
  // popped the dialog for a deck with nothing to lose (issue #513).
  const latest = useRef({ isDirty });
  latest.current = { isDirty };
  // A second request while the dialog is open (e.g. close pressed twice)
  // shares the one prompt instead of stacking another.
  const pending = useRef<Promise<boolean> | null>(null);

  const confirmDiscard = useCallback(
    (context: DiscardContext): Promise<boolean> => {
      if (!latest.current.isDirty) return Promise.resolve(true);
      if (pending.current) return pending.current;
      const promise = new Promise<boolean>((resolve) => {
        setPrompt({
          context,
          resolve: (proceed) => {
            pending.current = null;
            setPrompt(null);
            resolve(proceed);
          },
        });
      });
      pending.current = promise;
      return promise;
    },
    [],
  );

  const dialog = prompt ? (
    <UnsavedChangesDialog
      context={prompt.context}
      fileName={fileName}
      canSave={canSave}
      saving={saving}
      onSave={() => {
        setSaving(true);
        void save()
          .catch(() => false)
          .then((proceed) => {
            setSaving(false);
            prompt.resolve(proceed);
          });
      }}
      onDiscard={() => prompt.resolve(true)}
      onCancel={() => prompt.resolve(false)}
    />
  ) : null;

  return { confirmDiscard, dialog };
}

function UnsavedChangesDialog({
  context,
  fileName,
  canSave,
  saving,
  onSave,
  onDiscard,
  onCancel,
}: {
  context: DiscardContext;
  fileName: string;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  // Escape cancels, like every other dialog's dismiss affordance.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !saving) onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, saving]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Unsaved changes"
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
          width: 'min(440px, 90vw)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <h2 style={{ fontSize: '1rem', margin: 0 }}>
          {canSave
            ? `Save changes to ${fileName} before ${ACTION_LABELS[context]}?`
            : `Discard your changes before ${ACTION_LABELS[context]}?`}
        </h2>
        <p style={{ margin: 0, fontSize: '0.9rem' }}>
          {canSave
            ? 'Your changes will be lost if you don’t save them.'
            : 'This deck isn’t saved to a folder yet, so its changes can’t be kept. Cancel, open a folder, and save first to keep them.'}
        </p>
        <div
          style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}
        >
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            autoFocus={!canSave}
          >
            Cancel
          </button>
          <button type="button" onClick={onDiscard} disabled={saving}>
            {canSave ? 'Don’t save' : 'Discard changes'}
          </button>
          {canSave && (
            <button type="button" onClick={onSave} disabled={saving} autoFocus>
              {saving ? 'Saving...' : 'Save'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
