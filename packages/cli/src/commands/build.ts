/**
 * `emiljs build` — parse a deck, emit the contract HTML, and write a static
 * build. By default a multi-file emit: index.html + linked emiljs.css (core's
 * base.css) + theme.css + the runtime bundle for deck mode + copied assets.
 * With `--self-contained` (Stage 3, M3.a) it inlines CSS, the runtime, and
 * local assets into a single portable index.html.
 */
import {
  cpSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  emit,
  fontFaceCss,
  fontHeadHtml,
  googleFontCssUrl,
  parse,
  providerFonts,
} from '@emiljs/core';
import type { Deck, Mode } from '@emiljs/core';
import { renderDocument, type CssSource } from '../document.js';
import {
  inlineAssets,
  inlineCss,
  type SkippedAsset,
} from '../export/inline.js';
import {
  inlineFetchedFonts,
  writeFetchedFonts,
  type FetchedFonts,
} from '../export/fontFetch.js';
import { copyFontFiles, warnFonts } from '../export/fonts.js';
import { ogMetaTags, OG_DEFAULTS, resolveOgSlide } from '../export/og.js';
import {
  copyThemeRefs,
  inlineThemeRefs,
  themeAssetOutPath,
  type MissingThemeAsset,
} from '../export/themeAssets.js';
import { baseCssPath, runtimeBundlePath } from '../paths.js';
import {
  aspectPrintCss,
  normalizeTheme,
  resolveThemeAssetPath,
  resolveThemeCss,
} from '../theme.js';

/** Default max bytes to inline per asset; larger ones stay external (M3.a). */
const DEFAULT_ASSET_INLINE_LIMIT = 100 * 1024;

/** Map document frontmatter to runtime options (frontmatter autoplay is in seconds). */
function runtimeOptions(deck: Deck): Record<string, unknown> {
  const opts: Record<string, unknown> = {};
  const autoplay = deck.frontmatter.autoplay;
  if (typeof autoplay === 'number') opts.autoplay = autoplay * 1000;
  return opts;
}

export interface BuildOptions {
  out?: string;
  mode?: 'scroll' | 'deck' | 'print';
  sanitize?: boolean;
  /** Override the document `theme:` frontmatter (bundled name, path, or package). */
  theme?: string;
  /** Emit one portable HTML file with CSS, runtime, and assets inlined. */
  selfContained?: boolean;
  /** Max bytes to inline per asset; larger assets stay external. */
  assetInlineLimit?: number;
  /** Generate + link a social card: `auto`/`true` (slide 1), `slide-N`, or a number. */
  ogImage?: string | number | boolean;
  /**
   * Provider fonts already downloaded by `fetchProviderFonts` (issue #227,
   * opt-in `--fetch-fonts`). `build()` is synchronous, so the network step runs
   * first in the caller, which owns the policy. Fonts not in `ok` keep their
   * remote `<link>`.
   */
  fetchedFonts?: FetchedFonts;
}

/** Warn when self-contained left assets external, so the claim stays honest. */
function warnSkipped(skipped: SkippedAsset[]): void {
  if (skipped.length === 0) return;
  const seen = new Map<string, SkippedAsset>();
  for (const s of skipped) if (!seen.has(s.path)) seen.set(s.path, s);
  console.warn(
    `Self-contained: ${seen.size} asset(s) left external ` +
      `(build is not fully portable):`,
  );
  for (const s of seen.values()) {
    const kb = (s.size / 1024).toFixed(1);
    console.warn(`  - ${s.ref} (${kb} KB, ${s.reason})`);
  }
}

/** A provider font that failed to download keeps its remote `<link>`; say so. */
function warnFetchFailures(fetched: FetchedFonts | undefined): void {
  for (const f of fetched?.failed ?? []) {
    console.warn(
      `fonts: could not download ${f.url} (${f.reason}); keeping the remote link`,
    );
  }
}

/** A self-contained build with provider fonts still loaded remotely is not portable. */
function warnRemoteFonts(count: number): void {
  if (count === 0) return;
  console.warn(
    `Self-contained: ${count} provider font(s) still load from the provider ` +
      `(build is not fully portable); pass --fetch-fonts to download them.`,
  );
}

