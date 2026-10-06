/**
 * Self-hosted font declarations (issue #227, SPEC A31): turn the document
 * `fonts:` frontmatter into CSS `@font-face` rules. Pure string logic, so it
 * runs unchanged in Node, the browser, and the Quarto bundle (DESIGN 5.1).
 *
 * This only *registers* families. Using one is the ordinary token bridge:
 * set `--emiljs-font-family` (or `style:`) to the declared family name, per
 * deck or per slide.
 */
import type { FontDeclaration } from '@emiljs/contract';

/** A woff2 file reference, optionally with a query string (cache-busting). */
const WOFF2_RE = /\.woff2(\?.*)?$/i;

/** A single weight (`700`) or a variable-font range (`400 900`). */
const WEIGHT_RE = /^\d{1,4}( \d{1,4})?$/;

const DISPLAYS = ['auto', 'block', 'swap', 'fallback', 'optional'];

/** The `src` entries of a declaration, always as an array. */
export function fontSources(font: FontDeclaration): string[] {
  return Array.isArray(font.src) ? font.src : [font.src];
}

/** Why `font` cannot be emitted, or `undefined` when it is valid. */
function problem(font: FontDeclaration): string | undefined {
  if (typeof font.family !== 'string' || font.family.trim() === '') {
    return 'missing `family`';
  }
  const srcs = fontSources(font);
  if (srcs.length === 0 || srcs.some((s) => typeof s !== 'string')) {
    return 'missing `src`';
  }
  const bad = srcs.find((s) => !WOFF2_RE.test(s.trim()));
  if (bad !== undefined) {
    return `\`${bad}\` is not a .woff2 file (convert it to woff2)`;
  }
  if (font.weight != null && !WEIGHT_RE.test(String(font.weight))) {
    return `invalid \`weight\` ${JSON.stringify(font.weight)}`;
  }
  if (
    font.style != null &&
    font.style !== 'normal' &&
    font.style !== 'italic'
  ) {
    return `invalid \`style\` ${JSON.stringify(font.style)}`;
  }
  if (font.display != null && !DISPLAYS.includes(font.display)) {
    return `invalid \`display\` ${JSON.stringify(font.display)}`;
  }
  return undefined;
}

/** Human-readable warnings for declarations that will be skipped, one per bad entry. */
export function fontWarnings(
  fonts: readonly FontDeclaration[] | undefined,
): string[] {
  const out: string[] = [];
  for (const font of fonts ?? []) {
    const why = problem(font);
    if (why) {
      const name = typeof font?.family === 'string' ? font.family : '?';
      out.push(`fonts: skipping "${name}": ${why}`);
    }
  }
  return out;
}

/** Escape a value for use inside a double-quoted CSS string. */
function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, '\\$&').replace(/\r?\n/g, ' ')}"`;
}

/**
 * The `@font-face` rules for a deck's `fonts:` declarations, one per entry in
 * order, or `''` when there are none. Invalid entries are skipped (see
 * `fontWarnings` for why). A `src` array becomes a comma-separated fallback
 * list; every source is tagged `format("woff2")`.
 */
export function fontFaceCss(
  fonts: readonly FontDeclaration[] | undefined,
): string {
  const rules: string[] = [];
  for (const font of fonts ?? []) {
    if (problem(font)) continue;
    const src = fontSources(font)
      .map((s) => `url(${cssString(s.trim())}) format("woff2")`)
      .join(', ');
    rules.push(
      [
        '@font-face {',
        `  font-family: ${cssString(font.family.trim())};`,
        `  src: ${src};`,
        `  font-weight: ${font.weight ?? 400};`,
        `  font-style: ${font.style ?? 'normal'};`,
        `  font-display: ${font.display ?? 'swap'};`,
        '}',
      ].join('\n'),
    );
  }
  return rules.join('\n');
}
