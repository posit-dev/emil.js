/**
 * A small per-folder sidecar file for editor-only UI state that doesn't
 * belong in `deck.md` (issue #229) -- e.g. a future hidden-element id list,
 * an "active file" pointer (issue #226), or panel layout. This module only
 * knows how to read/write the JSON blob; it defines no fields of its own, so
 * later PRs can add whichever keys a given feature needs without touching
 * this file.
 *
 * Degrades gracefully like `openDeckFolder`: a folder with no config file
 * (or an unparseable one) just yields `{}`, the same as a folder that never
 * had one.
 */
import type { StorageAdapter } from './adapter.js';

/** The sidecar file's path, relative to the deck folder root. Namespaced under a dot-folder so it reads as tooling state, not deck content. */
export const EDITOR_CONFIG_FILENAME = '.emiljs/editor.json';

/** Editor-only UI state. Deliberately an open bag: each feature that needs a slot adds its own key. */
export type EditorConfig = Record<string, unknown>;

const decoder = new TextDecoder();
const encoder = new TextEncoder();

/** Read and parse `EDITOR_CONFIG_FILENAME`, or `{}` if it's missing or not a JSON object. */
export async function loadEditorConfig(
  adapter: StorageAdapter,
): Promise<EditorConfig> {
  let bytes: Uint8Array;
  try {
    bytes = await adapter.readFile(EDITOR_CONFIG_FILENAME);
  } catch {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(decoder.decode(bytes));
    return parsed !== null &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed)
      ? (parsed as EditorConfig)
      : {};
  } catch {
    return {};
  }
}

/** Serialize `config` and write it to `EDITOR_CONFIG_FILENAME` in the adapter's folder. */
export async function saveEditorConfig(
  adapter: StorageAdapter,
  config: EditorConfig,
): Promise<void> {
  await adapter.writeFile(
    EDITOR_CONFIG_FILENAME,
    encoder.encode(`${JSON.stringify(config, null, 2)}\n`),
  );
}

/** Per adapter, the tail of its queued updates (see `updateEditorConfig`). */
const updateQueues = new WeakMap<StorageAdapter, Promise<void>>();

/**
 * Change one slice of the config without clobbering the rest: re-reads the file,
 * hands it to `update`, and saves what that returns (`null` means leave the
 * file alone, so a no-op never creates it). Updates to the same folder run one
 * after another, so two features writing their own keys (guides, view settings)
 * can't lose each other's change to an interleaved read-modify-write. Best
 * effort: a failed write is swallowed and never blocks the next one.
 */
export function updateEditorConfig(
  adapter: StorageAdapter,
  update: (config: EditorConfig) => EditorConfig | null,
): Promise<void> {
  const run = (updateQueues.get(adapter) ?? Promise.resolve())
    .then(async () => {
      const next = update(await loadEditorConfig(adapter));
      if (next) await saveEditorConfig(adapter, next);
    })
    .catch(() => {});
  updateQueues.set(adapter, run);
  return run;
}
