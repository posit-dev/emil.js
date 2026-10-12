/**
 * Build-side handling of the document `fonts:` key (issue #227, SPEC A31).
 * `@emiljs/core` turns the declarations into `@font-face` CSS; this module
 * does the filesystem half: copying the referenced `.woff2` files next to a
 * linked build's `theme.css` (the rules' relative `url(...)`s resolve from
 * there), and warning, non-blocking, about declarations that cannot be shipped.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fontSources, fontWarnings } from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import { consoleSink, type WarningSink } from '../warnings.js';

/** A reference that is not a path into the deck folder (scheme incl. `theme:`, `//`, root-relative, fragment). */
function isExternal(ref: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(ref);
}

/** The deck-folder-relative, query-stripped local `src` paths of every declared font. */
export function localFontPaths(deck: Deck): string[] {
  const out = new Set<string>();
  for (const font of deck.frontmatter.fonts ?? []) {
    if (!font) continue;
    for (const src of fontSources(font)) {
      if (typeof src !== 'string') continue;
      const clean = (src.trim().split('?')[0] ?? '').split('#')[0] ?? '';
      // Only woff2 is a valid font source (SPEC A31); a rejected format has no
      // `@font-face` rule, so shipping its file would be dead weight.
      if (clean !== '' && !isExternal(clean) && /\.woff2$/i.test(clean)) {
        out.add(clean);
      }
    }
  }
  return [...out].sort();
}

export interface CopyFontsResult {
  /** Declared font files that do not exist in the deck folder. */
  missing: string[];
  /** Declared font files outside the deck folder, which cannot be shipped. */
  outside: string[];
}

/**
 * Copy the deck's local font files into `outDir`, preserving their
 * deck-relative paths so the `@font-face` `url(...)`s resolve unchanged. With
 * `only`, copy just those absolute paths (the self-contained build uses this
 * for fonts it could not inline); missing/outside files are reported either way.
 */
export function copyFontFiles(
  deck: Deck,
  deckDir: string,
  outDir: string,
  only?: ReadonlySet<string>,
): CopyFontsResult {
  const result: CopyFontsResult = { missing: [], outside: [] };
  for (const ref of localFontPaths(deck)) {
    let decoded = ref;
    try {
      decoded = decodeURIComponent(ref);
    } catch {
      // keep the raw reference
    }
    const abs = resolve(deckDir, decoded);
    const rel = relative(deckDir, abs);
    if (rel.startsWith('..') || isAbsolute(rel)) {
      result.outside.push(ref);
      continue;
    }
    if (!existsSync(abs) || !statSync(abs).isFile()) {
      result.missing.push(ref);
      continue;
    }
    if (only && !only.has(abs)) continue;
    const dest = join(outDir, rel);
    // Output next to the deck: the file is already where the rules expect it.
    if (dest === abs) continue;
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(abs, dest);
  }
  return result;
}

/** Print the non-blocking font warnings: invalid declarations, then unshippable files. */
export function warnFonts(
  deck: Deck,
  copied?: CopyFontsResult,
  warn: WarningSink = consoleSink,
): void {
  for (const message of fontWarnings(deck.frontmatter.fonts)) {
    warn({ code: 'FONT_DECLARATION_INVALID', message });
  }
  for (const ref of copied?.missing ?? []) {
    warn({
      code: 'FONT_FILE_MISSING',
      message: `fonts: ${ref} not found in the deck folder (not shipped)`,
    });
  }
  for (const ref of copied?.outside ?? []) {
    warn({
      code: 'FONT_FILE_OUTSIDE_DECK',
      message: `fonts: ${ref} is outside the deck folder (not shipped); move it inside`,
    });
  }
}