/** An unfilled placeholder block (contract SPEC A25), found in the emitted fragment. */
interface UnfilledPlaceholder {
  slideId: string;
  text: string;
}

/** `sanitize-html`/markdown-it's own renderer both HTML-escape attribute values; undo that for a readable console warning (not a trust boundary — this only touches the CLI's own stdout). */
function decodeAttrEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/**
 * Finds every unfilled placeholder block (SPEC A25) in the emitted fragment,
 * grouped by the slide `<section>` it's in. Scans the final HTML string
 * rather than re-parsing each slide's Markdown separately, since `emit()`'s
 * output is already the single source of truth for what actually shipped.
 */
function findPlaceholders(fragment: string): UnfilledPlaceholder[] {
  const found: UnfilledPlaceholder[] = [];
  const sectionRe = /<section[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g;
  for (const [, slideId, body] of fragment.matchAll(sectionRe)) {
    const textRe = /data-emiljs-placeholder-text="([^"]*)"/g;
    for (const [, text] of (body ?? '').matchAll(textRe)) {
      found.push({ slideId: slideId!, text: decodeAttrEntities(text ?? '') });
    }
  }
  return found;
}

/** Flags unfilled placeholders at build time (contract SPEC A25, issue #274): non-blocking — the build still ships normally — so an author notices before presenting/publishing rather than silently shipping literal scaffolding prompt text as real content. */
function warnPlaceholders(placeholders: UnfilledPlaceholder[]): void {
  if (placeholders.length === 0) return;
  console.warn(
    `${placeholders.length} unfilled placeholder(s) in this deck ` +
      `(not blocking, build shipped anyway):`,
  );
  for (const p of placeholders) {
    console.warn(`  - ${p.slideId}: "${p.text}"`);
  }
}

/** A `theme:<ref>` (issue #270) the active theme ships no matching asset for: non-blocking, same shape as `warnPlaceholders`/`warnSkipped`. */
function warnMissingThemeAssets(missing: MissingThemeAsset[]): void {
  if (missing.length === 0) return;
  console.warn(
    `${missing.length} theme: asset reference(s) the active theme has no ` +
      `matching file for (left unresolved):`,
  );
  for (const m of missing) console.warn(`  - theme:${m.ref}`);
}

