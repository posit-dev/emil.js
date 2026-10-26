/** Small color helpers for `ColorPicker`: hex <-> HSV, with no dependencies. */

export interface Hsv {
  /** Hue in degrees, 0-360. */
  h: number;
  /** Saturation, 0-1. */
  s: number;
  /** Value (brightness), 0-1. */
  v: number;
}

/** Normalize `#abc`, `abc`, `#aabbcc` or `aabbcc` to lowercase `#rrggbb`, or null when it is not a hex color. */
export function normalizeHex(input: string): string | null {
  const m = input.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let hex = m[1]!.toLowerCase();
  if (hex.length === 3) {
    hex = [...hex].map((c) => c + c).join('');
  }
  return `#${hex}`;
}

export function hexToHsv(hex: string): Hsv | null {
  const n = normalizeHex(hex);
  if (!n) return null;
  const r = parseInt(n.slice(1, 3), 16) / 255;
  const g = parseInt(n.slice(3, 5), 16) / 255;
  const b = parseInt(n.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const to = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${to(f(5))}${to(f(3))}${to(f(1))}`;
}

let ctx: CanvasRenderingContext2D | null | undefined;

/** Resolve any CSS color (`rgb()`, a name, `oklch()`, ...) to `#rrggbb`; hex is handled without a canvas, and null means unparseable or no canvas. */
export function cssToHex(color: string): string | null {
  const hex = normalizeHex(color);
  if (hex) return hex;
  if (typeof document === 'undefined') return null;
  if (ctx === undefined) {
    try {
      ctx = document.createElement('canvas').getContext('2d');
    } catch {
      ctx = null;
    }
  }
  if (!ctx) return null;
  // An unparseable fillStyle is ignored, so seed two different values to
  // tell "invalid" from a genuine result.
  ctx.fillStyle = '#000000';
  ctx.fillStyle = color;
  const a = String(ctx.fillStyle);
  ctx.fillStyle = '#ffffff';
  ctx.fillStyle = color;
  const b = String(ctx.fillStyle);
  return a === b ? normalizeHex(a) : null;
}
