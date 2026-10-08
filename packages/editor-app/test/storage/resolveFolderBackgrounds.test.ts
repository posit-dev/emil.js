/**
 * `resolveFolderBackgrounds` rewrites a rendered slide's inline-style
 * `url(...)` references (its `--slide-bg` custom property, set via a
 * background picked through `SlidePropertyEditor`'s `pickBackgroundImage`,
 * issue #136) into the URL the storage adapter serves them from, mirroring
 * `resolveFolderImages`'s handling of `<img src>`. Same stub-resolver
 * rationale as `resolveFolderImages.test.ts`.
 */
import { describe, expect, test } from 'vitest';
import { resolveFolderBackgrounds } from '../../src/storage/resolveFolderBackgrounds.js';
import { resolverFor } from './urlResolver.js';

describe('resolveFolderBackgrounds', () => {
  test('rewrites a relative url(...) in an inline style into the URL the adapter resolves it to', async () => {
    document.body.innerHTML =
      '<section style="--slide-bg: url(bg.png);"></section>';

    await resolveFolderBackgrounds(
      resolverFor('/Users/demo/deck'),
      document.body,
    );

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      '--slide-bg: url(asset://localhost//Users/demo/deck/bg.png);',
    );
  });

  test('rewrites every url(...) reference, including quoted ones', async () => {
    document.body.innerHTML =
      '<section style="--slide-bg: url(\'a.png\'); --other: url(sub/b.png);"></section>';

    await resolveFolderBackgrounds(resolverFor('/root'), document.body);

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

    await resolveFolderBackgrounds(resolverFor('/root'), document.body);

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      `--slide-bg: url(${src});`,
    );
  });

  test('decodes a percent-encoded url(...) reference before joining against the root', async () => {
    document.body.innerHTML =
      '<section style="--slide-bg: url(My%20Background.png);"></section>';

    await resolveFolderBackgrounds(resolverFor('/root'), document.body);

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      '--slide-bg: url(asset://localhost//root/My Background.png);',
    );
  });

  test('does nothing when there are no url(...) references', async () => {
    document.body.innerHTML = '<section style="color: red;"></section>';

    await resolveFolderBackgrounds(resolverFor('/root'), document.body);

    expect(document.querySelector('section')!.getAttribute('style')).toBe(
      'color: red;',
    );
  });
});
