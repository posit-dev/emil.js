/**
 * Rewrites relative `<iframe src>`/`<video src>`/`<source src>` values (SPEC
 * A21's raw-HTML embed escape hatch) the same way `resolveFolderImages`
 * handles `<img src>`: a relative reference has nothing serving it from an
 * arbitrary opened deck folder, so it resolves against the dev server's/
 * bundle's own origin (and silently loads whatever file happens to live at
 * that path there, issue #283) unless converted to the URL the storage
 * adapter serves it from (`StorageAdapter.resolveUrl`).
 *
 * `data:`/`http(s):`/`blob:`/`asset:`/absolute-path `src` values are left
 * alone, same rule as `resolveFolderImages`.
 */
import type { UrlResolver } from './adapter.js';

const SPECIAL_SRC = /^[a-z][a-z0-9+.-]*:|^\//i;

export async function resolveFolderEmbeds(
  resolver: UrlResolver,
  container: ParentNode,
): Promise<void> {
  const els = container.querySelectorAll<
    HTMLIFrameElement | HTMLVideoElement | HTMLSourceElement
  >('iframe[src], video[src], source[src]');
  for (const el of els) {
    const src = el.getAttribute('src');
    if (!src || SPECIAL_SRC.test(src)) continue;
    let relativePath = src;
    try {
      relativePath = decodeURIComponent(src);
    } catch {
      // Malformed percent-encoding: fall back to the raw attribute rather
      // than fail the whole pass over one bad reference.
    }
    el.setAttribute('src', await resolver.resolveUrl(relativePath));
  }
}
