/**
 * The editor's save state (issues #145, #322): one place that knows whether
 * the open deck has unsaved changes and how to write it back, so the Save
 * button, the native File > Save menu item, the window title, autosave and the
 * close guard all agree.
 *
 * "Dirty" means the serialized deck differs from the serialized deck as of the
 * last open or save, not merely that an edit happened. Undoing back to the
 * saved state therefore clears it, and saving a clean deck never touches the
 * file (which also keeps a first save from reformatting a file nobody edited,
 * see `test/storage/roundTrip.test.ts`). The baseline is `null` for a deck
 * whose file does not exist yet (a freshly adopted empty folder), which always
 * counts as dirty so it can be saved for the first time.
 *
 * Every write first re-reads the file and compares it with the text this hook
 * last read or wrote (`diskSource`, which is the raw file text, not the
 * re-serialized deck). A difference means something else changed the file (an
 * AI skill, git, another editor), so the save stops with a `conflict` for the
 * caller to resolve instead of silently overwriting it. That check is what
 * makes autosave safe to leave on.
 *
 * Autosave writes after `AUTOSAVE_IDLE_MS` without edits (or at most
 * `AUTOSAVE_MAX_WAIT_MS` after the first unsaved edit, so continuous typing
 * still gets saved), and flushes when the window loses focus or is hidden. It
 * pauses while a conflict is unresolved, and after a failed write it backs off
 * (doubling, capped) rather than retrying on every keystroke.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Deck } from '@emiljs/core';
import type { StorageAdapter } from './storage/adapter.js';
import { readDeckText, saveDeckFolder } from './storage/deckFolder.js';

export const AUTOSAVE_IDLE_MS = 2000;
export const AUTOSAVE_MAX_WAIT_MS = 15_000;
const AUTOSAVE_MAX_BACKOFF_MS = 60_000;

export type SaveState = 'clean' | 'dirty' | 'saving' | 'error' | 'conflict';

export type SaveResult =
  | { status: 'saved' }
  /** The deck matches what was last saved; nothing was written. */
  | { status: 'unchanged' }
  /** No folder has been adopted, so there is nowhere to write. */
  | { status: 'no-folder' }
  /** The file on disk is not what this editor last read or wrote; nothing was written. */
  | { status: 'conflict' }
  | { status: 'error'; message: string };

export interface SaveOptions {
  /** Skip the on-disk check and write regardless (the conflict dialog's Overwrite). */
  overwrite?: boolean;
  /** Do not call `onConflict` if the check fails (the caller is handling it). */
  notifyConflict?: boolean;
}

export interface DocumentPersistence {
  saveState: SaveState;
  isDirty: boolean;
  /** Write the deck back to its file; concurrent calls share one write. */
  save: (options?: SaveOptions) => Promise<SaveResult>;
  /**
   * Record `source` (a `serialize(deck)` result) as the saved state, e.g.
   * after opening a file. `null` means the file does not exist yet.
   * `diskText` is the file's raw text when that differs from `source` (an
   * opened file the editor would format differently); it defaults to `source`.
   */
  markSaved: (source: string | null, diskText?: string | null) => void;
}

