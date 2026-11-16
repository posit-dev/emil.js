/**
 * The storage abstraction (plan Layer 4): everything above this interface
 * (the canvas, the document model, the folder<->deck logic in deckFolder.ts)
 * is storage-agnostic. `TauriStorageAdapter` (Phase 3) is the first real
 * implementation; a browser-storage adapter (OPFS/IndexedDB/File System
 * Access API) is later-phase work, not built yet.
 */
/** The slice of an adapter that turns a deck-relative path into a URL the webview can load. */
export interface UrlResolver {
  /**
   * A URL the webview can load the file at `path` (relative to the folder
   * root) from: Tauri's asset protocol on desktop, an object URL made from the
   * file's bytes in a browser. Does not check that the file exists.
   */
  resolveUrl(path: string): Promise<string>;
}

export interface StorageAdapter extends UrlResolver {
  /** Where the deck lives, for people: the folder's path on desktop. Shown in status text. */
  readonly label: string;
  /** Every relative file path under the deck's folder root, recursively. */
  listFiles(): Promise<string[]>;
  /**
   * File names directly in the folder root, one level deep only. Used to find
   * sibling deck `.md` files (issue #226) without descending into a folder's
   * `node_modules`, `dist`, or other large/unrelated subdirectories the way
   * `listFiles`'s full recursive walk would.
   */
  listTopLevelFiles(): Promise<string[]>;
  /** Read one file's raw bytes, given a path relative to the folder root. */
  readFile(path: string): Promise<Uint8Array>;
  /** Write raw bytes to one file, given a path relative to the folder root. */
  writeFile(path: string, data: Uint8Array): Promise<void>;
  /** Delete one file, given a path relative to the folder root. Used to clean up unreferenced assets (issue #356). */
  deleteFile(path: string): Promise<void>;
}
