/**
 * Custom guide lines (issue #170) are editor-only, per deck folder: they live
 * under the `guides` key of `.emiljs/editor.json` (`editorConfig.ts`), never in
 * `deck.md`, so they add nothing to the contract. Without an open folder there
 * is nowhere to save, so they just live in memory for the session.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Guide } from '@emiljs/editor';
import type { StorageAdapter } from './adapter.js';
import {
  loadEditorConfig,
  saveEditorConfig,
  type EditorConfig,
} from './editorConfig.js';

/** The `editor.json` key the guides are stored under. */
export const GUIDES_CONFIG_KEY = 'guides';

/** The guides in a parsed config value, dropping anything that is not a well-formed guide. */
export function parseGuides(value: unknown): Guide[] {
  if (!Array.isArray(value)) return [];
  const out: Guide[] = [];
  for (const item of value) {
    if (item === null || typeof item !== 'object') continue;
    const { axis, at } = item as Record<string, unknown>;
    if (
      (axis === 'x' || axis === 'y') &&
      typeof at === 'number' &&
      Number.isFinite(at)
    ) {
      out.push({ axis, at });
    }
  }
  return out;
}

/** `config` with `guides` set, or the key removed when there are none. */
export function withGuides(
  config: EditorConfig,
  guides: Guide[],
): EditorConfig {
  const next = { ...config };
  if (guides.length > 0) next[GUIDES_CONFIG_KEY] = guides;
  else delete next[GUIDES_CONFIG_KEY];
  return next;
}

/**
 * The open folder's guides as React state. Loaded when the folder changes; a
 * change made before the read finishes wins over the stored value. Writes are
 * serialized and each re-reads the file first, so other keys in `editor.json`
 * are kept. Persisting is best effort: a failed write leaves the in-memory
 * guides as they are.
 */
export function useGuides(
  adapter: StorageAdapter | null | undefined,
): [guides: Guide[], setGuides: (next: Guide[]) => void] {
  const [guides, setLocal] = useState<Guide[]>([]);
  const touched = useRef(false);
  const adapterRef = useRef(adapter);
  adapterRef.current = adapter;
  const writes = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    touched.current = false;
    setLocal([]);
    if (!adapter) return;
    let cancelled = false;
    void loadEditorConfig(adapter).then((config) => {
      if (cancelled || touched.current) return;
      setLocal(parseGuides(config[GUIDES_CONFIG_KEY]));
    });
    return () => {
      cancelled = true;
    };
  }, [adapter]);

  const setGuides = useCallback((next: Guide[]): void => {
    touched.current = true;
    setLocal(next);
    const target = adapterRef.current;
    if (!target) return;
    writes.current = writes.current
      .then(async () => {
        const config = await loadEditorConfig(target);
        // Don't create the file just to record "no guides".
        if (next.length === 0 && !(GUIDES_CONFIG_KEY in config)) return;
        await saveEditorConfig(target, withGuides(config, next));
      })
      .catch(() => {});
  }, []);

  return [guides, setGuides];
}
