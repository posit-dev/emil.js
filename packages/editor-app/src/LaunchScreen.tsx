/**
 * What the desktop app shows when no deck is open (issue #167): New deck, Open
 * folder, the recent decks, and a way into the bundled demo deck. Entries whose
 * folder or file has gone away are marked "not found" with a Remove action
 * rather than failing when clicked.
 */
import { recentKey } from './storage/recents.js';
import type { RecentEntry } from './storage/recents.js';

export function LaunchScreen({
  loading,
  recents,
  missing,
  onNewDeck,
  onOpenFolder,
  onOpenRecent,
  onRemoveRecent,
  onClearRecents,
  onTryDemo,
}: {
  /** Reopening the last session: show a placeholder instead of flashing the choices. */
  loading: boolean;
  recents: RecentEntry[];
  /** `recentKey`s of entries known not to exist any more. */
  missing: ReadonlySet<string>;
  onNewDeck: () => void;
  onOpenFolder: () => void;
  onOpenRecent: (entry: RecentEntry) => void;
  onRemoveRecent: (entry: RecentEntry) => void;
  onClearRecents: () => void;
  onTryDemo: () => void;
}): React.JSX.Element {
  return (
    <main
      aria-label="Welcome"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 900,
        background: 'var(--ed-surface)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'auto',
      }}
    >
      {loading ? (
        <p style={{ margin: 0 }}>Reopening your last deck...</p>
      ) : (
        <div
          style={{
            width: 'min(520px, 90vw)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          <h1 style={{ fontSize: '1.4rem', margin: 0 }}>emil.js editor</h1>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={onNewDeck}>
              New deck
            </button>
            <button type="button" onClick={onOpenFolder}>
              Open folder
            </button>
            <button type="button" onClick={onTryDemo}>
              Try the demo
            </button>
          </div>
          <section aria-label="Recent decks">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ fontSize: '1rem', margin: '0 0 0.5rem' }}>Recent</h2>
              {recents.length > 0 && (
                <button type="button" onClick={onClearRecents}>
                  Clear recents
                </button>
              )}
            </div>
            {recents.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.9rem' }}>
                Decks you open will show up here.
              </p>
            ) : (
              <ul
                style={{
                  listStyle: 'none',
                  margin: 0,
                  padding: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.25rem',
                }}
              >
                {recents.map((entry) => {
                  const isMissing = missing.has(recentKey(entry));
                  return (
                    <li
                      key={recentKey(entry)}
                      style={{ display: 'flex', gap: '0.5rem' }}
                    >
                      <button
                        type="button"
                        disabled={isMissing}
                        onClick={() => onOpenRecent(entry)}
                        style={{
                          flex: 1,
                          textAlign: 'left',
                          padding: '0.5rem',
                        }}
                      >
                        <span style={{ display: 'block' }}>
                          {entry.label}
                          {entry.file !== 'deck.md' && ` / ${entry.file}`}
                          {isMissing && ' (not found)'}
                        </span>
                        <span
                          style={{
                            display: 'block',
                            fontSize: '0.8rem',
                            color: 'var(--ed-text-muted)',
                            wordBreak: 'break-all',
                          }}
                        >
                          {entry.path}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${entry.label} from recents`}
                        onClick={() => onRemoveRecent(entry)}
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
