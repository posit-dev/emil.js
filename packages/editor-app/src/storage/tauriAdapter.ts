/**
 * The desktop `StorageAdapter` (Phase 3, plan Layer 4 "Local FS adapter
 * (desktop)"): native filesystem access via Tauri's fs/dialog plugins,
 * scoped to whichever folder the user opens through the native picker. No
 * bespoke Rust commands are needed; `tauri-plugin-fs`/`tauri-plugin-dialog`
 * (registered in `src-tauri/src/main.rs`, permissioned in
 * `src-tauri/capabilities/default.json`) already cover read/write/list/pick.
 */
import { join } from '@tauri-apps/api/path';
import { open } from '@tauri-apps/plugin-dialog';
import { readDir, readFile, writeFile } from '@tauri-apps/plugin-fs';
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

  async readFile(path: string): Promise<Uint8Array> {
    return readFile(await join(this.root, path));
  }

  async writeFile(path: string, data: Uint8Array): Promise<void> {
    await writeFile(await join(this.root, path), data);
  }
}

/** Prompt the user to pick a folder via the native dialog; null if cancelled. */
export async function pickFolder(): Promise<TauriStorageAdapter | null> {
  const dir = await open({ directory: true, multiple: false });
  return typeof dir === 'string' ? new TauriStorageAdapter(dir) : null;
}
