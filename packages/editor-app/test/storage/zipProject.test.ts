import { strToU8, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import {
  exportProjectZip,
  importProjectZip,
  readProjectZip,
  ZipImportError,
} from '../../src/storage/zipProject.js';
import { MemoryStorageAdapter } from './memoryAdapter.js';

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 255, 128]);

async function allBytes(adapter: MemoryStorageAdapter) {
  const out: Record<string, number[]> = {};
  for (const path of await adapter.listFiles()) {
    out[path] = [...(await adapter.readFile(path))];
  }
  return out;
}

describe('export then import', () => {
  test('round trips a project between two adapters with byte-identical files', async () => {
    const source = new MemoryStorageAdapter({
      'deck.md': '# One\n\n***\n\n# Two\n',
      'talk.md': '# Another deck',
      'theme.css': 'body { color: red }',
      '.emiljs/editor.json': '{"a":1}',
      'assets/notes.txt': 'héllo, wörld',
    });
    await source.writeFile('assets/pic.png', PNG);
    await source.writeFile('fonts/a.woff2', new Uint8Array([0, 1, 2, 3, 250]));
    const target = new MemoryStorageAdapter();

    const zip = await exportProjectZip(source, 'my-talk');
    const result = await importProjectZip(zip, target);

    expect(await allBytes(target)).toEqual(await allBytes(source));
    expect(result.decks).toEqual(['deck.md', 'talk.md']);
    expect(result.fileCount).toBe(7);
  });

  test('wraps the files in one named folder, which import strips again', async () => {
    const source = new MemoryStorageAdapter({ 'deck.md': '# x' });

    const zip = await exportProjectZip(source, 'my-talk');
    const { unzipSync } = await import('fflate');

    expect(Object.keys(unzipSync(zip))).toEqual(['my-talk/deck.md']);
    expect([...readProjectZip(zip).files.keys()]).toEqual(['deck.md']);
  });

  test('leaves interrupted-write temp files out of the export', async () => {
    const source = new MemoryStorageAdapter({
      'deck.md': '# x',
      'deck.md.emiljs-tmp': 'half written',
    });

    const zip = await exportProjectZip(source, 'p');

    expect([...readProjectZip(zip).files.keys()]).toEqual(['deck.md']);
  });
});

describe('readProjectZip', () => {
  test('ignores what macOS Compress adds: __MACOSX and .DS_Store', () => {
    const zip = zipSync({
      'talk/deck.md': strToU8('# x'),
      'talk/.DS_Store': strToU8('junk'),
      '__MACOSX/talk/._deck.md': strToU8('junk'),
    });

    expect([...readProjectZip(zip).files.keys()]).toEqual(['deck.md']);
  });

  test('keeps a folder prefix when there are also top-level files', () => {
    const zip = zipSync({
      'deck.md': strToU8('# x'),
      'assets/a.png': PNG,
    });

    expect([...readProjectZip(zip).files.keys()].sort()).toEqual([
      'assets/a.png',
      'deck.md',
    ]);
  });

  test.each([
    ['a parent-directory segment', '../evil.md'],
    ['a nested parent-directory segment', 'assets/../../evil.md'],
    ['an absolute path', '/etc/evil.md'],
    ['a Windows drive path', 'C:/evil.md'],
    ['a backslash traversal', '..\\evil.md'],
  ])('refuses %s (zip-slip)', (_label, name) => {
    const zip = zipSync({ 'deck.md': strToU8('# x'), [name]: strToU8('x') });

    expect(() => readProjectZip(zip)).toThrow(ZipImportError);
  });

  test('requires a deck .md at the top level, and says so', () => {
    const zip = zipSync({
      'assets/a.png': PNG,
      'theme.css': strToU8('body {}'),
    });

    expect(() => readProjectZip(zip)).toThrow(/no deck/);
  });

  test('a deck only inside a subfolder does not count', () => {
    const zip = zipSync({
      'theme.css': strToU8('body {}'),
      'sub/deck.md': strToU8('# x'),
    });

    expect(() => readProjectZip(zip)).toThrow(/no deck/);
  });

  test('puts deck.md first among several decks', () => {
    const zip = zipSync({
      'b.md': strToU8('# b'),
      'deck.md': strToU8('# d'),
      'a.md': strToU8('# a'),
    });

    expect(readProjectZip(zip).decks).toEqual(['deck.md', 'a.md', 'b.md']);
  });

  test('rejects something that is not a zip', () => {
    expect(() => readProjectZip(strToU8('definitely not a zip'))).toThrow(
      /not a valid zip/,
    );
  });

  test('rejects an empty archive', () => {
    expect(() => readProjectZip(zipSync({}))).toThrow(ZipImportError);
  });

  test('enforces the entry-count and size limits', () => {
    const zip = zipSync({
      'deck.md': strToU8('# x'),
      'a.txt': strToU8('aaaa'),
      'b.txt': strToU8('bbbb'),
    });

    expect(() => readProjectZip(zip, { maxEntries: 2, maxBytes: 1e9 })).toThrow(
      /more than 2 files/,
    );
    expect(() => readProjectZip(zip, { maxEntries: 10, maxBytes: 8 })).toThrow(
      /too large/,
    );
  });
});

describe('importProjectZip', () => {
  test('writes nothing when the zip is refused', async () => {
    const target = new MemoryStorageAdapter();
    const zip = zipSync({ 'deck.md': strToU8('# x'), '../evil': strToU8('x') });

    await expect(importProjectZip(zip, target)).rejects.toThrow(ZipImportError);

    expect(await target.listFiles()).toEqual([]);
  });
});
