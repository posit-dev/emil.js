/**
 * Build-time download of provider fonts (issue #227, phase 3), the opt-in
 * `--fetch-fonts` path that makes a `provider:` font offline-safe: fetch the
 * provider's stylesheet, download every font file it names, and rewrite the
 * stylesheet's `url(...)`s to local files so the existing copy / inline paths
 * take over.
 *
 * This is async (the network) while `build()` is synchronous, so callers run
 * it first and pass the result in (`BuildOptions.fetchedFonts`). That also
 * keeps the policy (fetch or not) in the caller: the CLI defaults to off, and
 * the editor can decide for itself. Downloads are cached by URL on disk, so a
 * repeat build, or CI with a warm cache, needs no network at all.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { googleFontCssUrl, providerFonts } from '@emiljs/core';
import type { Deck } from '@emiljs/core';

/** Directory (relative to the output root) fetched font files are written under. */
export const FETCHED_FONT_DIR = 'provider-fonts';

/**
 * Google serves woff2 (with `unicode-range` subsets) only to a modern browser
 * user agent; an unknown one gets legacy ttf.
 */
const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

export interface FetchedFonts {
  /** `@font-face` rules for the fonts that downloaded, `url(...)`s pointing at `FETCHED_FONT_DIR/<hash>.woff2`. */
  css: string;
  /** Downloaded files, keyed by their path relative to the output root. */
  files: Map<string, Uint8Array>;
  /** The provider stylesheet URLs that downloaded fully (the rest stay remote). */
  ok: string[];
  /** Provider stylesheet URLs that could not be downloaded, each with why. */
  failed: { url: string; reason: string }[];
}

export interface FetchFontsOptions {
  /** Injected for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /** Download cache directory; defaults to `$EMILJS_CACHE_DIR/fonts` or `~/.cache/emiljs/fonts`. */
  cacheDir?: string;
}

function defaultCacheDir(): string {
  const base =
    process.env.EMILJS_CACHE_DIR ?? join(homedir(), '.cache', 'emiljs');
  return join(base, 'fonts');
}

function hash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16);
}

/** A cached download: read it if present, else fetch and store it. */
async function cached(
  cacheDir: string,
  key: string,
  download: () => Promise<Uint8Array>,
): Promise<Uint8Array> {
  const file = join(cacheDir, key);
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  const bytes = await download();
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(file, bytes);
  return bytes;
}

async function download(
  doFetch: typeof fetch,
  url: string,
  headers?: Record<string, string>,
): Promise<Uint8Array> {
  const res = await doFetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
  return new Uint8Array(await res.arrayBuffer());
}

/** The remote font file URLs a provider stylesheet names. */
function fontUrls(css: string): string[] {
  return [
    ...new Set(
      [...css.matchAll(/url\(\s*(['"]?)(https:\/\/[^'")\s]+)\1\s*\)/g)].map(
        (m) => m[2]!,
      ),
    ),
  ];
}

/**
 * Download every provider font a deck declares. A font that fails to download
 * (offline, 404) is reported in `failed` and left out of `css`/`files`, so the
 * build keeps its remote `<link>` for it rather than shipping a broken rule.
 */
export async function fetchProviderFonts(
  deck: Deck,
  options: FetchFontsOptions = {},
): Promise<FetchedFonts> {
  const doFetch = options.fetch ?? fetch;
  const cacheDir = options.cacheDir ?? defaultCacheDir();
  const result: FetchedFonts = {
    css: '',
    files: new Map(),
    ok: [],
    failed: [],
  };
  const sheets: string[] = [];

  for (const font of providerFonts(deck.frontmatter.fonts)) {
    const url = googleFontCssUrl(font);
    try {
      const cssBytes = await cached(cacheDir, `${hash(url)}.css`, () =>
        download(doFetch, url, { 'User-Agent': BROWSER_UA }),
      );
      let css = new TextDecoder().decode(cssBytes);
      const files = new Map<string, Uint8Array>();
      for (const remote of fontUrls(css)) {
        const rel = `${FETCHED_FONT_DIR}/${hash(remote)}.woff2`;
        const bytes = await cached(cacheDir, `${hash(remote)}.woff2`, () =>
          download(doFetch, remote),
        );
        files.set(rel, bytes);
        css = css.split(remote).join(rel);
      }
      if (files.size === 0) throw new Error('no font files in the stylesheet');
      for (const [rel, bytes] of files) result.files.set(rel, bytes);
      sheets.push(css.trim());
      result.ok.push(url);
    } catch (err) {
      result.failed.push({
        url,
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  result.css = sheets.join('\n');
  return result;
}

/** Write every downloaded font file under `outDir` (a linked build; the CSS refs already point at them). */
export function writeFetchedFonts(fonts: FetchedFonts, outDir: string): void {
  for (const [rel, bytes] of fonts.files) {
    const dest = join(outDir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
}

/**
 * Inline downloaded fonts into `css` as `data:` URIs for a self-contained
 * build. A file over `limit` stays a relative ref and is written under
 * `outDir` instead, and is returned in `external` so the build can warn.
 */
export function inlineFetchedFonts(
  css: string,
  fonts: FetchedFonts,
  limit: number | undefined,
  outDir: string,
): { css: string; external: { ref: string; path: string; size: number }[] } {
  const external: { ref: string; path: string; size: number }[] = [];
  let out = css;
  for (const [rel, bytes] of fonts.files) {
    if (!out.includes(rel)) continue;
    if (limit != null && bytes.byteLength > limit) {
      const dest = join(outDir, rel);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, bytes);
      external.push({ ref: rel, path: dest, size: bytes.byteLength });
      continue;
    }
    const data = `data:font/woff2;base64,${Buffer.from(bytes).toString('base64')}`;
    out = out.split(rel).join(data);
  }
  return { css: out, external };
}
