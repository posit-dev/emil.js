/**
 * `resolveFolderImages` rewrites a rendered slide's relative `<img src>`
 * values into a `convertFileSrc` URL Tauri's asset protocol can serve, so a
 * dropped/pasted image copied into the deck folder (issues #151/#163)
 * actually renders instead of 404ing. `@tauri-apps/api/path`'s `join` and
 * `@tauri-apps/api/core`'s `convertFileSrc` both require a real Tauri IPC
 * bridge to run (confirmed: they throw "Cannot read properties of undefined
 * (reading 'invoke')" outside one), so both are mocked here rather than
 * exercised for real -- the actual asset-protocol serving stays a manual
 * Tauri-shell verification, same precedent as `pickBackgroundImage`'s
 * cross-folder copy (STATUS.md's #136 entry).
 */
import { describe, expect, test, vi } from 'vitest';
import { resolveFolderImages } from '../../src/storage/resolveFolderImages.js';

vi.mock('@tauri-apps/api/path', () => ({
  join: vi.fn(async (root: string, path: string) => `${root}/${path}`),
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: vi.fn((path: string) => `asset://localhost/${path}`),
}));

describe('resolveFolderImages', () => {
  test('rewrites a relative img src into a convertFileSrc URL joined against the folder root', async () => {
    document.body.innerHTML = '<img src="photo.png">';

    await resolveFolderImages('/Users/demo/deck', document.body);

    const img = document.querySelector('img')!;
    expect(img.src).toBe('asset://localhost//Users/demo/deck/photo.png');
  });

  test('rewrites every relative image, in document order', async () => {
    document.body.innerHTML = '<img src="a.png"><img src="sub/b.png">';

    await resolveFolderImages('/root', document.body);

    const imgs = document.querySelectorAll('img');
    expect(imgs[0]!.src).toBe('asset://localhost//root/a.png');
    expect(imgs[1]!.src).toBe('asset://localhost//root/sub/b.png');
  });

  test.each([
    ['a data: URL', 'data:image/png;base64,aGVsbG8='],
    ['an http(s) URL', 'https://example.com/a.png'],
    ['a blob: URL', 'blob:https://example.com/abc-123'],
    ['an already-resolved asset: URL', 'asset://localhost/root/a.png'],
    ['an absolute filesystem path', '/already/absolute/a.png'],
  ])('leaves %s src untouched', async (_label, src) => {
    document.body.innerHTML = `<img src="${src}">`;

    await resolveFolderImages('/root', document.body);

    expect(document.querySelector('img')!.getAttribute('src')).toBe(src);
  });

  test('decodes a percent-encoded src (from a space in the filename) before joining against the root', async () => {
    document.body.innerHTML =
      '<img src="Screenshot%202026-09-25%20at%2012.43.49%20PM.png">';

    await resolveFolderImages('/root', document.body);

    // `getAttribute`, not `.src`: the `.src` property getter re-encodes
    // spaces on serialization, which would mask whether `join` actually
    // received the decoded (real, on-disk) filename or the still-encoded one.
    expect(document.querySelector('img')!.getAttribute('src')).toBe(
      'asset://localhost//root/Screenshot 2026-09-25 at 12.43.49 PM.png',
    );
  });

  test('does nothing when there are no images', async () => {
    document.body.innerHTML = '<p>no images here</p>';

    await expect(
      resolveFolderImages('/root', document.body),
    ).resolves.toBeUndefined();
  });
});
