/**
 * Folder-deck support: pure, isomorphic logic for treating a deck as a folder
 * (a primary `.md` file plus sibling asset files) rather than a single flat
 * file. This module does no filesystem I/O itself (core stays usable in Node,
 * browser, and the Quarto bundle, DESIGN 5.1) — it only names the folder
 * convention and extracts which relative paths a parsed `Deck` references, so
 * a caller with actual storage access (the CLI today; a storage adapter later)
 * knows which sibling files to read, write, or copy alongside the `.md`.
 */
import { fontSources } from './fonts.js';
import type { Deck } from './types.js';

/** The conventional filename for a folder-deck's primary Markdown file. */
export const DECK_FILENAME = 'deck.md';

/**
 * The deck-local layout-skeleton file for a deck (SPEC A27): `deck.md` ->
 * `deck.template.md`, next to the deck. When it exists it is the deck's whole
 * set of layouts, not a layer over the theme's.
 */
export function localTemplateFileName(
  deckFile: string = DECK_FILENAME,
): string {
  return `${deckFile.replace(/\.md$/i, '')}.template.md`;
}

/** Whether `file` is a deck-local template (`*.template.md`) rather than a deck. */
export function isLocalTemplateFile(file: string): boolean {
  return /\.template\.md$/i.test(file);
}

/** A reference that is not a path into the deck folder: scheme, protocol-relative, root-relative, fragment, or data URI. */
function isExternalRef(ref: string): boolean {
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(ref);
}

/** Strip a query string / fragment and percent-decode a raw reference string. */
function cleanRef(ref: string): string {
  const trimmed = ref.trim();
  const clean = (trimmed.split('?')[0] ?? '').split('#')[0] ?? '';
  if (clean === '') return '';
  try {
    return decodeURIComponent(clean);
  } catch {
    return clean;
  }
}

/** Matches Markdown image/link syntax: `![alt](path "title")`, `[text](path)`. */
const MARKDOWN_REF_RE = /!?\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;

/** Matches an asset-bearing HTML attribute: `src`, `href`, `poster`. */
const HTML_ATTR_RE = /\b(?:src|href|poster)\s*=\s*["']([^"']+)["']/g;

/** Matches `srcset`, a comma-separated list of `url descriptor?` entries. */
const SRCSET_RE = /\bsrcset\s*=\s*["']([^"']+)["']/g;

/** Matches a CSS `url(...)` reference, quoted or bare. */
const CSS_URL_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

/** Collect every relative reference `text` (Markdown source, raw HTML, or a CSS value) makes. */
function collectRefs(text: string, out: Set<string>): void {
  for (const m of text.matchAll(MARKDOWN_REF_RE)) addRef(m[1], out);
  for (const m of text.matchAll(HTML_ATTR_RE)) addRef(m[1], out);
  for (const m of text.matchAll(CSS_URL_RE)) addRef(m[2], out);
  for (const m of text.matchAll(SRCSET_RE)) {
    for (const entry of (m[1] ?? '').split(',')) {
      addRef(entry.trim().split(/\s+/)[0], out);
    }
  }
}

function addRef(ref: string | undefined, out: Set<string>): void {
  if (!ref) return;
  const clean = cleanRef(ref);
  if (clean === '' || isExternalRef(clean)) return;
  out.add(clean);
}

/**
 * The local-path form of a `theme:` source, duplicated from `@emiljs/cli`'s
 * `theme.ts` (`isPathForm`): a bare word is always a bundled theme name or an
 * npm specifier, never a folder-relative path, so only sources starting with
 * `.`/`/` or ending `.css` count as an in-folder reference. Kept as a
 * standalone copy (not imported) because `@emiljs/themes` depends on
 * `@emiljs/core`, not the reverse — core cannot depend on the bundled-theme
 * name set. If `cli`'s disambiguation rule changes, update this too.
 */
function isThemePathForm(source: string): boolean {
  return (
    source.startsWith('.') || source.startsWith('/') || source.endsWith('.css')
  );
}

function scanTheme(theme: string | string[] | undefined, out: Set<string>) {
  if (theme == null) return;
  for (const source of Array.isArray(theme) ? theme : [theme]) {
    if (isThemePathForm(source)) addRef(source, out);
  }
}

/**
 * The relative asset paths a parsed `Deck` references: per-slide `background`
 * values, `style:` token overrides, each slide's raw Markdown/HTML body
 * (Markdown images, `<img>`/`<video>`/`<audio>`
 * `src`/`href`/`poster`/`srcset`, and CSS `url(...)`), and a local `theme:`
 * path (`.css`, not a bundled name or npm package). External
 * references (a URL scheme, `//`, a root-relative `/`, or a `#` fragment) are
 * excluded: only paths resolvable against the deck's own folder are returned.
 *
 * Callers resolve the returned paths against the deck folder themselves; this
 * function only identifies *which* paths matter, mirroring the CLI's existing
 * `--self-contained` asset scan (`@emiljs/cli`'s `inline.ts`) but over the
 * parsed structure rather than emitted HTML, so it works before any rendering
 * and without a DOM.
 */
export function extractAssetRefs(deck: Deck): string[] {
  const refs = new Set<string>();

  const scanStyle = (style: Record<string, unknown> | undefined) => {
    if (!style) return;
    for (const value of Object.values(style)) {
      if (typeof value === 'string') collectRefs(value, refs);
    }
  };

  if (deck.frontmatter.defaults?.background) {
    collectRefs(deck.frontmatter.defaults.background, refs);
  }
  scanStyle(deck.frontmatter.defaults?.style);
  scanStyle(deck.frontmatter.style);
  scanTheme(deck.frontmatter.theme, refs);
  for (const font of deck.frontmatter.fonts ?? []) {
    for (const src of fontSources(font)) addRef(src, refs);
  }

  for (const slide of deck.slides) {
    if (slide.config.background) collectRefs(slide.config.background, refs);
    // A `background-video` (SPEC A37) is a bare path/URL; `addRef` skips URLs.
    if (slide.config.backgroundVideo) {
      addRef(slide.config.backgroundVideo, refs);
    }
    scanStyle(slide.config.style);
    if (slide.source) collectRefs(slide.source, refs);
  }

  return [...refs].sort();
}
