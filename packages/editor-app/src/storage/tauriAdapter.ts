/**
 * The desktop `StorageAdapter` (Phase 3, plan Layer 4 "Local FS adapter
 * (desktop)"): native filesystem access via Tauri's fs/dialog plugins,
 * scoped to whichever folder the user opens through the native picker. No
 * bespoke Rust commands are needed; `tauri-plugin-fs`/`tauri-plugin-dialog`
 * (registered in `src-tauri/src/main.rs`, permissioned in
 * `src-tauri/capabilities/default.json`) already cover read/write/list/pick.
 */
import { convertFileSrc } from '@tauri-apps/api/core';
import { basename, dirname, join, normalize, sep } from '@tauri-apps/api/path';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  mkdir,
  readDir,
  readFile,
  remove,
  rename,
  stat,
  writeFile,
} from '@tauri-apps/plugin-fs';
import type { StorageAdapter } from './adapter.js';

/** True when running inside the Tauri desktop shell rather than a plain browser tab. */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export class TauriStorageAdapter implements StorageAdapter {
  constructor(readonly root: string) {}

  get label(): string {
    return this.root;
  }

  async resolveUrl(path: string): Promise<string> {
    return convertFileSrc(await join(this.root, path));
  }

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

  async deleteFile(path: string): Promise<void> {
    await remove(await join(this.root, path));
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

/** An adapter for a folder path remembered from an earlier session (recents, session restore); the fs scope is `**`, so no prompt is needed. */
export function adapterForPath(path: string): TauriStorageAdapter {
  return new TauriStorageAdapter(path);
}

/**
 * Resolve a path the OS handed to the app (Open With, a double-clicked deck,
 * a command-line argument; issue #354): a folder opens as a folder (`file` is
 * null, the caller picks the deck), a `.md` file opens as its deck inside its
 * parent folder. Null for anything else or a path that does not exist.
 */
export async function resolveOpenedPath(
  path: string,
): Promise<{ adapter: TauriStorageAdapter; file: string | null } | null> {
  try {
    const info = await stat(path);
    if (info.isDirectory)
      return { adapter: new TauriStorageAdapter(path), file: null };
    if (info.isFile && path.toLowerCase().endsWith('.md')) {
      return {
        adapter: new TauriStorageAdapter(await dirname(path)),
        file: await basename(path),
      };
    }
  } catch {
    // Missing or unreadable: not openable.
  }
  return null;
}

/** Prompt the user to pick a folder via the native dialog; null if cancelled. */
export async function pickFolder(): Promise<TauriStorageAdapter | null> {
  const dir = await open({ directory: true, multiple: false });
  return typeof dir === 'string' ? new TauriStorageAdapter(dir) : null;
}

/**
 * Prompt for a new project folder (Save As, New deck) via the native save
 * dialog: the chosen name becomes a folder, not a file, so the deck can live
 * next to its assets and style sheets. The dialog's own overwrite prompt is
 * not relied on (it would be about a file); the caller refuses a folder that
 * already has content. Null if cancelled.
 */
export async function pickNewFolder(
  defaultName: string,
  defaultParent?: string,
): Promise<TauriStorageAdapter | null> {
  const defaultPath = defaultParent
    ? await join(defaultParent, defaultName)
    : defaultName;
  const picked = await save({ defaultPath });
  return typeof picked === 'string' ? new TauriStorageAdapter(picked) : null;
}

const ZIP_FILTERS = [{ name: 'Zip archive', extensions: ['zip'] }];

/** Ask where to save an exported project zip (issue #114); null if cancelled. */
export async function pickZipToSave(
  defaultName: string,
  defaultParent?: string,
): Promise<string | null> {
  const defaultPath = defaultParent
    ? await join(defaultParent, defaultName)
    : defaultName;
  const picked = await save({ defaultPath, filters: ZIP_FILTERS });
  return typeof picked === 'string' ? picked : null;
}

const PDF_FILTERS = [{ name: 'PDF document', extensions: ['pdf'] }];

/** Ask where to save an exported PDF (issue #146); null if cancelled. */
export async function pickPdfToSave(
  defaultName: string,
  defaultParent?: string,
): Promise<string | null> {
  const defaultPath = defaultParent
    ? await join(defaultParent, defaultName)
    : defaultName;
  const picked = await save({ defaultPath, filters: PDF_FILTERS });
  return typeof picked === 'string' ? picked : null;
}

/** Write bytes to a path the user chose in a dialog (outside any deck folder). */
export async function writeBytesAt(
  path: string,
  data: Uint8Array,
): Promise<void> {
  await writeFile(path, data);
}

/** Ask for a project zip to import and read it (issue #114); null if cancelled. */
export async function pickZipToImport(): Promise<{
  name: string;
  bytes: Uint8Array;
} | null> {
  const picked = await open({
    multiple: false,
    filters: ZIP_FILTERS,
  });
  if (typeof picked !== 'string') return null;
  return { name: await basename(picked), bytes: await readFile(picked) };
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
