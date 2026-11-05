/**
 * Phase 3 acceptance (plan Layer 3/4): a deck folder round-trips through
 * loadDeckFolder -> serialize -> saveDeckFolder -> loadDeckFolder losslessly,
 * and the asset refs an editor would need to carry alongside the `.md` are
 * surfaced on load. Uses the in-memory adapter double since a real Tauri IPC
 * bridge can't run headless; the adapter interface is exactly what
 * TauriStorageAdapter implements against the native fs.
 */
import { serialize } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { DECK_FILENAME } from '@emiljs/core';
import {
  copyDeckAssets,
  copyDeckFileName,
  copyProjectFiles,
  deckExists,
  findAssetIssues,
  listDeckFiles,
  loadDeckFolder,
  openDeckFolder,
  readDeckText,
  saveDeckFolder,
} from '../../src/storage/deckFolder.js';
import { MemoryStorageAdapter } from './memoryAdapter.js';

const SRC = `# Intro\n\n***\n\n---\nbackground: url(assets/bg.png)\n---\n\n# One\n\n![a cat](images/cat.png)\n`;

describe('loadDeckFolder', () => {
  test('reads DECK_FILENAME and surfaces its asset refs', async () => {
    const adapter = new MemoryStorageAdapter({ [DECK_FILENAME]: SRC });

    const { deck, assetRefs } = await loadDeckFolder(adapter);

    expect(deck.slides).toHaveLength(2);
    expect(assetRefs).toEqual(['assets/bg.png', 'images/cat.png']);
  });

  test('returns the file text exactly as read, for the conflict check', async () => {
    const adapter = new MemoryStorageAdapter({ [DECK_FILENAME]: SRC });

    expect((await loadDeckFolder(adapter)).text).toBe(SRC);
  });
});

describe('readDeckText', () => {
  test('reads the current text, or null when the file is missing', async () => {
    const adapter = new MemoryStorageAdapter({ [DECK_FILENAME]: SRC });

    expect(await readDeckText(adapter, DECK_FILENAME)).toBe(SRC);
    expect(await readDeckText(adapter, 'nope.md')).toBeNull();
  });
});

describe('deckExists', () => {
  test('is true only for a file at the folder top level', async () => {
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'assets/deck.md': 'x',
    });

    expect(await deckExists(adapter, DECK_FILENAME)).toBe(true);
    expect(await deckExists(adapter, 'nope.md')).toBe(false);
  });

  test('is false when the folder cannot be listed', async () => {
    const adapter = new MemoryStorageAdapter();
    adapter.listTopLevelFiles = async () => {
      throw new Error('no such folder');
    };

    expect(await deckExists(adapter, DECK_FILENAME)).toBe(false);
  });
});

describe('copyProjectFiles', () => {
  test('copies assets, style sheets and config but not other decks or temp files', async () => {
    const source = new MemoryStorageAdapter({
      'deck.md': SRC,
      'other.md': '# other',
      'theme.css': 'body {}',
      'assets/pic.png': 'bytes',
      '.emiljs/editor.json': '{}',
      'deck.md.emiljs-tmp': 'half',
    });
    const destination = new MemoryStorageAdapter();

    await copyProjectFiles(source, destination);

    expect(await destination.listFiles()).toEqual([
      '.emiljs/editor.json',
      'assets/pic.png',
      'theme.css',
    ]);
  });
});

describe('copyDeckFileName', () => {
  test('appends -copy, then a counter while the name is taken', () => {
    expect(copyDeckFileName('deck.md', [])).toBe('deck-copy.md');
    expect(copyDeckFileName('deck.md', ['deck-copy.md'])).toBe(
      'deck-copy-2.md',
    );
    expect(
      copyDeckFileName('deck.md', ['deck-copy.md', 'deck-copy-2.md']),
    ).toBe('deck-copy-3.md');
  });

  test('keeps a non-default deck name as the stem', () => {
    expect(copyDeckFileName('talk.md', ['deck-copy.md'])).toBe('talk-copy.md');
  });
});

