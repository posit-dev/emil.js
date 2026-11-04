/**
 * Color parsing and WCAG contrast for the theme lint. Only literal colors are
 * understood (hex, `rgb()`, `hsl()`, named colors); anything else (`oklch`,
 * `color-mix`, `var()` chains) parses to `undefined` so the lint can say
 * "could not check" instead of guessing.
 */

// CSS Color Level 4 named colors, as `name:rrggbb`.
const NAMED = `aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32`;

const NAMED_COLORS = new Map<string, string>(
  NAMED.split(' ').map((entry) => {
    const [name, hex] = entry.split(':') as [string, string];
    return [name, hex];
  }),
);

/** Whether `word` is a CSS named color (case-insensitive). */
export function isNamedColor(word: string): boolean {
  return NAMED_COLORS.has(word.toLowerCase());
}

export type Rgb = readonly [number, number, number];

const clamp255 = (n: number) => Math.min(255, Math.max(0, n));

function parseChannel(raw: string): number | undefined {
  const m = /^([+-]?\d*\.?\d+)(%?)$/.exec(raw);
  if (!m) return undefined;
  const n = Number(m[1]);
  return clamp255(m[2] ? (n / 100) * 255 : n);
}

function parseAlpha(raw: string | undefined): boolean {
  // An alpha below 1 means the color is not opaque, so the contrast is not a
  // fixed number. Treat it as unresolvable rather than ignoring the alpha.
  if (raw === undefined) return true;
  const m = /^([+-]?\d*\.?\d+)(%?)$/.exec(raw);
  if (!m) return false;
  const n = Number(m[1]);
  return (m[2] ? n / 100 : n) >= 1;
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(1, Math.max(0, s));
  const lig = Math.min(1, Math.max(0, l));
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const a = sat * Math.min(lig, 1 - lig);
    return lig - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/**
 * Parse a literal opaque color to RGB, or `undefined` for anything else
 * (including translucent colors and non-sRGB color functions).
 */
export function parseColor(value: string): Rgb | undefined {
  const v = value.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v)?.[1];
  if (hex) {
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  const named = NAMED_COLORS.get(v);
  if (named) {
    const n = parseInt(named, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  const fn = /^(rgba?|hsla?)\(\s*([^)]*)\)$/.exec(v);
  if (fn) {
    // Both the comma form and the space/slash form.
    const parts = fn[2]!.split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return undefined;
    if (!parseAlpha(parts[3])) return undefined;
    if (fn[1]!.startsWith('rgb')) {
      const channels = parts.slice(0, 3).map(parseChannel);
      if (channels.some((c) => c === undefined)) return undefined;
      return channels as unknown as Rgb;
    }
    const h = /^([+-]?\d*\.?\d+)(deg)?$/.exec(parts[0]!);
    const s = /^([+-]?\d*\.?\d+)%$/.exec(parts[1]!);
    const l = /^([+-]?\d*\.?\d+)%$/.exec(parts[2]!);
    if (!h || !s || !l) return undefined;
    return hslToRgb(Number(h[1]), Number(s[1]) / 100, Number(l[1]) / 100);
  }

  return undefined;
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance. */
export function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio between two colors (1 to 21). */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
