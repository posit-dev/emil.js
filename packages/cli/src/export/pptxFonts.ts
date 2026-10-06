/**
 * Font mapping for PPTX export (issue #227, phase 4). A PowerPoint file names
 * a typeface but cannot ship the web font a deck declared, and a machine
 * without that font silently substitutes something unpredictable. So walk the
 * CSS font stack for a face PowerPoint is sure to have (a standard Office font)
 * and fall back by the stack's generic keyword when there is none.
 */

/** Typefaces shipped with Office on Windows and macOS, matched case-insensitively. */
const STANDARD_FONTS = [
  'Arial',
  'Arial Black',
  'Calibri',
  'Cambria',
  'Candara',
  'Century Gothic',
  'Comic Sans MS',
  'Consolas',
  'Constantia',
  'Corbel',
  'Courier New',
  'Garamond',
  'Georgia',
  'Impact',
  'Palatino Linotype',
  'Segoe UI',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
];

const STANDARD = new Map(STANDARD_FONTS.map((f) => [f.toLowerCase(), f]));

/** The fallback typeface per CSS generic family keyword. */
const GENERIC_FALLBACK: Record<string, string> = {
  serif: 'Times New Roman',
  'ui-serif': 'Times New Roman',
  'sans-serif': 'Calibri',
  'system-ui': 'Calibri',
  'ui-sans-serif': 'Calibri',
  monospace: 'Courier New',
  'ui-monospace': 'Courier New',
};

/** Used when the stack has no standard face and no generic keyword. */
const DEFAULT_FALLBACK = 'Calibri';

/** The families of a CSS `font-family` value, quotes stripped. */
export function parseFontStack(family: string): string[] {
  return family
    .split(',')
    .map((f) => f.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean);
}

export interface PptxFont {
  /** The typeface to write into the PPTX. */
  face: string;
  /** The stack's first family (what the deck meant), when it differs from `face`. */
  replaced?: string;
}

/**
 * Pick the PPTX typeface for a CSS font stack: the first standard Office font
 * in it, else a fallback by the first generic keyword, else Calibri. Returns
 * `undefined` for an empty stack so the caller can leave the face unset.
 * `replaced` names the stack's first family when it was not used, so the
 * caller can warn that a declared font was swapped out.
 */
export function pptxFont(stack: string): PptxFont | undefined {
  const families = parseFontStack(stack);
  if (families.length === 0) return undefined;

  const standard = families
    .map((f) => STANDARD.get(f.toLowerCase()))
    .find((f): f is string => f !== undefined);
  const generic = families
    .map((f) => GENERIC_FALLBACK[f.toLowerCase()])
    .find((f): f is string => f !== undefined);
  const face = standard ?? generic ?? DEFAULT_FALLBACK;

  const first = families[0]!;
  const usedFirst = STANDARD.get(first.toLowerCase()) === face;
  return usedFirst ? { face } : { face, replaced: first };
}
