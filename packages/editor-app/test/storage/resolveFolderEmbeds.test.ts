/**
 * Builds each fixture in a detached `<div>` rather than `document.body`:
 * happy-dom only fires an `<iframe>`/`<video>`'s real network fetch once the
 * element is connected to the live document, so an un-appended container
 * lets these tests exercise the attribute rewrite without happy-dom also
 * trying (and failing) to actually load each fixture's `src`.
 */
import { describe, expect, test, vi } from 'vitest';
import { resolveFolderEmbeds } from '../../src/storage/resolveFolderEmbeds.js';

vi.mock('@tauri-apps/api/path', () => ({
  join: vi.fn(async (root: string, path: string) => `${root}/${path}`),
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: vi.fn((path: string) => `asset://localhost/${path}`),
}));

function detached(html: string): HTMLDivElement {
  const container = document.createElement('div');
  container.innerHTML = html;
  return container;
}

describe('resolveFolderEmbeds', () => {
  test('rewrites a relative iframe src into a convertFileSrc URL joined against the folder root', async () => {
    const container = detached('<iframe src="assets/embed.html"></iframe>');

    await resolveFolderEmbeds('/Users/demo/deck', container);

    expect(container.querySelector('iframe')!.getAttribute('src')).toBe(
      'asset://localhost//Users/demo/deck/assets/embed.html',
    );
  });

  test('rewrites a relative video src and a nested source src', async () => {
    const container = detached(
      '<video src="clip.mp4" controls><source src="clip.webm"></video>',
    );

    await resolveFolderEmbeds('/root', container);

    expect(container.querySelector('video')!.getAttribute('src')).toBe(
      'asset://localhost//root/clip.mp4',
    );
    expect(container.querySelector('source')!.getAttribute('src')).toBe(
      'asset://localhost//root/clip.webm',
    );
  });

  test('rewrites every relative embed, in document order', async () => {
    const container = detached(
      '<iframe src="a.html"></iframe><iframe src="sub/b.html"></iframe>',
    );

    await resolveFolderEmbeds('/root', container);

    const iframes = container.querySelectorAll('iframe');
    expect(iframes[0]!.getAttribute('src')).toBe(
      'asset://localhost//root/a.html',
    );
    expect(iframes[1]!.getAttribute('src')).toBe(
      'asset://localhost//root/sub/b.html',
    );
  });

  test.each([
    ['a data: URL', 'data:text/html;base64,aGVsbG8='],
    ['an http(s) URL', 'https://example.com/embed.html'],
    ['a blob: URL', 'blob:https://example.com/abc-123'],
    ['an already-resolved asset: URL', 'asset://localhost/root/embed.html'],
    ['an absolute filesystem path', '/already/absolute/embed.html'],
  ])('leaves %s src untouched', async (_label, src) => {
    const container = detached(`<iframe src="${src}"></iframe>`);

    await resolveFolderEmbeds('/root', container);

    expect(container.querySelector('iframe')!.getAttribute('src')).toBe(src);
  });

  test('decodes a percent-encoded src before joining against the root', async () => {
    const container = detached('<iframe src="my%20embed.html"></iframe>');

    await resolveFolderEmbeds('/root', container);

    expect(container.querySelector('iframe')!.getAttribute('src')).toBe(
      'asset://localhost//root/my embed.html',
    );
  });

  test('does nothing when there are no embeds', async () => {
    const container = detached('<p>no embeds here</p>');

    await expect(
      resolveFolderEmbeds('/root', container),
    ).resolves.toBeUndefined();
  });
});
