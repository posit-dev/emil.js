/**
 * The editor's save state (issues #145, #322): one place that knows whether
 * the open deck has unsaved changes and how to write it back, so the Save
 * button, the native File > Save menu item, the window title and (in later
 * phases) autosave and the close guard all agree.
 *
 * "Dirty" means the serialized deck differs from the serialized deck as of the
 * last open or save, not merely that an edit happened. Undoing back to the
 * saved state therefore clears it, and saving a clean deck never touches the
 * file (which also keeps a first save from reformatting a file nobody edited,
 * see `test/storage/roundTrip.test.ts`). The baseline is `null` for a deck
 * whose file does not exist yet (a freshly adopted empty folder), which always
 * counts as dirty so it can be saved for the first time.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Deck } from '@emiljs/core';
import type { StorageAdapter } from './storage/adapter.js';
import { saveDeckFolder } from './storage/deckFolder.js';

export type SaveState = 'clean' | 'dirty' | 'saving' | 'error';

export type SaveResult =
  | { status: 'saved' }
  /** The deck matches what was last saved; nothing was written. */
  | { status: 'unchanged' }
  /** No folder has been adopted, so there is nowhere to write. */
  | { status: 'no-folder' }
  | { status: 'error'; message: string };

export interface DocumentPersistence {
  saveState: SaveState;
  isDirty: boolean;
  /** Write the deck back to its file; concurrent calls share one write. */
  save: () => Promise<SaveResult>;
  /**
   * Record `source` (a `serialize(deck)` result) as the on-disk state, e.g.
   * after opening a file. `null` means the file does not exist yet.
   */
  markSaved: (source: string | null) => void;
}

export function useDocumentPersistence({
  deck,
  source,
  adapter,
  fileName,
}: {
  deck: Deck;
  /** `serialize(deck)`, passed in because the caller already memoizes it. */
  source: string;
  adapter: StorageAdapter | null;
  fileName: string;
}): DocumentPersistence {
  const [savedSource, setSavedSource] = useState<string | null>(source);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // Read through a ref so `save` keeps one identity: it is called from native
  // menu event listeners, which would otherwise re-subscribe on every edit.
  const latest = useRef({ deck, source, adapter, fileName, savedSource });
  useEffect(() => {
    latest.current = { deck, source, adapter, fileName, savedSource };
  });
  const inFlight = useRef<Promise<SaveResult> | null>(null);

  const markSaved = useCallback((next: string | null): void => {
    latest.current.savedSource = next;
    setSavedSource(next);
    setFailed(false);
  }, []);

  const save = useCallback((): Promise<SaveResult> => {
    if (inFlight.current) return inFlight.current;
    const { deck, source, adapter, fileName, savedSource } = latest.current;
    if (!adapter) return Promise.resolve({ status: 'no-folder' });
    if (savedSource !== null && savedSource === source) {
      return Promise.resolve({ status: 'unchanged' });
    }

    const run = (async (): Promise<SaveResult> => {
      setSaving(true);
      setFailed(false);
      try {
        await saveDeckFolder(adapter, deck, fileName);
        // The snapshot taken above, not whatever the deck is by now: an edit
        // made while the write was in flight must stay dirty.
        latest.current.savedSource = source;
        setSavedSource(source);
        return { status: 'saved' };
      } catch (err) {
        setFailed(true);
        return {
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
        };
      } finally {
        setSaving(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, []);

  const isDirty = savedSource === null || savedSource !== source;
  const saveState: SaveState = saving
    ? 'saving'
    : !isDirty
      ? 'clean'
      : failed
        ? 'error'
        : 'dirty';

  return { saveState, isDirty, save, markSaved };
}
