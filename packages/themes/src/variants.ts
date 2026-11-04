/**
 * Which `variant` names a theme styles (issue #552). A variant is a mechanism:
 * core emits `data-variant`, and a theme gives a name its meaning with a rule on
 * `[data-variant~="name"]`. So the variants a theme offers are the ones its CSS
 * styles, and reading them out of the CSS means there is no second list to keep
 * in sync with the rules, and it works for a local file or an npm package.
 *
 * The scan is a text scan, with no parser, so it runs in the browser editor as
 * well as in Node. That makes it approximate in two known ways: it cannot carry
 * a description of a variant, and it also finds a `data-variant` selector that
 * was not meant as a variant. A name only reached through `:not(...)` is not
 * counted, since negating a variant is not offering it.
 */
import type { ThemeVocabulary } from './schema.js';
import { LAYOUT_VARIANTS } from './tokens.js';

/** `[data-variant~="x"]` and `[data-variant="x"]`, quoted or bare, with an optional `i` or `s` flag. */
const VARIANT_SELECTOR =
  /\[\s*data-variant\s*~?=\s*(?:"([^"]*)"|'([^']*)'|([^\s\]"']+))\s*[is]?\s*\]/gi;

/** Remove `:not(...)`, balancing parentheses so a nested `:is(...)` goes with it. */
function withoutNegations(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const at = css.indexOf(':not(', i);
    if (at === -1) {
      out += css.slice(i);
      break;
    }
    out += css.slice(i, at);
    let depth = 0;
    let j = at + ':not'.length;
    for (; j < css.length; j++) {
      if (css[j] === '(') depth++;
      else if (css[j] === ')' && --depth === 0) break;
    }
    i = j + 1;
  }
  return out;
}

/**
 * The variant names a theme's CSS styles, in the order they first appear. A
 * value with whitespace in it (`[data-variant="a b"]`) names no single variant
 * and is skipped.
 */
export function scanVariants(css: string): string[] {
  const text = withoutNegations(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  const found = new Set<string>();
  for (const match of text.matchAll(VARIANT_SELECTOR)) {
    const name = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (name && !/\s/.test(name)) found.add(name);
  }
  return [...found];
}

/**
 * The variant vocabulary for a theme: the bundled starter set, then whatever
 * else the theme's CSS styles. Pass the theme's own file, or its layers in
 * cascade order. Hand the result to `generateThemeSchema` for autocomplete, to
 * the AI skills as `ctx.vocabulary`, or to the editor's variant dropdown.
 */
export function themeVocabulary(
  css: string | readonly string[],
): ThemeVocabulary & { variants: string[] } {
  const scanned = scanVariants(typeof css === 'string' ? css : css.join('\n'));
  const bundled: readonly string[] = LAYOUT_VARIANTS;
  return {
    variants: [
      ...bundled,
      ...scanned.filter((name) => !bundled.includes(name)),
    ],
  };
}
