/**
 * Shared "read the active theme's resolved color tokens off the DOM" hook
 * behind `SlidePropertyEditor`'s Background/Style color panels and
 * `DocumentThemeEditor`'s Color panel (issue #223): both want quick-pick
 * swatches drawn from whatever theme CSS is actually loaded, not a
 * hardcoded palette, but resolve them off different elements (a slide's own
 * `<section>` vs. the `.emiljs` root), so this takes a resolver + dependency
 * list rather than assuming a slide id.
 */
import { useEffect, useState } from 'react';

/** Fallback swatches when the active theme's CSS isn't loaded (e.g. under jsdom): the Flexoki palette (issue #383). */
export const FALLBACK_SWATCHES = [
  '#100f0f', // black
  '#fffcf0', // paper
  '#878580', // base 500
  '#d14d41', // red
  '#da702c', // orange
  '#d0a215', // yellow
  '#879a39', // green
  '#3aa99f', // cyan
  '#4385be', // blue
  '#8b7ec8', // purple
  '#ce5d97', // magenta
];

/**
 * The palette tokens whose *computed* `--emiljs-<name>` value (once the theme's
 * CSS loads) makes a sensible swatch: the colors a theme sets for its ground,
 * text and accents.
 *
 * This is a list of its own, not "every stable color token". A token's
 * stability tier says what a third-party theme may rely on, which is a
 * different question from what is a palette color: `bg-image` is a `color`-group
 * token whose value is an image list (`none`), and `code-bg` and `margin-bg` are
 * surfaces, not palette colors. Tying the swatches to the tier made promoting
 * those three to stable (issue #552) add three swatches, one of them `none`.
 */
export const SWATCH_TOKENS = [
  'bg',
  'fg',
  'accent',
  'muted',
  'link',
  'header-color',
] as const;

/** Read the active theme's resolved color-token values off `resolveEl()`'s DOM node, falling back to a fixed palette when none resolve. Re-reads whenever `deps` changes. */
export function useThemeSwatches(
  resolveEl: () => HTMLElement | null,
  deps: unknown[],
): string[] {
  const [swatches, setSwatches] = useState<string[]>(FALLBACK_SWATCHES);

  useEffect(() => {
    const el = resolveEl();
    if (!el) return;
    const computed = getComputedStyle(el);
    // Distinct tokens (e.g. `link`/`accent`, or `header-color`/`fg`) commonly
    // resolve to the same color in a given theme, since a theme may
    // deliberately reuse one token's value for another rather than defining
    // every stable color independently -- dedupe (keeping first-seen order)
    // so the quick-pick row doesn't repeat the same swatch.
    const resolved = [
      ...new Set(
        SWATCH_TOKENS.map((name) =>
          computed.getPropertyValue(`--emiljs-${name}`).trim(),
        ).filter(Boolean),
      ),
    ];
    setSwatches(resolved.length > 0 ? resolved : FALLBACK_SWATCHES);
  }, deps);

  return swatches;
}
