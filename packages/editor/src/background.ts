/**
 * Pure parse/format helpers backing `BackgroundField` (`SlidePropertyEditor.tsx`,
 * issue #136). `background` (SPEC A3) is a verbatim CSS `<image>` written to
 * `--slide-bg`, applied as `background-image` (issue #76) — it can no longer
 * hold a plain color, since a per-slide flat color has its own non-destructive
 * path through `style: { bg }` (which only ever touches `--emiljs-bg`, never
 * resetting whatever a theme layered via `background-image`). These helpers
 * sniff which picker panel the field's two independent inputs (`background`
 * and the `bg` style token) belong in, and round-trip a panel's structured
 * state back to the same CSS-value string, so the write-back path
 * (`editSlideConfig`) never changes shape.
 */

export type BackgroundKind = 'color' | 'gradient' | 'image' | 'raw';

/**
 * Detect which picker panel a slide's current background state belongs in.
 * `bgToken` (the `style.bg` override) takes priority: color and
 * background/image are mutually exclusive in this UI, and committing a
 * color always clears `background` (see `SlidePropertyEditor`), so a set
 * `bgToken` unambiguously means the color panel regardless of any stale
 * `background` value.
 */
export function sniffBackgroundKind(
  background: string | undefined,
  bgToken: string | undefined,
): BackgroundKind {
  if ((bgToken ?? '').trim() !== '') return 'color';
  const trimmed = (background ?? '').trim();
  if (trimmed === '') return 'color';
  if (/^url\(/i.test(trimmed)) return 'image';
  if (/^(?:linear|radial)-gradient\(/i.test(trimmed)) {
    return parseGradient(trimmed) ? 'gradient' : 'raw';
  }
  return 'raw';
}

export interface GradientStop {
  color: string;
  /** Percent along the gradient axis, 0-100. */
  position: number;
}

export interface GradientState {
  type: 'linear' | 'radial';
  /** Degrees, linear gradients only. */
  angle: number;
  stops: GradientStop[];
}

/** Parse a `linear-gradient(...)`/`radial-gradient(...)` CSS value; `null` for anything else, including forms this editor doesn't build (e.g. non-percent stop positions, multiple radial shapes). */
export function parseGradient(value: string): GradientState | null {
  const trimmed = value.trim();
  const match = /^(linear|radial)-gradient\(\s*(.*)\s*\)$/i.exec(trimmed);
  if (!match) return null;
  const type = match[1]!.toLowerCase() as 'linear' | 'radial';
  const parts = (match[2] ?? '').split(',').map((p) => p.trim());
  if (parts.length === 0) return null;

  let angle = 180;
  let stopParts = parts;
  if (type === 'linear') {
    const angleMatch = /^(-?\d+(?:\.\d+)?)deg$/i.exec(parts[0]!);
    if (angleMatch) {
      angle = Number(angleMatch[1]);
      stopParts = parts.slice(1);
    }
  }

  const stops: GradientStop[] = [];
  for (const part of stopParts) {
    const stopMatch = /^(.+?)\s+(-?\d+(?:\.\d+)?)%$/.exec(part);
    if (!stopMatch) return null;
    stops.push({
      color: stopMatch[1]!.trim(),
      position: Number(stopMatch[2]),
    });
  }
  if (stops.length === 0) return null;

  return { type, angle, stops };
}

/** Emit a `GradientState` back to its CSS value. */
export function formatGradient(state: GradientState): string {
  const stops = state.stops.map((s) => `${s.color} ${s.position}%`).join(', ');
  if (state.type === 'radial') return `radial-gradient(${stops})`;
  return `linear-gradient(${state.angle}deg, ${stops})`;
}

/** Unwrap a `url(...)` CSS value (quoted or bare) to its path/URL; `null` for anything else. */
export function parseImageUrl(value: string): string | null {
  const match = /^url\(\s*(.*?)\s*\)$/i.exec(value.trim());
  if (!match) return null;
  const inner = match[1] ?? '';
  const quoted = /^(['"])(.*)\1$/.exec(inner);
  return quoted ? quoted[2]! : inner;
}

/** Wrap a path/URL into a `url(...)` CSS value. */
export function formatImageUrl(path: string): string {
  return `url(${path})`;
}