export function build(input: string, options: BuildOptions = {}): string {
  const mode = options.mode ?? 'deck';
  const inputPath = resolve(input);
  const deckDir = dirname(inputPath);
  const outDir = resolve(options.out ?? 'dist');

  const deck = parse(readFileSync(inputPath, 'utf8'));

  // `self-contained` is a contract document key; the inline knobs below are
  // CLI-only tool options, read loosely so they need no contract change.
  const fm = deck.frontmatter as Record<string, unknown>;
  const selfContained =
    options.selfContained ?? deck.frontmatter['self-contained'] === true;
  const limit =
    coerceNumber(options.assetInlineLimit) ??
    coerceNumber(fm.assetInlineLimit) ??
    DEFAULT_ASSET_INLINE_LIMIT;
  const noInline = Array.isArray(fm.noInline) ? (fm.noInline as string[]) : [];

  // A social card is linked here (browser-free); the card PNG itself is
  // rendered by a lazy post-build step (cli.ts) so a plain build needs no
  // browser. CLI flag overrides frontmatter `ogImage`.
  const ogSlide = resolveOgSlide(
    options.ogImage ?? (fm.ogImage as string | number | boolean | undefined),
  );
  // Provider fonts (`provider:`) that were not downloaded load from the
  // provider's `<link>`; downloaded ones are local `@font-face` rules instead.
  const fetched = options.fetchedFonts;
  const remoteFonts = providerFonts(deck.frontmatter.fonts).filter(
    (f) => !fetched?.ok.includes(googleFontCssUrl(f)),
  );
  warnFetchFailures(fetched);
  const headExtra =
    [
      ogSlide != null ? ogMetaTags(OG_DEFAULTS.file) : '',
      fontHeadHtml(remoteFonts),
    ]
      .filter(Boolean)
      .join('\n') || undefined;

  // Deck and scroll modes both emit the scroll baseline DOM (data-mode="scroll",
  // the static artifact); deck additionally ships the runtime that upgrades it.
  const emittedMode: Mode = mode === 'print' ? 'print' : 'scroll';
  const includeRuntime = mode === 'deck';

  const { html: fragment } = emit(deck, {
    mode: emittedMode,
    sanitize: options.sanitize ?? false,
  });
  warnPlaceholders(findPlaceholders(fragment));

  // Resolve the active theme (CLI override wins over frontmatter) and combine
  // with the aspect print size; theme CSS follows base.css so it wins.
  const themeCss = resolveThemeCss(
    options.theme ?? deck.frontmatter.theme,
    deckDir,
    deck.frontmatter.vocabulary ?? true,
  );
  const aspectCss = aspectPrintCss(deck.frontmatter.aspect);
  // The deck's `fonts:` declarations (SPEC A31) ride in the same stylesheet.
  const themeCssText = [
    themeCss,
    fontFaceCss(deck.frontmatter.fonts),
    fetched?.css,
    aspectCss,
  ]
    .filter(Boolean)
    .join('\n');
  const theme = normalizeTheme(options.theme ?? deck.frontmatter.theme);

  mkdirSync(outDir, { recursive: true });

  const doc = selfContained
    ? renderSelfContained({
        deck,
        fragment,
        baseCssText: readFileSync(baseCssPath(), 'utf8'),
        themeCssText,
        includeRuntime,
        deckDir,
        theme,
        outDir,
        limit,
        noInline,
        headExtra,
        fetchedFonts: fetched,
        remoteFontCount: remoteFonts.length,
      })
    : renderLinked({
        deck,
        fragment,
        themeCssText,
        includeRuntime,
        outDir,
        deckDir,
        theme,
        headExtra,
        fetchedFonts: fetched,
        remoteFontCount: remoteFonts.length,
      });

  const outFile = join(outDir, 'index.html');
  writeFileSync(outFile, doc);
  return outFile;
}

interface RenderContext {
  deck: Deck;
  fragment: string;
  themeCssText: string;
  includeRuntime: boolean;
  deckDir: string;
  /** The resolved, normalized `theme` source list (issue #270's `theme:<ref>` resolves against its last/active entry). */
  theme: string[];
  /** Extra `<head>` markup (e.g. the social-card meta tags). */
  headExtra?: string;
  /** Provider fonts downloaded at build time (their files + rules), if any. */
  fetchedFonts?: FetchedFonts;
  /** Provider fonts still loaded from the provider at view time. */
  remoteFontCount: number;
}

/** The default multi-file emit: linked CSS/JS + copied assets. */
function renderLinked(ctx: RenderContext & { outDir: string }): string {
  copyFileSync(baseCssPath(), join(ctx.outDir, 'emiljs.css'));
  if (ctx.includeRuntime) {
    copyFileSync(runtimeBundlePath(), join(ctx.outDir, 'emiljs-runtime.js'));
  }

  const assetsDir = join(ctx.deckDir, 'assets');
  if (existsSync(assetsDir)) {
    cpSync(assetsDir, join(ctx.outDir, 'assets'), { recursive: true });
  }

  const resolveRef = (ref: string) =>
    resolveThemeAssetPath(ctx.theme, ctx.deckDir, ref);
  const copyInto = (abs: string, ref: string) => {
    const dest = themeAssetOutPath(ctx.outDir, ref);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(abs, dest);
    return `theme-assets/${ref}`;
  };
  const { html: fragment, missing } = copyThemeRefs(
    ctx.fragment,
    resolveRef,
    copyInto,
  );
  // `theme:` refs also appear in the stylesheet (a `fonts:` `src`); theme.css
  // sits at the output root, so `theme-assets/<ref>` resolves from it too.
  const themeCss = copyThemeRefs(ctx.themeCssText, resolveRef, copyInto);
  warnMissingThemeAssets([...missing, ...themeCss.missing]);
  writeFileSync(join(ctx.outDir, 'theme.css'), themeCss.html);

  warnFonts(ctx.deck, copyFontFiles(ctx.deck, ctx.deckDir, ctx.outDir));
  if (ctx.fetchedFonts) writeFetchedFonts(ctx.fetchedFonts, ctx.outDir);

  const css: CssSource[] = [{ href: 'emiljs.css' }, { href: 'theme.css' }];
  return renderDocument({
    fragment,
    lang: ctx.deck.frontmatter.lang ?? 'en',
    title: ctx.deck.frontmatter.title ?? 'emil.js',
    css,
    runtimeSrc: ctx.includeRuntime ? 'emiljs-runtime.js' : undefined,
    runtimeOptions: ctx.includeRuntime ? runtimeOptions(ctx.deck) : undefined,
    headExtra: ctx.headExtra,
  });
}