export function useDocumentPersistence({
  deck,
  source,
  adapter,
  fileName,
  autosave = false,
  autosavePaused = false,
  onConflict,
  onAutosaveError,
}: {
  deck: Deck;
  /** `serialize(deck)`, passed in because the caller already memoizes it. */
  source: string;
  adapter: StorageAdapter | null;
  fileName: string;
  /** Write unsaved changes automatically (see the module comment). */
  autosave?: boolean;
  /** Hold autosave off for now (present mode, a dialog that is mid-decision). */
  autosavePaused?: boolean;
  /** A save found the file changed on disk. */
  onConflict?: () => void;
  /** The first failed autosave of a streak, for the caller to surface. */
  onAutosaveError?: (message: string) => void;
}): DocumentPersistence {
  const [savedSource, setSavedSource] = useState<string | null>(source);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [conflict, setConflict] = useState(false);
  // Bumped when a write attempt ends, so the autosave timer is rescheduled
  // (with its backoff) even if React batched the saving flag's flip away.
  const [attempts, setAttempts] = useState(0);

  // Read through a ref so `save` keeps one identity: it is called from native
  // menu event listeners and timers, which would otherwise re-subscribe on
  // every edit.
  const latest = useRef({
    deck,
    source,
    adapter,
    fileName,
    savedSource,
    autosave,
    autosavePaused,
    conflict,
    onConflict,
    onAutosaveError,
  });
  useEffect(() => {
    latest.current = {
      deck,
      source,
      adapter,
      fileName,
      savedSource,
      autosave,
      autosavePaused,
      conflict,
      onConflict,
      onAutosaveError,
    };
  });
  const inFlight = useRef<Promise<SaveResult> | null>(null);
  /** The file's text as of the last read or write; what the conflict check compares against. */
  const diskSource = useRef<string | null>(source);
  const failures = useRef(0);
  const dirtySince = useRef<number | null>(null);

  const markSaved = useCallback(
    (next: string | null, diskText?: string | null): void => {
      latest.current.savedSource = next;
      diskSource.current = diskText === undefined ? next : diskText;
      failures.current = 0;
      setSavedSource(next);
      setFailed(false);
      setConflict(false);
    },
    [],
  );

  const save = useCallback((options: SaveOptions = {}): Promise<SaveResult> => {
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
        if (!options.overwrite) {
          const onDisk = await readDeckText(adapter, fileName);
          if (onDisk !== diskSource.current) {
            setConflict(true);
            if (options.notifyConflict !== false) latest.current.onConflict?.();
            return { status: 'conflict' };
          }
        }
        await saveDeckFolder(adapter, deck, fileName);
        // The snapshot taken above, not whatever the deck is by now: an edit
        // made while the write was in flight must stay dirty.
        latest.current.savedSource = source;
        diskSource.current = source;
        failures.current = 0;
        dirtySince.current = null;
        setSavedSource(source);
        setConflict(false);
        return { status: 'saved' };
      } catch (err) {
        failures.current += 1;
        setFailed(true);
        return {
          status: 'error',
          message: err instanceof Error ? err.message : String(err),
        };
      } finally {
        setSaving(false);
        setAttempts((n) => n + 1);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, []);

  /** An autosave attempt; surfaces only the first failure of a streak. */
  const autosaveNow = useCallback((): void => {
    void save().then((result) => {
      if (result.status === 'error' && failures.current === 1) {
        latest.current.onAutosaveError?.(result.message);
      }
    });
  }, [save]);

  const isDirty = savedSource === null || savedSource !== source;
  const canAutosave =
    autosave &&
    !autosavePaused &&
    adapter !== null &&
    isDirty &&
    !conflict &&
    !saving;

  // Debounced autosave: restarted by every edit, bounded by the max wait.
  useEffect(() => {
    if (!isDirty) dirtySince.current = null;
    if (!canAutosave) return;
    const now = Date.now();
    dirtySince.current ??= now;
    const backoff =
      failures.current > 0
        ? Math.min(
            AUTOSAVE_IDLE_MS * 2 ** failures.current,
            AUTOSAVE_MAX_BACKOFF_MS,
          )
        : 0;
    const untilMaxWait = dirtySince.current + AUTOSAVE_MAX_WAIT_MS - now;
    const delay = Math.max(
      backoff,
      Math.min(AUTOSAVE_IDLE_MS, untilMaxWait),
      0,
    );
    const timer = setTimeout(autosaveNow, delay);
    return () => clearTimeout(timer);
  }, [source, isDirty, canAutosave, attempts, autosaveNow]);

  // Leaving the window is the moment unsaved work is most at risk, so flush
  // right away instead of waiting out the debounce (unless a previous attempt
  // just failed, which would only repeat the failure).
  useEffect(() => {
    function flush(): void {
      const l = latest.current;
      const dirty = l.savedSource === null || l.savedSource !== l.source;
      if (
        !l.autosave ||
        l.autosavePaused ||
        !l.adapter ||
        !dirty ||
        l.conflict ||
        failures.current > 0
      ) {
        return;
      }
      autosaveNow();
    }
    function onVisibility(): void {
      if (document.visibilityState === 'hidden') flush();
    }
    window.addEventListener('blur', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [autosaveNow]);

  const saveState: SaveState = saving
    ? 'saving'
    : !isDirty
      ? 'clean'
      : conflict
        ? 'conflict'
        : failed
          ? 'error'
          : 'dirty';

  return { saveState, isDirty, save, markSaved };
}
