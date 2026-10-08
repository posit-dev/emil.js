/**
 * The recent-decks list (issue #167) and the last-session record (issue #353):
 * pure helpers over plain data, persisted by `useRecents`/`App` through
 * `AppPrefs`. Kept free of React and Tauri so the list rules (dedupe, cap,
 * validating whatever an older or hand-edited prefs file holds) are unit
 * testable.
 *
 * Entries are tagged with `kind` so web storage (OPFS project names, File
 * System Access handles) can join the list later without a migration; only
 * `folder` (a path on the desktop filesystem) exists today.
 */

export interface RecentEntry {
  kind: 'folder';
  /** Absolute folder path. */
  path: string;
  /** The deck file inside it (issue #226: a folder can hold several). */
  file: string;
  /** Display name: the folder's own name. */
  label: string;
  /** Epoch milliseconds of the last time it was opened or saved into. */
  lastOpened: number;
}

export const MAX_RECENTS = 10;

/** The folder's own name, for display (`/a/b/talk/` becomes `talk`). */
export function folderLabel(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}

/** Whether two entries are the same deck: same folder and same file. */
function sameDeck(a: { path: string; file: string }, b: typeof a): boolean {
  return a.path === b.path && a.file === b.file;
}

/** `entry` moved (or added) to the top, deduplicated by folder and file, and capped. */
export function addRecent(
  list: RecentEntry[],
  entry: RecentEntry,
): RecentEntry[] {
  return [entry, ...list.filter((other) => !sameDeck(other, entry))].slice(
    0,
    MAX_RECENTS,
  );
}

export function removeRecent(
  list: RecentEntry[],
  target: { path: string; file: string },
): RecentEntry[] {
  return list.filter((entry) => !sameDeck(entry, target));
}

/** Keep only well-formed entries from whatever the prefs store returned. */
export function normalizeRecents(raw: unknown): RecentEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentEntry[] = [];
  for (const item of raw as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { kind, path, file, label, lastOpened } = item as Record<
      string,
      unknown
    >;
    if (kind !== 'folder') continue;
    if (typeof path !== 'string' || path === '') continue;
    if (typeof file !== 'string' || file === '') continue;
    out.push({
      kind,
      path,
      file,
      label: typeof label === 'string' && label ? label : folderLabel(path),
      lastOpened: typeof lastOpened === 'number' ? lastOpened : 0,
    });
  }
  return out.slice(0, MAX_RECENTS);
}

/** A stable key for an entry, for React lists and the missing-entry set. */
export function recentKey(entry: { path: string; file: string }): string {
  return `${entry.path}\u0000${entry.file}`;
}

/** What to reopen on the next launch (issue #353). */
export interface SessionState {
  path: string;
  file: string;
  /** Slide index the user was on. */
  index: number;
  sidebar: 'slides' | 'elements';
}

/** The stored session, or null when absent or malformed. */
export function normalizeSession(raw: unknown): SessionState | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { path, file, index, sidebar } = raw as Record<string, unknown>;
  if (typeof path !== 'string' || path === '') return null;
  if (typeof file !== 'string' || file === '') return null;
  return {
    path,
    file,
    index:
      typeof index === 'number' && Number.isInteger(index) && index >= 0
        ? index
        : 0,
    sidebar: sidebar === 'elements' ? 'elements' : 'slides',
  };
}
