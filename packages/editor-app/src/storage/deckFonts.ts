/**
 * Applies the open deck's `fonts:` declarations (SPEC A31, issue #227) to the
 * editor's own document, so a declared font actually renders in the canvas.
 * The CLI does this at build time; the editor previews the same deck live, and
 * `main.tsx` only imports the static default theme, so nothing else would
 * register the families.
 *
 * Two kinds of declaration, mirroring the CLI:
 * - A local `.woff2` is compiled to `@font-face` by `@emiljs/core`'s
 *   `fontFaceCss`, with each deck-relative `src` first rewritten to a
 *   `convertFileSrc` URL Tauri's asset protocol can serve, the same way
 *   `resolveFolderImages` does for `<img>` (a relative path would otherwise
 *   resolve against the webview's own origin and 404).
 * - A `provider:` font becomes the provider's `<link>` tags in `<head>`. The
 *   editor never downloads fonts itself (the build-time `--fetch-fonts` step
 *   is an export concern, and the editor has no export yet).
 *
 * `theme:` and absolute/remote `src`s are left alone: only a deck-folder path
 * needs the folder root.
 */
import { convertFileSrc } from '@tauri-apps/api/core';
import { join } from '@tauri-apps/api/path';
import type { FontDeclaration } from '@emiljs/core';
import { fontFaceCss, fontHeadHtml } from '@emiljs/core';

const SPECIAL_SRC = /^[a-z][a-z0-9+.-]*:|^\//i;

const STYLE_ID = 'emiljs-deck-fonts';
const LINK_ATTR = 'data-emiljs-deck-font';

/** `fonts` with each deck-relative file `src` rewritten to a servable URL (unchanged when there is no folder root). */
async function resolveFontSources(
  fonts: readonly FontDeclaration[],
  root: string | null,
): Promise<FontDeclaration[]> {
  if (root == null) return [...fonts];
  const resolve = async (src: string): Promise<string> => {
    if (SPECIAL_SRC.test(src)) return src;
    let relative = src;
    try {
      relative = decodeURIComponent(src);
    } catch {
      // Malformed percent-encoding: use the raw path rather than drop the font.
    }
    return convertFileSrc(await join(root, relative));
  };
  const out: FontDeclaration[] = [];
  for (const font of fonts) {
    if (font.provider || font.src == null) {
      out.push(font);
      continue;
    }
    const srcs = Array.isArray(font.src) ? font.src : [font.src];
    out.push({ ...font, src: await Promise.all(srcs.map(resolve)) });
  }
  return out;
}

/** The `@font-face` CSS for the deck's file fonts, sources resolved against `root`. */
export async function deckFontsCss(
  fonts: readonly FontDeclaration[] | undefined,
  root: string | null,
): Promise<string> {
  return fontFaceCss(await resolveFontSources(fonts ?? [], root));
}

/**
 * Sync `doc`'s head with the deck's declared fonts: one `<style id>` of
 * `@font-face` rules and the provider `<link>`s, each replaced wholesale on
 * every call so a removed or renamed font disappears. Idempotent.
 */
export async function applyDeckFonts(
  fonts: readonly FontDeclaration[] | undefined,
  root: string | null,
  doc: Document = document,
): Promise<void> {
  const css = await deckFontsCss(fonts, root);
  let style = doc.getElementById(STYLE_ID);
  if (css === '') {
    style?.remove();
  } else {
    if (!style) {
      style = doc.createElement('style');
      style.id = STYLE_ID;
      doc.head.appendChild(style);
    }
    style.textContent = css;
  }

  for (const el of doc.head.querySelectorAll(`[${LINK_ATTR}]`)) el.remove();
  const html = fontHeadHtml(fonts);
  if (html === '') return;
  const template = doc.createElement('template');
  template.innerHTML = html;
  for (const el of Array.from(template.content.children)) {
    el.setAttribute(LINK_ATTR, '');
    doc.head.appendChild(el);
  }
}
