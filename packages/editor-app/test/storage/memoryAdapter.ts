/**
 * An in-memory `StorageAdapter` test double: proves the folder<->document
 * round-trip in `deckFolder.ts` without a real Tauri IPC bridge (which can't
 * run in this headless test environment).
 */
import type { StorageAdapter } from '../../src/storage/adapter.js';

export class MemoryStorageAdapter implements StorageAdapter {
  private readonly files = new Map<string, Uint8Array>();

  constructor(seed: Record<string, string> = {}) {
    for (const [path, text] of Object.entries(seed)) {
      this.files.set(path, new TextEncoder().encode(text));
    }
  }

  readonly label = 'memory';

  async resolveUrl(path: string): Promise<string> {
    return `memory://${path}`;
  }

  async listFiles(): Promise<string[]> {
    return [...this.files.keys()].sort();
  }

  async listTopLevelFiles(): Promise<string[]> {
    return [...this.files.keys()].filter((path) => !path.includes('/')).sort();
  }

  async readFile(path: string): Promise<Uint8Array> {
    const data = this.files.get(path);
    if (!data) throw new Error(`MemoryStorageAdapter: no file at ${path}`);
    return data;
  }

  async writeFile(path: string, data: Uint8Array): Promise<void> {
    this.files.set(path, data);
  }

  async deleteFile(path: string): Promise<void> {
    this.files.delete(path);
  }
}
