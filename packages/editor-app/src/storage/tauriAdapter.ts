/**
 * The desktop `StorageAdapter` (Phase 3, plan Layer 4 "Local FS adapter
 * (desktop)"): native filesystem access via Tauri's fs/dialog plugins,
 * scoped to whichever folder the user opens through the native picker. No
 * bespoke Rust commands are needed; `tauri-plugin-fs`/`tauri-plugin-dialog`
 * (registered in `src-tauri/src/main.rs`, permissioned in
 * `src-tauri/capabilities/default.json`) already cover read/write/list/pick.
 */
import { basename, dirname, join, normalize, sep } from '@tauri-apps/api/path';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  mkdir,
  readDir,
  readFile,
  remove,
  rename,
  writeFile,
} from '@tauri-apps/plugin-fs';
import type { StorageAdapter } from './adapter.js';

/** True when running inside the Tauri desktop shell rather than a plain browser tab. */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export class TauriStorageAdapter implements StorageAdapter {
  constructor(readonly root: string) {}

  async listFiles(): Promise<string[]> {
    const out: string[] = [];
    const walk = async (dir: string, prefix: string): Promise<void> => {
      const entries = await readDir(dir);
      for (const entry of entries) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory) {
          await walk(await join(dir, entry.name), rel);
        } else {
          out.push(rel);
        }
      }
    };
    await walk(this.root, '');
    return out.sort();
  }

  async listTopLevelFiles(): Promise<string[]> {
    const entries = await readDir(this.root);
    return entries
      .filter((entry) => !entry.isDirectory)
      .map((entry) => entry.name)
      .sort();
  }

  async readFile(path: string): Promise<Uint8Array> {
    return readFile(await join(this.root, path));
  }

  async writeFile(path: string, data: Uint8Array): Promise<void> {
    const dest = await join(this.root, path);
    // Nested destinations (`assets/<name>`, or the editor-config sidecar
    // under `.emiljs/`, issue #229) need their parent directory created
    // first; `recursive: true` is a no-op once it already exists.
    await mkdir(await dirname(dest), { recursive: true });
    // Atomic: write a sibling temp file, then rename it over the target, so a
    // crash or full disk mid-write leaves the old file intact instead of a
    // truncated one (the deck is the only copy of the author's work).
    const temp = `${dest}.emiljs-tmp`;
    try {
      await writeFile(temp, data);
      await rename(temp, dest);
    } catch (err) {
      await remove(temp).catch(() => {});
      throw err;
    }
  }
}

/** Prompt the user to pick a folder via the native dialog; null if cancelled. */
export async function pickFolder(): Promise<TauriStorageAdapter | null> {
  const dir = await open({ directory: true, multiple: false });
  return typeof dir === 'string' ? new TauriStorageAdapter(dir) : null;
}

/** A deck file chosen in the native save dialog: its folder, adopted as an adapter, and the file name within it. */
export interface SaveLocation {
  adapter: TauriStorageAdapter;
  fileName: string;
}

/**
 * Prompt for where to save a deck (Save As, New deck) via the native save
 * dialog, which also asks before replacing an existing file. A name without
 * `.md` gets it appended, since the folder's decks are found by that extension.
 * Null if cancelled.
 */
export async function pickSaveLocation(
  defaultName: string,
  defaultFolder?: string,
): Promise<SaveLocation | null> {
  const defaultPath = defaultFolder
    ? await join(defaultFolder, defaultName)
    : defaultName;
  const picked = await save({
    defaultPath,
    filters: [{ name: 'Deck', extensions: ['md'] }],
  });
  if (typeof picked !== 'string') return null;
  const name = await basename(picked);
  return {
    adapter: new TauriStorageAdapter(await dirname(picked)),
    fileName: name.endsWith('.md') ? name : `${name}.md`,
  };
}

/** Deck-relative subfolder that image inserts are copied into (matches the CLI build's `assets/` output-copying convention, `packages/cli/src/commands/build.ts`). */
const ASSETS_DIR = 'assets';

/** The next unused `<stem>-<n><ext>` path relative to a folder's own file list, or `path` itself if it isn't already taken. */
async function uniqueFileName(
  adapter: StorageAdapter,
  path: string,
): Promise<string> {
  const existing = new Set(await adapter.listFiles());
  if (!existing.has(path)) return path;
  const dot = path.lastIndexOf('.');
  const stem = dot === -1 ? path : path.slice(0, dot);
  const ext = dot === -1 ? '' : path.slice(dot);
  let i = 1;
  let candidate = `${stem}-${i}${ext}`;
  while (existing.has(candidate)) {
    i += 1;
    candidate = `${stem}-${i}${ext}`;
  }
  return candidate;
}

/** Write `data` under `assets/<name>` (uniquified on a collision), returning the deck-relative path it was actually saved as. */
async function copyIntoFolder(
  adapter: StorageAdapter,
  name: string,
  data: Uint8Array,
): Promise<string> {
  const destPath = await uniqueFileName(adapter, `${ASSETS_DIR}/${name}`);
  await adapter.writeFile(destPath, data);
  return destPath;
}

/** File extension (no dot) for an image MIME type, used to name a clipboard paste that arrives with no filename. */
const MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

/**
 * Copy an in-memory image -- a dropped `File` (issue #151) or a pasted `Blob`
 * (issue #163) -- into the deck folder's `assets/` subfolder, suffixing the
 * name on a collision rather than overwriting an existing file (same rule as
 * `pickBackgroundImage`'s copy-from-outside-the-folder branch, just fed by
 * bytes already in memory instead of a dialog-picked disk path). A `File`
 * keeps its own name; a bare `Blob` (clipboard paste rarely carries one) gets
 * a timestamp-based name with the extension inferred from `mimeType`.
 * Returns the path relative to the folder root (e.g. `assets/photo.png`).
 */
export async function importImageFile(
  adapter: StorageAdapter,
  file: File | Blob,
  mimeType: string,
): Promise<string> {
  const data = new Uint8Array(await file.arrayBuffer());
  const name =
    file instanceof File && file.name
      ? file.name
      : `pasted-image-${Date.now()}.${MIME_EXTENSIONS[mimeType] ?? 'png'}`;
  return copyIntoFolder(adapter, name, data);
}

/**
 * Prompt for an image file via the native dialog (unrestricted: anywhere on
 * disk, issue #136) and resolve it to a path relative to the deck folder,
 * suitable for `url(...)` in a slide's `background`. A file already inside the
 * folder resolves to its existing relative path unchanged (including one
 * already under `assets/`); one from outside gets copied into the folder's
 * `assets/` subfolder (matching the CLI build's `assets/` output-copying
 * convention, `packages/cli/src/commands/build.ts`), suffixing the name on a
 * collision rather than overwriting an existing file. Returns `null` if the
 * dialog is cancelled.
 */
export async function pickBackgroundImage(
  adapter: TauriStorageAdapter,
): Promise<string | null> {
  const picked = await open({
    multiple: false,
    filters: [
      {
        name: 'Images',
        extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'],
      },
    ],
  });
  if (typeof picked !== 'string') return null;

  const root = await normalize(adapter.root);
  const pickedPath = await normalize(picked);
  const separator = await sep();
  const prefix = root.endsWith(separator) ? root : root + separator;

  if (pickedPath.startsWith(prefix)) {
    return pickedPath.slice(prefix.length).split(separator).join('/');
  }

  const data = await readFile(pickedPath);
  return copyIntoFolder(adapter, await basename(pickedPath), data);
}
