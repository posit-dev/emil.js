/**
 * Pure helpers backing the theme-token grid shared by `DocumentThemeEditor`
 * (document-scope `style:`) and `SlidePropertyEditor`'s "Style" panel
 * (per-slide `style:`) — issue #223. A slider only makes sense for a token
 * whose value is `<number><unit>` (or bare unitless), so this table opts in
 * per token name rather than trying to slider-ify arbitrary CSS (font
 * stacks, `clamp()`, etc.), which stay plain text fields.
 */

export interface NumericTokenRange {
  min: number;
  max: number;
  step: number;
  /** Unit appended when the field has no existing value to infer one from. */
  defaultUnit: string;
}

const BASE_RANGES: Record<string, NumericTokenRange> = {
  'font-size': { min: 0.5, max: 3, step: 0.05, defaultUnit: 'rem' },
  'line-height': { min: 0.8, max: 2.4, step: 0.05, defaultUnit: '' },
  'scale-ratio': { min: 1, max: 2, step: 0.01, defaultUnit: '' },
  'header-weight': { min: 100, max: 900, step: 100, defaultUnit: '' },
  padding: { min: 0, max: 6, step: 0.1, defaultUnit: 'rem' },
  gap: { min: 0, max: 4, step: 0.1, defaultUnit: 'rem' },
  radius: { min: 0, max: 2, step: 0.05, defaultUnit: 'rem' },
  // Per-element tokens (issue #19).
  'header-line-height': { min: 0.8, max: 2.4, step: 0.05, defaultUnit: '' },
  'list-gap': { min: 0, max: 2, step: 0.05, defaultUnit: 'em' },
};

/**
 * The per-level heading tokens reuse their parent's range: `hN-font-size` the
 * body `font-size` one, `hN-weight` the `header-weight` one, `hN-line-height`
 * the `line-height` one. Generated to mirror the registry's own heading loop.
 */
const HEADING_RANGES: Record<string, NumericTokenRange> = {};
for (const n of [1, 2, 3, 4, 5, 6]) {
  HEADING_RANGES[`h${n}-font-size`] = BASE_RANGES['font-size']!;
  HEADING_RANGES[`h${n}-weight`] = BASE_RANGES['header-weight']!;
  HEADING_RANGES[`h${n}-line-height`] = BASE_RANGES['line-height']!;
}

export const NUMERIC_TOKEN_RANGES: Readonly<Record<string, NumericTokenRange>> =
  { ...BASE_RANGES, ...HEADING_RANGES };

export interface ParsedNumericToken {
  num: number;
  unit: string;
}

/** Parse a `<number><unit>` CSS value (e.g. `1.2rem`, `700`, `1.5`); `null` for anything else. */
export function parseNumericToken(value: string): ParsedNumericToken | null {
  const match = /^(-?\d*\.?\d+)\s*([a-z%]*)$/i.exec(value.trim());
  if (!match) return null;
  return { num: Number(match[1]), unit: match[2] ?? '' };
}

/** Format a slider's number back to the token's CSS value, keeping whatever unit the field is using. */
export function formatNumericToken(num: number, unit: string): string {
  return `${num}${unit}`;
}
