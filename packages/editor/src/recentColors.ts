/**
 * Recent-colors history shared by every `ColorPicker` (issue #175). Kept in
 * `localStorage` so it survives reloads; storage failures (private mode,
 * jsdom without storage) degrade to an in-memory list.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'emiljs-recent-colors';
const MAX_RECENT = 10;

let memory: string[] | null = null;
const listeners = new Set<() => void>();

function load(): string[] {
  if (memory) return memory;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    memory = Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === 'string')
      : [];
  } catch {
    memory = [];
  }
  return memory;
}

/** Push a color to the front of the history (deduped, capped). */
export function addRecentColor(color: string): void {
  const next = [color, ...load().filter((c) => c !== color)].slice(
    0,
    MAX_RECENT,
  );
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // keep the in-memory copy
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useRecentColors(): string[] {
  return useSyncExternalStore(subscribe, load, load);
}

/** Test hook: forget the cached history. */
export function resetRecentColors(): void {
  memory = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}
