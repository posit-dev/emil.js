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

export const NUMERIC_TOKEN_RANGES: Readonly<Record<string, NumericTokenRange>> =
  {
    'font-size': { min: 0.5, max: 3, step: 0.05, defaultUnit: 'rem' },
    'line-height': { min: 0.8, max: 2.4, step: 0.05, defaultUnit: '' },
    'scale-ratio': { min: 1, max: 2, step: 0.01, defaultUnit: '' },
    'header-weight': { min: 100, max: 900, step: 100, defaultUnit: '' },
    padding: { min: 0, max: 6, step: 0.1, defaultUnit: 'rem' },
    gap: { min: 0, max: 4, step: 0.1, defaultUnit: 'rem' },
    radius: { min: 0, max: 2, step: 0.05, defaultUnit: 'rem' },
  };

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
