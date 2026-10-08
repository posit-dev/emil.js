/**
 * Rewrites `<img src>` values that are still the deck's own relative
 * Markdown paths (e.g. `photo.png` from `![](photo.png)`, whether typed by
 * hand or produced by `EditorCanvas`'s drop/paste import, issues #151/#163)
 * into the URL the storage adapter says the webview can load them from
 * (`StorageAdapter.resolveUrl`; on desktop, Tauri's asset protocol, which needs
 * `app.security.assetProtocol` enabled in `tauri.conf.json`, scoped to `**`
 * like this app's `fs:scope` since a deck folder has no fixed location) --
 * otherwise the relative path resolves against the dev server's/bundle's own
 * origin and 404s, since nothing else in this app teaches the webview how to
 * reach an arbitrary user-picked deck folder.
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
import type { UrlResolver } from './adapter.js';

const SPECIAL_SRC = /^[a-z][a-z0-9+.-]*:|^\//i;

export async function resolveFolderImages(
  resolver: UrlResolver,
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
    img.src = await resolver.resolveUrl(relativePath);
  }
}