/** The single-file emit: CSS, runtime, and local assets inlined (M3.a). */
function renderSelfContained(
  ctx: RenderContext & {
    baseCssText: string;
    outDir: string;
    limit: number;
    noInline: readonly string[];
  },
): string {
  const inlineOpts = {
    baseDir: ctx.deckDir,
    limit: ctx.limit,
    noInline: ctx.noInline,
  };
  const skipped: SkippedAsset[] = [];

  const base = inlineCss(ctx.baseCssText, inlineOpts);
  const resolveRef = (ref: string) =>
    resolveThemeAssetPath(ctx.theme, ctx.deckDir, ref);
  // Resolve `theme:` refs in the stylesheet (a `fonts:` `src`) to data URIs
  // first; the deck-relative pass below then inlines the remaining local ones.
  const themeResolved = inlineThemeRefs(ctx.themeCssText, resolveRef);
  // Downloaded provider fonts are not in the deck folder, so inline them
  // directly (over-limit ones are written out and reported like any asset).
  const fetchedInlined = ctx.fetchedFonts
    ? inlineFetchedFonts(
        themeResolved.html,
        ctx.fetchedFonts,
        ctx.limit,
        ctx.outDir,
      )
    : { css: themeResolved.html, external: [] };
  const theme = inlineCss(fetchedInlined.css, inlineOpts);
  skipped.push(...base.skipped, ...theme.skipped);
  for (const e of fetchedInlined.external) {
    skipped.push({
      ref: e.ref,
      path: e.path,
      reason: 'over-limit',
      size: e.size,
    });
  }
  warnRemoteFonts(ctx.remoteFontCount);

  const { html: fragment, missing } = inlineThemeRefs(ctx.fragment, resolveRef);
  warnMissingThemeAssets([...missing, ...themeResolved.missing]);

  const css: CssSource[] = [{ inline: base.css }, { inline: theme.css }];
  const doc = renderDocument({
    fragment,
    lang: ctx.deck.frontmatter.lang ?? 'en',
    title: ctx.deck.frontmatter.title ?? 'emil.js',
    css,
    runtimeInline: ctx.includeRuntime
      ? readFileSync(runtimeBundlePath(), 'utf8')
      : undefined,
    runtimeOptions: ctx.includeRuntime ? runtimeOptions(ctx.deck) : undefined,
    headExtra: ctx.headExtra,
  });

  const inlined = inlineAssets(doc, inlineOpts);
  skipped.push(...inlined.skipped);

  // Assets left external (over-limit / opted-out) still need their files on
  // disk; copy the sibling assets/ so those references resolve.
  if (skipped.length > 0) {
    const assetsDir = join(ctx.deckDir, 'assets');
    if (existsSync(assetsDir)) {
      cpSync(assetsDir, join(ctx.outDir, 'assets'), { recursive: true });
    }
  }

  // Fonts left external also need their files (they usually live outside
  // `assets/`); copy just those, so inlined fonts add nothing to the output.
  warnFonts(
    ctx.deck,
    copyFontFiles(
      ctx.deck,
      ctx.deckDir,
      ctx.outDir,
      new Set(skipped.map((s) => s.path)),
    ),
  );

  warnSkipped(skipped);
  return inlined.html;
}

function coerceNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && value >= 0) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return undefined;
}