describe('saveDeckFolder', () => {
  test('writes DECK_FILENAME such that loading it back round-trips losslessly', async () => {
    const adapter = new MemoryStorageAdapter({ [DECK_FILENAME]: SRC });
    const { deck } = await loadDeckFolder(adapter);

    await saveDeckFolder(adapter, deck);
    const roundTripped = await loadDeckFolder(adapter);

    expect(serialize(roundTripped.deck)).toBe(serialize(deck));
    expect(roundTripped.assetRefs).toEqual(['assets/bg.png', 'images/cat.png']);
  });

  test('an edited deck writes back a changed, still-parseable source', async () => {
    const adapter = new MemoryStorageAdapter({ [DECK_FILENAME]: SRC });
    const { deck } = await loadDeckFolder(adapter);

    const slides = deck.slides.slice();
    slides[0] = { ...slides[0]!, source: '# Intro edited' };
    const edited = { ...deck, slides };
    await saveDeckFolder(adapter, edited);

    const text = new TextDecoder().decode(
      await adapter.readFile(DECK_FILENAME),
    );
    expect(text).toContain('# Intro edited');
    expect(text).toContain('![a cat](images/cat.png)'); // slide 2 untouched

    const reloaded = await loadDeckFolder(adapter);
    expect(reloaded.deck.slides[0]!.source).toBe('# Intro edited');
    expect(reloaded.deck.slides).toHaveLength(2);
  });

  test('writes to a non-default filename when one is passed (#226)', async () => {
    const adapter = new MemoryStorageAdapter({ 'deck-custom.md': SRC });
    const { deck } = await loadDeckFolder(adapter, 'deck-custom.md');

    const slides = deck.slides.slice();
    slides[0] = { ...slides[0]!, source: '# Custom edited' };
    await saveDeckFolder(adapter, { ...deck, slides }, 'deck-custom.md');

    const text = new TextDecoder().decode(
      await adapter.readFile('deck-custom.md'),
    );
    expect(text).toContain('# Custom edited');
    await expect(adapter.readFile(DECK_FILENAME)).rejects.toThrow();
  });
});

describe('openDeckFolder', () => {
  test('loads DECK_FILENAME when the folder already has one', async () => {
    const adapter = new MemoryStorageAdapter({ [DECK_FILENAME]: SRC });

    const loaded = await openDeckFolder(adapter);

    expect(loaded).not.toBeNull();
    expect(loaded!.deck.slides).toHaveLength(2);
  });

  // A freshly picked (or otherwise deck.md-less) folder being adopted as a
  // save/asset target for an already-open deck isn't an error case -- only
  // `loadDeckFolder` (used when the caller actually wants to *load* a deck
  // from the folder) should throw for it.
  test('returns null instead of throwing when the folder has no DECK_FILENAME yet', async () => {
    const adapter = new MemoryStorageAdapter();

    const loaded = await openDeckFolder(adapter);

    expect(loaded).toBeNull();
  });

  test('loads a non-default filename when one is passed (#226)', async () => {
    const adapter = new MemoryStorageAdapter({ 'deck-custom.md': SRC });

    const loaded = await openDeckFolder(adapter, 'deck-custom.md');

    expect(loaded).not.toBeNull();
    expect(loaded!.deck.slides).toHaveLength(2);
  });
});

describe('copyDeckAssets', () => {
  // The issue #255 scenario: a deck's `deck.md` is seeded into a destination
  // folder (e.g. a scratch dev-deck folder) whose sibling assets never came
  // along with it, since `saveDeckFolder` only writes the `.md`.
  test('copies every asset the deck references from source into destination', async () => {
    const source = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'assets/bg.png': 'bg-bytes',
      'images/cat.png': 'cat-bytes',
    });
    const { deck } = await loadDeckFolder(source);
    const destination = new MemoryStorageAdapter();

    await copyDeckAssets(source, destination, deck);

    expect(
      new TextDecoder().decode(await destination.readFile('assets/bg.png')),
    ).toBe('bg-bytes');
    expect(
      new TextDecoder().decode(await destination.readFile('images/cat.png')),
    ).toBe('cat-bytes');
  });

  test('skips an asset ref missing from source instead of throwing', async () => {
    const source = new MemoryStorageAdapter({ [DECK_FILENAME]: SRC });
    const { deck } = await loadDeckFolder(source);
    const destination = new MemoryStorageAdapter();

    await expect(
      copyDeckAssets(source, destination, deck),
    ).resolves.toBeUndefined();
    await expect(destination.readFile('assets/bg.png')).rejects.toThrow();
  });
});

