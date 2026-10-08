/**
 * Runs the shared conformance suite against `MemoryStorageAdapter` and against
 * `TauriStorageAdapter` on top of a stateful fake of the plugin-fs calls it
 * makes (the real ones need a Tauri IPC bridge). The OPFS and File System
 * Access adapters (#113, #115) join this list when they exist.
 */
import { beforeEach, vi } from 'vitest';
import { TauriStorageAdapter } from '../../src/storage/tauriAdapter.js';
import { describeStorageAdapter } from './describeStorageAdapter.js';
import { MemoryStorageAdapter } from './memoryAdapter.js';

const fake = vi.hoisted(() => {
  const files = new Map<string, Uint8Array>();
  const dirs = new Set<string>();
  const parent = (path: string): string =>
    path.split('/').slice(0, -1).join('/');
  return {
    files,
    dirs,
    parent,
    reset(): void {
      files.clear();
      dirs.clear();
      dirs.add('/deck');
    },
  };
});

vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: async (dir: string) => {
    if (!fake.dirs.has(dir)) throw new Error(`no such directory ${dir}`);
    const entries = new Map<string, boolean>();
    for (const path of fake.files.keys()) {
      if (fake.parent(path) === dir) entries.set(path.split('/').pop()!, false);
    }
    for (const path of fake.dirs) {
      if (fake.parent(path) === dir) entries.set(path.split('/').pop()!, true);
    }
    return [...entries].map(([name, isDirectory]) => ({ name, isDirectory }));
  },
  readFile: async (path: string) => {
    const data = fake.files.get(path);
    if (!data) throw new Error(`no such file ${path}`);
    return data;
  },
  writeFile: async (path: string, data: Uint8Array) => {
    if (!fake.dirs.has(fake.parent(path))) {
      throw new Error(`no such directory ${fake.parent(path)}`);
    }
    fake.files.set(path, data);
  },
  mkdir: async (path: string) => {
    const parts = path.split('/');
    for (let i = 2; i <= parts.length; i += 1) {
      fake.dirs.add(parts.slice(0, i).join('/'));
    }
  },
  rename: async (from: string, to: string) => {
    const data = fake.files.get(from);
    if (!data) throw new Error(`no such file ${from}`);
    fake.files.delete(from);
    fake.files.set(to, data);
  },
  remove: async (path: string) => {
    fake.files.delete(path);
  },
  stat: async () => {
    throw new Error('not used here');
  },
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn() }));
vi.mock('@tauri-apps/api/path', () => ({
  join: async (...parts: string[]) => parts.join('/'),
  dirname: async (path: string) => fake.parent(path),
  basename: async (path: string) => path.split('/').pop()!,
  normalize: async (path: string) => path,
  sep: async () => '/',
}));
vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (path: string) => `asset://localhost/${path}`,
}));

beforeEach(() => {
  fake.reset();
});

describeStorageAdapter(
  'MemoryStorageAdapter',
  () => new MemoryStorageAdapter(),
);
describeStorageAdapter(
  'TauriStorageAdapter (faked plugin-fs)',
  () => new TauriStorageAdapter('/deck'),
);
