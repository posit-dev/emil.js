import { describe, expect, test } from 'vitest';
import { formatWindowTitle } from '../src/windowTitle.js';

describe('formatWindowTitle', () => {
  test('names the app alone when no folder is open', () => {
    expect(
      formatWindowTitle({
        fileName: 'deck.md',
        folderRoot: null,
        dirty: false,
      }),
    ).toBe('emil.js editor');
  });

  test('shows the file and its folder name once a folder is open', () => {
    expect(
      formatWindowTitle({
        fileName: 'deck.md',
        folderRoot: '/Users/me/talks/rstudio-conf',
        dirty: false,
      }),
    ).toBe('deck.md (rstudio-conf) - emil.js editor');
  });

  test('handles Windows paths and trailing separators', () => {
    expect(
      formatWindowTitle({
        fileName: 'a.md',
        folderRoot: 'C:\\Users\\me\\talks\\',
        dirty: false,
      }),
    ).toBe('a.md (talks) - emil.js editor');
  });

  test('prefixes a marker when there are unsaved changes', () => {
    expect(
      formatWindowTitle({
        fileName: 'deck.md',
        folderRoot: '/x/y',
        dirty: true,
      }),
    ).toBe('\u25CF deck.md (y) - emil.js editor');
    expect(
      formatWindowTitle({ fileName: 'deck.md', folderRoot: null, dirty: true }),
    ).toBe('\u25CF emil.js editor');
  });
});
