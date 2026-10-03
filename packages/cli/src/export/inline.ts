/**
 * Asset inlining for `--self-contained` builds (Stage 3, M3.a). Pure string
 * transforms (no browser): rewrite local resource references into `data:` URIs
 * so the deck is one portable file. Absolute/remote refs, files over the size
 * limit, and opted-out assets are left external and reported back so the build
 * can warn that the file is not fully self-contained.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';

/** MIME type by file extension for the assets we embed as data URIs. */
export const MIME: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};

export interface InlineOptions {
  /** Directory local references resolve against (the deck source directory). */
  baseDir: string;
  /** Max bytes to embed; larger assets stay external. `undefined` = no limit. */
  limit?: number;
  /** Reference paths (relative to `baseDir`) the author opted out of inlining. */
  noInline?: readonly string[];
}

/** An asset left external, with why, so the build can warn honestly. */
export interface SkippedAsset {
  ref: string;
  path: string;
  reason: 'over-limit' | 'opt-out';
  size: number;
}

/** A reference that cannot be resolved to a local file under `baseDir`. */
function isExternal(ref: string): boolean {
  // scheme: (http:, data:, mailto:, …), protocol-relative //, root-relative /,
  // or an in-page fragment #. Only bare relative refs point at local files.
  return /^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(ref);
}

/**
 * Resolve one reference to a `data:` URI, or return it unchanged (and record a
 * skip) when it is remote, missing, over the limit, or opted out.
 */
function toDataUri(
  ref: string,
  opts: InlineOptions,
  skipped: SkippedAsset[],
  optOut: boolean,
): string {
  const trimmed = ref.trim();
  const clean = (trimmed.split('?')[0] ?? '').split('#')[0] ?? '';
  if (clean === '' || isExternal(clean)) return ref;

  const abs = resolve(opts.baseDir, decodeURIComponent(clean));
  if (!existsSync(abs) || !statSync(abs).isFile()) return ref;
  const size = statSync(abs).size;

  const explicitOptOut =
    optOut ||
    (opts.noInline ?? []).some((p) => resolve(opts.baseDir, p) === abs);
  if (explicitOptOut) {
    skipped.push({ ref: trimmed, path: abs, reason: 'opt-out', size });
    return ref;
  }
  if (opts.limit != null && size > opts.limit) {
    skipped.push({ ref: trimmed, path: abs, reason: 'over-limit', size });
    return ref;
  }

  const mime = MIME[extname(abs).toLowerCase()] ?? 'application/octet-stream';
  return `data:${mime};base64,${readFileSync(abs).toString('base64')}`;
}

/** Rewrite every `url(...)` in a chunk of CSS/style text against `opts`. */
function rewriteUrls(
  text: string,
  opts: InlineOptions,
  skipped: SkippedAsset[],
  optOut: boolean,
): string {
  return text.replace(
    /url\(\s*(['"]?)([^'")]+)\1\s*\)/g,
    (_m, q: string, ref: string) =>
      `url(${q}${toDataUri(ref, opts, skipped, optOut)}${q})`,
  );
}

/** Rewrite `url(...)` references inside stylesheet text to data URIs. */
export function inlineCss(
  css: string,
  opts: InlineOptions,
): { css: string; skipped: SkippedAsset[] } {
  const skipped: SkippedAsset[] = [];
  return { css: rewriteUrls(css, opts, skipped, false), skipped };
}

// Elements that can carry an inline-able resource reference. Anchors (`<a>`) are
// deliberately excluded so document links stay links, not data URIs.
const RESOURCE_TAG = /<(img|source|video|audio|input|script|link)\b[^>]*>/gi;
const OPT_OUT_ATTR = /\bdata-inline\s*=\s*(['"])false\1/i;

/**
 * Rewrite local `src` / `poster` / `href` / `srcset` references in HTML to data
 * URIs. Per-element opt-out via `data-inline="false"`.
 */
export function inlineAssets(
  html: string,
  opts: InlineOptions,
): { html: string; skipped: SkippedAsset[] } {
  const skipped: SkippedAsset[] = [];
  // Inline `style="…url(assets/x)…"` attributes (per-slide backgrounds emit as
  // an inline custom property), matched before resource tags so both run.
  const withStyles = html.replace(
    /\bstyle\s*=\s*(['"])([^'"]*)\1/gi,
    (_m, q: string, val: string) =>
      val.includes('url(')
        ? `style=${q}${rewriteUrls(val, opts, skipped, false)}${q}`
        : `style=${q}${val}${q}`,
  );
  const out = withStyles.replace(RESOURCE_TAG, (tag) => {
    const optOut = OPT_OUT_ATTR.test(tag);
    let t = tag.replace(
      /\b(src|poster|href)\s*=\s*(['"])([^'"]*)\2/gi,
      (_m, attr: string, q: string, ref: string) =>
        `${attr}=${q}${toDataUri(ref, opts, skipped, optOut)}${q}`,
    );
    t = t.replace(
      /\bsrcset\s*=\s*(['"])([^'"]*)\1/gi,
      (_m, q: string, val: string) => {
        const rewritten = val
          .split(',')
          .map((part) => {
            const [ref = '', ...descriptor] = part.trim().split(/\s+/);
            return [toDataUri(ref, opts, skipped, optOut), ...descriptor].join(
              ' ',
            );
          })
          .join(', ');
        return `srcset=${q}${rewritten}${q}`;
      },
    );
    return t;
  });
  return { html: out, skipped };
}