describe('listDeckFiles', () => {
  test('lists every .md file, sorted with DECK_FILENAME first (#226)', async () => {
    const adapter = new MemoryStorageAdapter({
      'deck-editorial.md': SRC,
      [DECK_FILENAME]: SRC,
      'deck-autoplay.md': SRC,
      'assets/notes.txt': 'not a deck',
    });

    expect(await listDeckFiles(adapter)).toEqual([
      DECK_FILENAME,
      'deck-autoplay.md',
      'deck-editorial.md',
    ]);
  });

  test("leaves out a deck's local template, which holds layouts, not slides (#345)", async () => {
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'deck.template.md': SRC,
    });

    expect(await listDeckFiles(adapter)).toEqual([DECK_FILENAME]);
  });

  test('returns an empty list when the folder has no .md files', async () => {
    const adapter = new MemoryStorageAdapter({ 'assets/notes.txt': 'x' });

    expect(await listDeckFiles(adapter)).toEqual([]);
  });

  // A picked folder can have a large, unrelated subdirectory (e.g.
  // node_modules, dist) sitting alongside its decks; only top-level .md files
  // are candidates, matching a full recursive walk being both pointless and,
  // for something the size of node_modules, slow.
  test('ignores .md files nested in a subdirectory', async () => {
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'node_modules/some-pkg/README.md': 'not a deck',
    });

    expect(await listDeckFiles(adapter)).toEqual([DECK_FILENAME]);
  });
});

describe('findAssetIssues', () => {
  test('flags a referenced asset missing from the folder', async () => {
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'images/cat.png': 'cat-bytes',
      // assets/bg.png deliberately absent
    });
    const { deck } = await loadDeckFolder(adapter);

    expect(findAssetIssues(deck, await adapter.listFiles())).toEqual({
      missing: ['assets/bg.png'],
      orphaned: [],
    });
  });

  test('flags a folder file no slide references', async () => {
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'assets/bg.png': 'bg-bytes',
      'images/cat.png': 'cat-bytes',
      'images/unused.png': 'unused-bytes',
    });
    const { deck } = await loadDeckFolder(adapter);

    expect(findAssetIssues(deck, await adapter.listFiles())).toEqual({
      missing: [],
      orphaned: ['images/unused.png'],
    });
  });

  test('excludes deck .md files and the .emiljs/ sidecar from orphaned', async () => {
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'assets/bg.png': 'bg-bytes',
      'images/cat.png': 'cat-bytes',
      'deck-alt.md': SRC,
      '.emiljs/editor.json': '{}',
    });
    const { deck } = await loadDeckFolder(adapter);

    expect(findAssetIssues(deck, await adapter.listFiles())).toEqual({
      missing: [],
      orphaned: [],
    });
  });

  test('issue #227: a font declared in fonts: counts as referenced (not orphaned), and a missing one is flagged', async () => {
    const fontDeck = `---\nfonts:\n  - family: Acme\n    src: fonts/acme.woff2\n  - family: Gone\n    src: fonts/gone.woff2\n---\n\n# One\n`;
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: fontDeck,
      'fonts/acme.woff2': 'font-bytes',
    });
    const { deck } = await loadDeckFolder(adapter);

    expect(findAssetIssues(deck, await adapter.listFiles())).toEqual({
      missing: ['fonts/gone.woff2'],
      orphaned: [],
    });
  });

  test('reports both missing and orphaned at once, and a clean folder reports neither', async () => {
    const adapter = new MemoryStorageAdapter({
      [DECK_FILENAME]: SRC,
      'assets/bg.png': 'bg-bytes',
      'images/cat.png': 'cat-bytes',
    });
    const { deck } = await loadDeckFolder(adapter);

    expect(findAssetIssues(deck, await adapter.listFiles())).toEqual({
      missing: [],
      orphaned: [],
    });

    const withExtra = await adapter.listFiles();
    expect(findAssetIssues(deck, [...withExtra, 'images/dead.png'])).toEqual({
      missing: [],
      orphaned: ['images/dead.png'],
    });
  });
});
