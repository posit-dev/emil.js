import { describe, expect, test } from 'vitest';
import {
  addRecent,
  folderLabel,
  MAX_RECENTS,
  normalizeRecents,
  normalizeSession,
  removeRecent,
} from '../../src/storage/recents.js';
import type { RecentEntry } from '../../src/storage/recents.js';

function entry(path: string, file = 'deck.md', lastOpened = 1): RecentEntry {
  return { kind: 'folder', path, file, label: folderLabel(path), lastOpened };
}

describe('folderLabel', () => {
  test('is the folder name, ignoring trailing separators and both slash styles', () => {
    expect(folderLabel('/a/b/talk')).toBe('talk');
    expect(folderLabel('/a/b/talk/')).toBe('talk');
    expect(folderLabel('C:\\decks\\talk')).toBe('talk');
  });
});

describe('addRecent', () => {
  test('puts the newest first', () => {
    const list = addRecent([entry('/a')], entry('/b'));

    expect(list.map((e) => e.path)).toEqual(['/b', '/a']);
  });

  test('moves a deck already listed to the top instead of duplicating it', () => {
    const list = addRecent(
      [entry('/a'), entry('/b')],
      entry('/b', 'deck.md', 99),
    );

    expect(list.map((e) => e.path)).toEqual(['/b', '/a']);
    expect(list[0]?.lastOpened).toBe(99);
  });

  test('treats another deck file in the same folder as a separate entry', () => {
    const list = addRecent([entry('/a', 'deck.md')], entry('/a', 'talk.md'));

    expect(list.map((e) => e.file)).toEqual(['talk.md', 'deck.md']);
  });

  test('keeps at most MAX_RECENTS, dropping the oldest', () => {
    let list: RecentEntry[] = [];
    for (let i = 0; i < MAX_RECENTS + 3; i += 1) {
      list = addRecent(list, entry(`/folder-${i}`));
    }

    expect(list).toHaveLength(MAX_RECENTS);
    expect(list[0]?.path).toBe(`/folder-${MAX_RECENTS + 2}`);
    expect(list.some((e) => e.path === '/folder-0')).toBe(false);
  });
});

describe('removeRecent', () => {
  test('removes only the matching folder and file', () => {
    const list = removeRecent(
      [entry('/a', 'deck.md'), entry('/a', 'talk.md')],
      { path: '/a', file: 'deck.md' },
    );

    expect(list.map((e) => e.file)).toEqual(['talk.md']);
  });
});

describe('normalizeRecents', () => {
  test('keeps well-formed entries and fills in a missing label', () => {
    expect(
      normalizeRecents([
        { kind: 'folder', path: '/a/talk', file: 'deck.md', lastOpened: 5 },
      ]),
    ).toEqual([entry('/a/talk', 'deck.md', 5)]);
  });

  test('drops anything malformed, and returns [] for a non-array', () => {
    expect(normalizeRecents(undefined)).toEqual([]);
    expect(normalizeRecents({ path: '/a' })).toEqual([]);
    expect(
      normalizeRecents([
        null,
        'x',
        { kind: 'folder', path: '', file: 'deck.md' },
        { kind: 'folder', path: '/a' },
        { kind: 'web', path: '/a', file: 'deck.md' },
        entry('/ok'),
      ]),
    ).toEqual([entry('/ok')]);
  });
});

describe('normalizeSession', () => {
  test('reads a valid session', () => {
    expect(
      normalizeSession({
        path: '/a',
        file: 'deck.md',
        index: 3,
        sidebar: 'elements',
      }),
    ).toEqual({ path: '/a', file: 'deck.md', index: 3, sidebar: 'elements' });
  });

  test('defaults a bad index or sidebar rather than rejecting the session', () => {
    expect(
      normalizeSession({
        path: '/a',
        file: 'deck.md',
        index: -2,
        sidebar: 'x',
      }),
    ).toEqual({ path: '/a', file: 'deck.md', index: 0, sidebar: 'slides' });
  });

  test('is null without a folder and file', () => {
    expect(normalizeSession(undefined)).toBeNull();
    expect(normalizeSession({ path: '/a' })).toBeNull();
    expect(normalizeSession({ file: 'deck.md' })).toBeNull();
  });
});
