import { CLASSES } from '@emiljs/themes';

/**
 * Token-list parsing shared by the class/variant fields (editor.md §M7.a).
 * Mirrors `@emiljs/core.parse`'s own comma/space splitting so what the editor
 * writes back normalizes identically to what a fresh parse would produce.
 */

/** Parse a comma/space-separated field into a token list, or `undefined` when empty (removes the key). */
export function parseTokenField(value: string): string[] | undefined {
  const tokens = value
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  return tokens.length > 0 ? tokens : undefined;
}

/** Render a token list back to the comma-separated field text. */
export function formatTokenField(tokens: string[] | undefined): string {
  return tokens ? tokens.join(', ') : '';
}

/**
 * `CLASSES` bucketed by the vocabulary groupings documented in
 * `@emiljs/themes`'s `tokens.ts` (location grid / edge behavior / image fit),
 * used to render the class field's checkbox groups.
 */
export const CLASS_GROUPS: readonly {
  label: string;
  classes: readonly string[];
}[] = [
  {
    label: 'Location',
    classes: [
      'top-left',
      'top',
      'top-right',
      'left',
      'center',
      'right',
      'bottom-left',
      'bottom',
      'bottom-right',
    ],
  },
  {
    label: 'Edge behavior',
    classes: [
      'pin-slide',
      'bleed-top',
      'bleed-right',
      'bleed-bottom',
      'bleed-left',
      'full-bleed',
      'allow-overflow',
    ],
  },
  {
    label: 'Image fit',
    classes: ['fit-cover', 'fit-contain', 'fit-slide'],
  },
];

/** Split a slide's `class` tokens into ones known to the bundled `CLASSES` vocabulary and unlisted extras. */
export function splitKnownAndExtra(tokens: string[] | undefined): {
  known: string[];
  extra: string[];
} {
  const known: string[] = [];
  const extra: string[] = [];
  for (const t of tokens ?? []) {
    (CLASSES.includes(t) ? known : extra).push(t);
  }
  return { known, extra };
}
