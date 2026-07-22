/**
 * Resolve a document's `theme:` frontmatter to injectable CSS text (Phase 6).
 *
 * `theme` is one source or a list layered in cascade order (last wins), each of
 * three forms disambiguated by shape:
 *
 *   1. bundled name  — a bare word in the reserved set (`default | dark |
 *      editorial`) -> the compiled CSS shipped by `@emiljs/themes`.
 *   2. local path    — starts with `.`/`/`, or ends `.scss`/`.css` -> read from
 *      disk (compiled with `sass` when `.scss`).
 *   3. npm package   — any other specifier -> resolved in `node_modules` and its
 *      exported theme CSS read (compiled when `.scss`).
 *
 * Precedence is bundled -> path -> package: a bare word is always the bundled
 * theme, never a same-named package. When `theme` is unset, the `default` theme
 * is used (`base.css` supplies every token's fallback, so this only layers the
 * default palette + rules on top).
 */
import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'sass';
import { BUNDLED_THEMES } from '@emiljs/themes';
import { ThemeNotFoundError } from './errors.js';

const BUNDLED = new Set<string>(BUNDLED_THEMES);

/** Normalize `theme` frontmatter to an ordered source list (default when unset). */
export function normalizeTheme(theme: string | string[] | undefined): string[] {
  if (theme == null) return ['default'];
  const list = Array.isArray(theme) ? theme : [theme];
  return list.length === 0 ? ['default'] : list;
}

/** A local path form: relative/absolute, or a `.scss`/`.css` file. */
function isPathForm(source: string): boolean {
  return (
    source.startsWith('.') ||
    source.startsWith('/') ||
    source.endsWith('.scss') ||
    source.endsWith('.css')
  );
}

/** Read a file as CSS, compiling first when it is an SCSS source. */
function readCss(path: string): string {
  if (path.endsWith('.scss')) return compile(path).css;
  return readFileSync(path, 'utf8');
}

/** Resolve one `theme` source (any of the three forms) to CSS text. */
function resolveSource(source: string, deckDir: string): string {
  if (BUNDLED.has(source)) {
    const url = import.meta.resolve(`@emiljs/themes/themes/${source}.css`);
    return readFileSync(fileURLToPath(url), 'utf8');
  }
  if (isPathForm(source)) {
    const abs = isAbsolute(source) ? source : resolve(deckDir, source);
    try {
      return readCss(abs);
    } catch (cause) {
      throw new ThemeNotFoundError(
        `Theme "${source}" could not be resolved (${abs}).`,
        { cause },
      );
    }
  }
  // npm package specifier: resolve relative to the deck, then read/compile.
  try {
    const url = import.meta.resolve(source, `file://${deckDir}/`);
    return readCss(fileURLToPath(url));
  } catch (cause) {
    throw new ThemeNotFoundError(
      `Cannot resolve theme "${source}". Expected a bundled name ` +
        `(${BUNDLED_THEMES.join(' | ')}), a local .scss/.css path, or an ` +
        `installed npm package.`,
      { cause },
    );
  }
}

/**
 * Resolve `theme` frontmatter to one CSS blob, sources concatenated in written
 * order so the CSS cascade makes later sources win. Injected after `base.css`.
 */
export function resolveThemeCss(
  theme: string | string[] | undefined,
  deckDir: string,
): string {
  return normalizeTheme(theme)
    .map((source) => resolveSource(source, deckDir))
    .join('\n');
}

/**
 * A print `@page` size override tracking a document `aspect` ratio. Core emits
 * `--emiljs-aspect` for the on-screen canvas (Phase 1b), but `@page size` can't
 * read custom properties, so the CLI generates a concrete inch size here: width
 * is held at the base 13.333in widescreen and height derives from the ratio
 * (`base.css:181` flagged this becomes configurable in Stage 2). Empty when
 * `aspect` is unset, so the base 16:9 default in `base.css` stands.
 */
export function aspectPrintCss(aspect: number | undefined): string {
  if (aspect == null || !(aspect > 0)) return '';
  const width = 13.333;
  const height = +(width / aspect).toFixed(3);
  return `@media print { @page { size: ${width}in ${height}in; margin: 0; } }`;
}
