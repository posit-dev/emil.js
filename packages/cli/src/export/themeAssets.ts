/**
 * Resolve and rewrite `theme:<ref>` asset references (issue #270) in an
 * emitted HTML fragment — a theme-bundled default/placeholder image
 * (`@emiljs/themes/themes/default.assets/placeholder-photo.jpg`, wired into
 * `default.template.md`'s "Title with Picture" skeleton) referenced the same
 * way a deck author can reference one themselves (`![...](theme:my-pic.jpg)`
 * in their own `deck.md`, or a `background`/`style:` value).
 *
 * This is a separate, narrower pass from `inline.ts`'s general local-asset
 * inlining: `theme:` is a URL *scheme*, so `extractAssetRefs`/`inline.ts`'s
 * own `isExternal` check already (correctly) treats it as external and
 * leaves it alone — resolving it needs the active theme's own asset
 * directory (`@emiljs/cli`'s `theme.ts`'s `resolveThemeAssetPath`), not the
 * deck folder, so it can't reuse `inline.ts`'s `baseDir`-relative resolution
 * as-is. Only three surfaces actually carry a reference in emitted HTML — a
 * `src`/`href`/`poster` attribute, `srcset`, and a CSS `url(...)` — the same
 * set `inline.ts`'s own regexes target; matching scheme-prefixed text
 * anywhere in the string (rather than inside those specific contexts) would
 * also catch a literal `theme:` mentioned in prose or an inline code span
 * (this file's own doc comment, or the showcase deck's prose describing the
 * feature), which is not a reference to rewrite.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { MIME } from './inline.js';

const ATTR_RE = /\b(src|href|poster)\s*=\s*(['"])theme:([^'"]*)\2/gi;
const CSS_URL_RE = /url\(\s*(['"]?)theme:([^'")]+)\1\s*\)/gi;
const SRCSET_RE = /\bsrcset\s*=\s*(['"])([^'"]*)\1/gi;

/** The distinct `theme:` refs (ref text after the scheme, not yet resolved) an emitted fragment makes, across `src`/`href`/`poster`, `srcset`, and CSS `url(...)`. */
export function extractThemeRefs(html: string): string[] {
  const refs = new Set<string>();
  for (const m of html.matchAll(ATTR_RE)) refs.add(m[3]!);
  for (const m of html.matchAll(CSS_URL_RE)) refs.add(m[2]!);
  for (const m of html.matchAll(SRCSET_RE)) {
    for (const entry of (m[2] ?? '').split(',')) {
      const url = entry.trim().split(/\s+/)[0] ?? '';
      if (url.startsWith('theme:')) refs.add(url.slice('theme:'.length));
    }
  }
  return [...refs].sort();
}

/** A `theme:` ref the active theme has no matching asset for — the build's to warn about, not fail over. */
export interface MissingThemeAsset {
  ref: string;
}

/**
 * Rewrite every `theme:<ref>` reference in `html` (the three surfaces above)
 * via `replace(ref)`, which returns the already-resolved replacement text (a
 * `data:` URI, a copied-in relative path, or — `emiljs dev`'s own use,
 * `dev.ts`'s `renderDevDocument` — a dev-server route path resolved
 * per-request rather than at render time).
 */
export function rewriteThemeRefs(
  html: string,
  replace: (ref: string) => string,
): string {
  let out = html.replace(
    ATTR_RE,
    (_m, attr: string, q: string, ref: string) =>
      `${attr}=${q}${replace(ref)}${q}`,
  );
  out = out.replace(
    CSS_URL_RE,
    (_m, q: string, ref: string) => `url(${q}${replace(ref)}${q})`,
  );
  out = out.replace(SRCSET_RE, (_m, q: string, val: string) => {
    const rewritten = val
      .split(',')
      .map((part) => {
        const trimmed = part.trim();
        const [url = '', ...rest] = trimmed.split(/(\s+)/);
        if (!url.startsWith('theme:')) return part;
        return [replace(url.slice('theme:'.length)), ...rest].join('');
      })
      .join(',');
    return `srcset=${q}${rewritten}${q}`;
  });
  return out;
}

/** `rewriteThemeRefs`'s `replace` callback: resolve `ref` via `resolveRef`, format it via `format` when found, or record it as missing (and leave the ref unresolved) when not. */
function resolvingReplacer(
  resolveRef: (ref: string) => string | undefined,
  format: (abs: string, ref: string) => string,
  missing: MissingThemeAsset[],
): (ref: string) => string {
  return (ref) => {
    const abs = resolveRef(ref);
    if (!abs || !existsSync(abs) || !statSync(abs).isFile()) {
      missing.push({ ref });
      return `theme:${ref}`;
    }
    return format(abs, ref);
  };
}

/**
 * Replace every `theme:<ref>` reference in `html` with a `data:` URI read
 * from `resolveRef(ref)`'s file (self-contained builds). A ref `resolveRef`
 * can't resolve is left as the literal `theme:<ref>` value (invalid as a
 * URL, so it renders as a broken image/missing background) and reported back
 * so the build can warn, the same non-blocking shape as `inline.ts`'s
 * `SkippedAsset`.
 */
export function inlineThemeRefs(
  html: string,
  resolveRef: (ref: string) => string | undefined,
): { html: string; missing: MissingThemeAsset[] } {
  const missing: MissingThemeAsset[] = [];
  const replace = resolvingReplacer(
    resolveRef,
    (abs) => {
      const mime =
        MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream';
      return `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
    },
    missing,
  );
  return { html: rewriteThemeRefs(html, replace), missing };
}

/**
 * Replace every `theme:<ref>` reference in `html` with a path under `outDir`
 * (linked builds), copying the resolved file in alongside the deck's own
 * `assets/` (`copyFileSync`'d by the caller, `build.ts`'s `renderLinked`) so
 * the reference actually resolves from the output directory. Unresolvable
 * refs are left and reported the same way `inlineThemeRefs` does.
 */
export function copyThemeRefs(
  html: string,
  resolveRef: (ref: string) => string | undefined,
  copyInto: (abs: string, ref: string) => string,
): { html: string; missing: MissingThemeAsset[] } {
  const missing: MissingThemeAsset[] = [];
  const replace = resolvingReplacer(resolveRef, copyInto, missing);
  return { html: rewriteThemeRefs(html, replace), missing };
}

/** `copyThemeRefs`'s default `copyInto`: flatten every ref under `<outDir>/theme-assets/`. */
export function themeAssetOutPath(outDir: string, ref: string): string {
  return join(outDir, 'theme-assets', ref);
}
