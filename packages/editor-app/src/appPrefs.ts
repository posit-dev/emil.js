/**
 * App-level preferences (issue #145's autosave toggle; recents and "reopen the
 * last deck" build on it, #167, #353): settings that belong to the editor
 * rather than to any one deck folder (`.emiljs/editor.json` is per-folder).
 *
 * Callers see only `AppPrefs`, so the desktop shell can persist through
 * `tauri-plugin-store` (a JSON file in the app's data directory) while a plain
 * browser tab falls back to `localStorage`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isTauriRuntime } from './storage/tauriAdapter.js';

export interface AppPrefs {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
}

const LOCAL_STORAGE_PREFIX = 'emiljs-editor:';

/** `localStorage`-backed prefs (browser tab, and the fallback if the store plugin is unavailable). */
export function createLocalStoragePrefs(): AppPrefs {
  return {
    async get<T>(key: string): Promise<T | undefined> {
      try {
        const raw = localStorage.getItem(LOCAL_STORAGE_PREFIX + key);
        return raw === null ? undefined : (JSON.parse(raw) as T);
      } catch {
        return undefined;
      }
    },
    async set<T>(key: string, value: T): Promise<void> {
      try {
        localStorage.setItem(LOCAL_STORAGE_PREFIX + key, JSON.stringify(value));
      } catch {
        // Storage full or disabled: the preference just does not persist.
      }
    },
  };
}

/** `tauri-plugin-store`-backed prefs; the plugin is imported lazily so a browser build never loads it. */
export function createTauriStorePrefs(): AppPrefs {
  const storePromise = import('@tauri-apps/plugin-store').then(
    ({ LazyStore }) => new LazyStore('prefs.json'),
  );
  return {
    async get<T>(key: string): Promise<T | undefined> {
      return (await (await storePromise).get<T>(key)) ?? undefined;
    },
    async set<T>(key: string, value: T): Promise<void> {
      const store = await storePromise;
      await store.set(key, value);
      await store.save();
    },
  };
}

let shared: AppPrefs | null = null;

/** The prefs for this runtime, created on first use. */
export function getAppPrefs(): AppPrefs {
  shared ??= isTauriRuntime()
    ? createTauriStorePrefs()
    : createLocalStoragePrefs();
  return shared;
}

/**
 * One preference as React state. `loaded` is false until the stored value (if
 * any) has been read, so a caller can avoid acting on the default in the
 * meantime. Updates apply immediately and persist in the background.
 */
export function usePref<T>(
  key: string,
  fallback: T,
  prefs: AppPrefs = getAppPrefs(),
): [value: T, setValue: (next: T) => void, loaded: boolean] {
  const [value, setLocal] = useState<T>(fallback);
  const [loaded, setLoaded] = useState(false);
  const touched = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void prefs
      .get<T>(key)
      .catch(() => undefined)
      .then((stored) => {
        if (cancelled) return;
        // A choice made before the read finished wins over the stored one.
        if (stored !== undefined && !touched.current) setLocal(stored);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [key, prefs]);

  const setValue = useCallback(
    (next: T): void => {
      touched.current = true;
      setLocal(next);
      setLoaded(true);
      void prefs.set(key, next).catch(() => {});
    },
    [key, prefs],
  );

  return [value, setValue, loaded];
}
