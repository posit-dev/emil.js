import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// WCAG 2.x contrast gate for the bundled themes. Resolves each theme the way
// the CLI layers it (default first, then the theme's own file, later wins) and
// holds the text/background pairs and the callout colors to their thresholds,
// so a palette edit that drops under AA fails here instead of in a review.
const readSrc = (path: string) =>
  readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const defaultCss = readSrc('../src/themes/default.css');
const vocabularyCss = readSrc('../src/vocabulary.css');

const themeNames = [
  'default',
  'dark',
  'editorial',
  'solarized-dark',
  'solarized-light',
  'nord',
  'catppuccin-latte',
  'catppuccin-mocha',
] as const;
const themeNames = ['default', 'dark', 'editorial', 'dracula'] as const;
type ThemeName = (typeof themeNames)[number];

/** Token values as a deck sees them: the last unconditional assignment wins. */
function resolveTokens(name: ThemeName): Map<string, string> {
  const css =
    name === 'default'
      ? defaultCss
      : `${defaultCss}\n${readSrc(`../src/themes/${name}.css`)}`;
  // Drop `@media` blocks: they carry preference overrides, not the base palette.
  const base = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  const tokens = new Map<string, string>();
  for (const m of base.matchAll(/--emiljs-([\w-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(m[1]!, m[2]!.trim());
  }
  return tokens;
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`expected a 6-digit hex color, got "${hex}"`);
  const n = parseInt(m[1]!, 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('theme contrast', () => {
  test('the helper reproduces the known WCAG reference ratios', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrast('#767676', '#ffffff')).toBeGreaterThan(4.5);
    expect(contrast('#777777', '#ffffff')).toBeLessThan(4.5);
  });

  describe.each(themeNames)('%s', (name) => {
    const t = resolveTokens(name);
    const get = (stem: string) => {
      const v = t.get(stem);
      if (!v) throw new Error(`${name}: token --emiljs-${stem} is not set`);
      return v;
    };
    // The default is held to AAA for body text; the others to AA.
    const bodyMin = name === 'default' ? 7 : 4.5;

    test(`fg and header-color on bg reach ${bodyMin}:1`, () => {
      const headerColor = t.get('header-color') ?? get('fg');
      expect(contrast(get('fg'), get('bg'))).toBeGreaterThanOrEqual(bodyMin);
      expect(contrast(headerColor, get('bg'))).toBeGreaterThanOrEqual(bodyMin);
    });

    test('muted text reaches 4.5:1 on bg and on code-bg', () => {
      expect(contrast(get('muted'), get('bg'))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(get('muted'), get('code-bg'))).toBeGreaterThanOrEqual(
        4.5,
      );
    });

    test('accent and link reach 4.5:1 on bg', () => {
      expect(contrast(get('accent'), get('bg'))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(get('link'), get('bg'))).toBeGreaterThanOrEqual(4.5);
    });

    test('fg reaches 4.5:1 on code-bg', () => {
      expect(contrast(get('fg'), get('code-bg'))).toBeGreaterThanOrEqual(4.5);
    });

    // Rule and icon are non-text graphics (WCAG 1.4.11): 3:1 against the slide.
    test('every callout color reaches 3:1 on bg', () => {
      // The vocabulary's default for each kind, unless the theme sets the token.
      const colors = [
        ...vocabularyCss.matchAll(
          /var\(--emiljs-callout-([a-z]+)-color,\s*(#[0-9a-f]{6})\)/gi,
        ),
      ].map((m) => t.get(`callout-${m[1]}-color`) ?? m[2]!);
      expect(colors).toHaveLength(5);
      for (const color of colors) {
        expect(contrast(color, get('bg'))).toBeGreaterThanOrEqual(3);
      }
    });
  });
});
