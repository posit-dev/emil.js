/**
 * `applyDeckFonts` registers the open deck's `fonts:` (SPEC A31, issue #227)
 * in the editor's document. As in `resolveFolderImages.test.ts`, Tauri's
 * `join`/`convertFileSrc` need a real IPC bridge, so they are mocked; the
 * actual asset-protocol serving stays a manual Tauri-shell check.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { applyDeckFonts, deckFontsCss } from '../../src/storage/deckFonts.js';

vi.mock('@tauri-apps/api/path', () => ({
  join: vi.fn(async (root: string, path: string) => `${root}/${path}`),
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: vi.fn((path: string) => `asset://localhost/${path}.woff2`),
}));

describe('deckFontsCss', () => {
  test('rewrites a deck-relative src against the folder root', async () => {
    const css = await deckFontsCss(
      [{ family: 'Acme', src: 'fonts/a' }],
      '/root',
    );
    expect(css).toContain('url("asset://localhost//root/fonts/a.woff2")');
  });

  test('leaves theme: and remote srcs alone, and rewrites each of a src list', async () => {
    const css = await deckFontsCss(
      [
        {
          family: 'A',
          src: ['theme:x.woff2', 'https://h.test/y.woff2', 'z'],
        },
      ],
      '/root',
    );
    expect(css).toContain('url("theme:x.woff2")');
    expect(css).toContain('url("https://h.test/y.woff2")');
    expect(css).toContain('url("asset://localhost//root/z.woff2")');
  });

  test('keeps relative srcs when there is no folder root', async () => {
    expect(
      await deckFontsCss([{ family: 'A', src: 'fonts/a.woff2' }], null),
    ).toContain('url("fonts/a.woff2")');
  });

  test('is empty with no fonts, and ignores provider fonts', async () => {
    expect(await deckFontsCss(undefined, '/root')).toBe('');
    expect(
      await deckFontsCss([{ family: 'Inter', provider: 'google' }], '/root'),
    ).toBe('');
  });
});

describe('applyDeckFonts', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
  });

  test('adds one style element with the @font-face rules', async () => {
    await applyDeckFonts([{ family: 'Acme', src: 'a.woff2' }], null);
    const style = document.getElementById('emiljs-deck-fonts')!;
    expect(style.textContent).toContain('font-family: "Acme";');
  });

  test('is idempotent and replaces the rules when the fonts change', async () => {
    await applyDeckFonts([{ family: 'One', src: 'a.woff2' }], null);
    await applyDeckFonts([{ family: 'Two', src: 'a.woff2' }], null);
    const styles = document.head.querySelectorAll('#emiljs-deck-fonts');
    expect(styles).toHaveLength(1);
    expect(styles[0]!.textContent).toContain('"Two"');
    expect(styles[0]!.textContent).not.toContain('"One"');
  });

  test('removes the style when the last font is removed', async () => {
    await applyDeckFonts([{ family: 'One', src: 'a.woff2' }], null);
    await applyDeckFonts([], null);
    expect(document.getElementById('emiljs-deck-fonts')).toBeNull();
  });

  test('links provider fonts and replaces them rather than stacking', async () => {
    // A detached document, so appending the stylesheet link never tries to
    // load it (and happy-dom does not log a refused load).
    const doc = document.implementation.createHTMLDocument('fonts');
    const inter = [{ family: 'Inter', provider: 'google' as const }];
    await applyDeckFonts(inter, null, doc);
    await applyDeckFonts(inter, null, doc);
    const links = doc.head.querySelectorAll('[data-emiljs-deck-font]');
    // Two preconnects + one stylesheet, not doubled by the second call.
    expect(links).toHaveLength(3);
    expect(
      doc.head.querySelector('link[rel="stylesheet"]')!.getAttribute('href'),
    ).toBe(
      'https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap',
    );
    await applyDeckFonts([], null, doc);
    expect(doc.head.querySelectorAll('[data-emiljs-deck-font]')).toHaveLength(
      0,
    );
  });
});
