/**
 * The two small dialogs template mode needs (issue #345). Real components
 * rather than `window.prompt`/`confirm`, which the desktop webview does not
 * provide.
 */
import { useEffect, useState } from 'react';
import { layoutNameProblem } from './layoutNames.js';
import { useT } from './i18n.js';

const overlay: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'var(--ed-overlay)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 2000,
};

const card: React.CSSProperties = {
  background: 'var(--ed-surface)',
  borderRadius: '8px',
  padding: '1.5rem',
  width: 'min(480px, 90vw)',
  display: 'flex',
  flexDirection: 'column',
  gap: '1rem',
};

const buttons: React.CSSProperties = {
  display: 'flex',
  gap: '0.5rem',
  justifyContent: 'flex-end',
};

function useEscape(onCancel: () => void): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);
}

/** Asked before the first edit of the built-in layouts, since that creates a file. */
export function CreateTemplateDialog({
  file,
  onCreate,
  onCancel,
}: {
  file: string;
  onCreate: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  const { t } = useT();
  useEscape(onCancel);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('template.createTitle')}
      style={overlay}
    >
      <div style={card}>
        <h2 style={{ fontSize: '1rem', margin: 0 }}>
          {t('template.createTitle')}
        </h2>
        <p style={{ margin: 0, fontSize: '0.9rem' }}>
          {t('template.createBody', { file })}
        </p>
        <div style={buttons}>
          <button type="button" onClick={onCancel}>
            {t('dialog.cancel')}
          </button>
          <button type="button" onClick={onCreate} autoFocus>
            {t('template.create')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Names the layout "Save as layout" is about to add; refuses a blank or taken name. */
export function SaveAsLayoutDialog({
  initialName,
  takenNames,
  onSave,
  onCancel,
}: {
  initialName: string;
  takenNames: string[];
  onSave: (name: string) => void;
  onCancel: () => void;
}): React.JSX.Element {
  const { t } = useT();
  const [name, setName] = useState(initialName);
  const problem = layoutNameProblem(name, takenNames);
  useEscape(onCancel);
  return (
    <form
      role="dialog"
      aria-modal="true"
      aria-label={t('template.saveAsTitle')}
      style={overlay}
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem) onSave(name.trim());
      }}
    >
      <div style={card}>
        <h2 style={{ fontSize: '1rem', margin: 0 }}>
          {t('template.saveAsTitle')}
        </h2>
        <label
          style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}
        >
          {t('template.saveAsName')}
          <input
            autoFocus
            value={name}
            aria-invalid={problem ? 'true' : undefined}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {problem && (
          <span
            role="alert"
            style={{ fontSize: '0.85rem', color: 'var(--ed-danger)' }}
          >
            {problem === 'empty'
              ? t('template.empty')
              : t('template.duplicate')}
          </span>
        )}
        <div style={buttons}>
          <button type="button" onClick={onCancel}>
            {t('dialog.cancel')}
          </button>
          <button type="submit" disabled={problem !== null}>
            {t('template.saveAs')}
          </button>
        </div>
      </div>
    </form>
  );
}
