/**
 * The recent-decks list as React state (issue #167), persisted in `AppPrefs`.
 *
 * Every change is a read-modify-write on the stored list, run one at a time,
 * so a deck recorded during launch (session restore) before the first read
 * has finished cannot overwrite the stored list with a one-entry one.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getAppPrefs } from './appPrefs.js';
import type { AppPrefs } from './appPrefs.js';
import {
  addRecent,
  folderLabel,
  normalizeRecents,
  removeRecent,
} from './storage/recents.js';
import type { RecentEntry } from './storage/recents.js';

const RECENTS_KEY = 'recents';

export function useRecents(prefs: AppPrefs = getAppPrefs()): {
  recents: RecentEntry[];
  /** False until the stored list has been read. */
  loaded: boolean;
  record: (path: string, file: string) => void;
  remove: (entry: RecentEntry) => void;
  clear: () => void;
} {
  const [recents, setRecents] = useState<RecentEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const update = useCallback(
    (change: (list: RecentEntry[]) => RecentEntry[]): Promise<void> => {
      queue.current = queue.current.then(async () => {
        const stored = normalizeRecents(
          await prefs.get<unknown>(RECENTS_KEY).catch(() => undefined),
        );
        const next = change(stored);
        setRecents(next);
        await prefs.set(RECENTS_KEY, next).catch(() => {});
      });
      return queue.current;
    },
    [prefs],
  );

  useEffect(() => {
    void update((list) => list).then(() => setLoaded(true));
  }, [update]);

  const record = useCallback(
    (path: string, file: string): void => {
      void update((list) =>
        addRecent(list, {
          kind: 'folder',
          path,
          file,
          label: folderLabel(path),
          lastOpened: Date.now(),
        }),
      );
    },
    [update],
  );

  const remove = useCallback(
    (entry: RecentEntry): void => {
      void update((list) => removeRecent(list, entry));
    },
    [update],
  );

  const clear = useCallback((): void => {
    void update(() => []);
  }, [update]);

  return { recents, loaded, record, remove, clear };
}
