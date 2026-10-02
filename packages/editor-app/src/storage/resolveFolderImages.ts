/**
 * Rewrites `<img src>` values that are still the deck's own relative
 * Markdown paths (e.g. `photo.png` from `![](photo.png)`, whether typed by
 * hand or produced by `EditorCanvas`'s drop/paste import, issues #151/#163)
 * into a `convertFileSrc` URL that Tauri's asset protocol can actually serve
 * bytes for -- otherwise the relative path resolves against the dev
 * server's/bundle's own origin and 404s, since nothing else in this app
 * teaches the webview how to reach an arbitrary user-picked deck folder.
 * Requires `app.security.assetProtocol` enabled in `tauri.conf.json` (scoped
 * to `**`, matching this app's existing `fs:scope` -- a deck folder has no
 * fixed location).
 *
 * `data:`/`http(s):`/`blob:`/`asset:`/absolute-path `src` values are left
 * alone: they already resolve without the deck folder. Only `<img>` is
 * covered here; `<video>`/`<iframe>`/`<source>` are `resolveFolderEmbeds`'s
 * job and CSS `background-image` is `resolveFolderBackgrounds`'s (SPEC's
 * other asset-bearing constructs, per `@emiljs/core`'s `extractAssetRefs`).
 *
 * `EditorCanvas`'s drop/paste import wraps the Markdown destination in
 * `<...>` so filenames with spaces (e.g. an OS screenshot's default name)
 * parse as an image at all (CommonMark disallows a bare, unwrapped
 * destination containing spaces); markdown-it in turn percent-encodes that
 * `src` attribute, so it has to be decoded back before it'll match a real
 * file on disk.
 */
import { convertFileSrc } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';

const SPECIAL_SRC = /^[a-z][a-z0-9+.-]*:|^\//i;

export async function resolveFolderImages(
  root: string,
  container: ParentNode,
): Promise<void> {
  const imgs = container.querySelectorAll<HTMLImageElement>('img[src]');
  for (const img of imgs) {
    const src = img.getAttribute('src');
    if (!src || SPECIAL_SRC.test(src)) continue;
    let relativePath = src;
    try {
      relativePath = decodeURIComponent(src);
    } catch {
      // Malformed percent-encoding: fall back to the raw attribute rather
      // than fail the whole pass over one bad image.
    }
    img.src = convertFileSrc(await join(root, relativePath));
  }
}
