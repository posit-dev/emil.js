/**
 * The storage abstraction (plan Layer 4): everything above this interface
 * (the canvas, the document model, the folder<->deck logic in deckFolder.ts)
 * is storage-agnostic. `TauriStorageAdapter` (Phase 3) is the first real
 * implementation; a browser-storage adapter (OPFS/IndexedDB/File System
 * Access API) is later-phase work, not built yet.
 */
export interface StorageAdapter {
  /** Every relative file path under the deck's folder root, recursively. */
  listFiles(): Promise<string[]>;
  /** Read one file's raw bytes, given a path relative to the folder root. */
  readFile(path: string): Promise<Uint8Array>;
  /** Write raw bytes to one file, given a path relative to the folder root. */
  writeFile(path: string, data: Uint8Array): Promise<void>;
}
