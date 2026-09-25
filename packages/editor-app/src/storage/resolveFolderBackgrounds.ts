/**
 * Rewrites inline-style `url(...)` references (a slide's `--slide-bg` custom
 * property, SPEC A3, set via `slide.config.background` -- e.g. one picked
 * through `SlidePropertyEditor`'s `pickBackgroundImage`, issue #136) the same
 * way `resolveFolderImages` handles `<img src>`: a relative reference has
 * nothing serving it from an arbitrary opened deck folder, so it 404s
 * against the dev server's/bundle's own origin unless converted to a
 * `convertFileSrc` URL Tauri's asset protocol can actually serve.
 *
 * Scans every inline `style` attribute for `url(...)` occurrences rather
 * than looking for one specific custom-property name, since SPEC A3's
 * `background` value is a free-form CSS shorthand that could carry more than
 * one layer (issue #84, layered backgrounds) under more than one property.
 * `data:`/`http(s):`/`blob:`/`asset:`/absolute-path references inside
 * `url(...)` are left alone, same rule as `resolveFolderImages`.
 */
import { convertFileSrc } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';

const SPECIAL_SRC = /^[a-z][a-z0-9+.-]*:|^\//i;
const URL_REF = /url\((['"]?)([^'")]+)\1\)/g;

export async function resolveFolderBackgrounds(
  root: string,
  container: ParentNode,
): Promise<void> {
  const styled = container.querySelectorAll<HTMLElement>('[style*="url("]');
  for (const el of styled) {
    const style = el.getAttribute('style');
    if (!style) continue;

    let next = style;
    let changed = false;
    for (const match of style.matchAll(URL_REF)) {
      const [full, quote, rawPath] = match;
      if (!rawPath || SPECIAL_SRC.test(rawPath)) continue;
      let relativePath = rawPath;
      try {
        relativePath = decodeURIComponent(rawPath);
      } catch {
        // Malformed percent-encoding: fall back to the raw reference rather
        // than fail the whole pass over one bad url(...).
      }
      const resolved = convertFileSrc(await join(root, relativePath));
      next = next.replace(full, `url(${quote}${resolved}${quote})`);
      changed = true;
    }
    if (changed) el.setAttribute('style', next);
  }
}
