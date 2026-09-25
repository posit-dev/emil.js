/**
 * `resolveFolderBackgrounds` rewrites a rendered slide's inline-style
 * `url(...)` references (its `--slide-bg` custom property, set via a
 * background picked through `SlidePropertyEditor`'s `pickBackgroundImage`,
 * issue #136) into a `convertFileSrc` URL Tauri's asset protocol can serve,
 * mirroring `resolveFolderImages`'s handling of `<img src>`. Same mocking
 * rationale as `resolveFolderImages.test.ts`: `@tauri-apps/api/path`'s
 * `join` and `@tauri-apps/api/core`'s `convertFileSrc` both require a real
 * Tauri IPC bridge to run.
 */
import { describe, expect, test, vi } from 'vitest';
import { resolveFolderBackgrounds } from '../../src/storage/resolveFolderBackgrounds.js';

vi.mock('@tauri-apps/api/path', () => ({
  join: vi.fn(async (root: string, path: string) => `${root}/${path}`),
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: vi.fn((path: string) => `asset://localhost/${path}`),
}));

describe('resolveFolderBackgrounds', () => {
  test('rewrites a relative url(...) in an inline style into a convertFileSrc URL', async () => {
    document.body.innerHTML =
      '<section style="--slide-bg: url(bg.png);"></section>';

    await resolveFolderBackgrounds('/Users/demo/deck', document.body);

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      '--slide-bg: url(asset://localhost//Users/demo/deck/bg.png);',
    );
  });

  test('rewrites every url(...) reference, including quoted ones', async () => {
    document.body.innerHTML =
      '<section style="--slide-bg: url(\'a.png\'); --other: url(sub/b.png);"></section>';

    await resolveFolderBackgrounds('/root', document.body);

    const style = document.querySelector('section')!.getAttribute('style');
    expect(style).toContain("url('asset://localhost//root/a.png')");
    expect(style).toContain('url(asset://localhost//root/sub/b.png)');
  });

  test.each([
    ['a data: URL', 'data:image/png;base64,aGVsbG8='],
    ['an http(s) URL', 'https://example.com/a.png'],
    ['an already-resolved asset: URL', 'asset://localhost/root/a.png'],
    ['an absolute filesystem path', '/already/absolute/a.png'],
  ])('leaves url(...) containing %s untouched', async (_label, src) => {
    document.body.innerHTML = `<section style="--slide-bg: url(${src});"></section>`;

    await resolveFolderBackgrounds('/root', document.body);

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      `--slide-bg: url(${src});`,
    );
  });

  test('decodes a percent-encoded url(...) reference before joining against the root', async () => {
    document.body.innerHTML =
      '<section style="--slide-bg: url(My%20Background.png);"></section>';

    await resolveFolderBackgrounds('/root', document.body);

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      '--slide-bg: url(asset://localhost//root/My Background.png);',
    );
  });

  test('does nothing when there are no url(...) references', async () => {
    document.body.innerHTML = '<section style="color: red;"></section>';

    await resolveFolderBackgrounds('/root', document.body);

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      'color: red;',
    );
  });
});
