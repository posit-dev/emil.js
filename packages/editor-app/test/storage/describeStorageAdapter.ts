/**
 * The shared `StorageAdapter` conformance suite: the behavior every adapter
 * must have for the code above the interface (deck round-trip, asset import,
 * the sibling-deck lookup, the URL resolvers) to work on it. Run it against
 * each implementation with a factory that returns a fresh, empty adapter, so a
 * new adapter (OPFS, File System Access) starts from a known bar.
 */
import { describe, expect, test } from 'vitest';
import type { StorageAdapter } from '../../src/storage/adapter.js';

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

export function describeStorageAdapter(
  name: string,
  create: () => StorageAdapter | Promise<StorageAdapter>,
): void {
  describe(`StorageAdapter conformance: ${name}`, () => {
    test('has a label to show people', async () => {
      const adapter = await create();

      expect(adapter.label).not.toBe('');
    });

    test('a fresh adapter has no files', async () => {
      const adapter = await create();

      expect(await adapter.listFiles()).toEqual([]);
      expect(await adapter.listTopLevelFiles()).toEqual([]);
    });

    test('writes and reads back exact bytes, including non-text ones', async () => {
      const adapter = await create();
      const bytes = new Uint8Array([0, 255, 128, 10, 13, 7]);

      await adapter.writeFile('deck.md', encode('# Hello'));
      await adapter.writeFile('pic.bin', bytes);

      expect(decode(await adapter.readFile('deck.md'))).toBe('# Hello');
      expect([...(await adapter.readFile('pic.bin'))]).toEqual([...bytes]);
    });

    test('writing an existing path replaces its content', async () => {
      const adapter = await create();
      await adapter.writeFile('deck.md', encode('first, and longer'));

      await adapter.writeFile('deck.md', encode('second'));

      expect(decode(await adapter.readFile('deck.md'))).toBe('second');
      expect(await adapter.listFiles()).toEqual(['deck.md']);
    });

    test('deleteFile removes one file and leaves the others', async () => {
      const adapter = await create();
      await adapter.writeFile('deck.md', encode('# x'));
      await adapter.writeFile('assets/a.png', encode('a'));

      await adapter.deleteFile('assets/a.png');

      expect(await adapter.listFiles()).toEqual(['deck.md']);
    });

    test('creates the folders a nested path needs, and lists nested files with relative paths', async () => {
      const adapter = await create();

      await adapter.writeFile('assets/img/cat.png', encode('cat'));
      await adapter.writeFile('.emiljs/editor.json', encode('{}'));
      await adapter.writeFile('deck.md', encode('# x'));

      expect(await adapter.listFiles()).toEqual([
        '.emiljs/editor.json',
        'assets/img/cat.png',
        'deck.md',
      ]);
      expect(decode(await adapter.readFile('assets/img/cat.png'))).toBe('cat');
    });

    test('listTopLevelFiles lists only files directly in the root', async () => {
      const adapter = await create();
      await adapter.writeFile('b.md', encode('b'));
      await adapter.writeFile('a.md', encode('a'));
      await adapter.writeFile('assets/c.png', encode('c'));

      expect(await adapter.listTopLevelFiles()).toEqual(['a.md', 'b.md']);
    });

    test('reading a file that is not there rejects', async () => {
      const adapter = await create();

      await expect(adapter.readFile('nope.md')).rejects.toThrow();
    });

    test('leaves no temporary files behind after a write', async () => {
      const adapter = await create();

      await adapter.writeFile('deck.md', encode('# x'));
      await adapter.writeFile('assets/a.png', encode('a'));

      expect(await adapter.listFiles()).toEqual(['assets/a.png', 'deck.md']);
    });

    test('resolveUrl gives a different non-empty URL per path, and does not need the file to exist', async () => {
      const adapter = await create();

      const a = await adapter.resolveUrl('assets/a.png');
      const b = await adapter.resolveUrl('assets/b.png');

      expect(a).not.toBe('');
      expect(a).not.toBe(b);
    });
  });
}
