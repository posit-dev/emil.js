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
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  createExtensionRegistry,
  emit,
  extensionCss,
  fontFaceCss,
  fontHeadHtml,
  googleFontCssUrl,
  parse,
  providerFonts,
} from '@emiljs/core';
import type { Deck, ExtensionRegistry, Mode } from '@emiljs/core';
import { renderDocument, type CssSource } from '../document.js';
import { builtinDefaults } from '../builtins.js';
import { extensionScripts } from '../extension-runtime.js';
import type { ExtensionScript } from '../extension-runtime.js';
import { forwardExtensionWarnings } from '../extension-warnings.js';
import type { Highlighter } from '../highlight.js';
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
import { getAssets } from '../assets.js';
import { consoleSink, type WarningSink } from '../warnings.js';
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
  if (deck.frontmatter.loop === true) opts.loop = true;
  return opts;
}

export interface BuildOptions {
  out?: string;
  /**
   * Write the document to this exact file instead of `<out>/index.html`; the
   * output folder is then its directory. Used by the embeddable `buildDeck`.
   */
  outFile?: string;
  /**
   * With `selfContained`: whether the deck's local assets (images and other
   * files beside the deck) are inlined as data URIs (`inline`, the default) or
   * left as references that resolve from the deck folder (`external`). CSS and
   * the runtime are inlined either way.
   */
  localAssets?: 'inline' | 'external';
  /** Receives each non-blocking warning; defaults to `console.warn`. */
  onWarning?: WarningSink;
  mode?: 'scroll' | 'deck' | 'print';
  sanitize?: boolean;
  /** Override the document `theme:` frontmatter (bundled name, path, or package). */
  theme?: string | string[];
  /** Emit one portable HTML file with CSS, runtime, and assets inlined. */
  selfContained?: boolean;
  /** Max bytes to inline per asset; larger assets stay external. */
  assetInlineLimit?: number;
  /**
   * `false` strips every `::: notes` block from the output (the `--no-notes`
   * flag), as the `notes: false` document key does; absent defers to the key.
   */
  notes?: boolean;
  /** Generate + link a social card: `auto`/`true` (slide 1), `slide-N`, or a number. */
  ogImage?: string | number | boolean;
  /**
   * Provider fonts already downloaded by `fetchProviderFonts` (issue #227,
   * opt-in `--fetch-fonts`). `build()` is synchronous, so the network step runs
   * first in the caller, which owns the policy. Fonts not in `ok` keep their
   * remote `<link>`.
   */
  fetchedFonts?: FetchedFonts;
  /**
   * A ready syntax highlighter (see `loadHighlighter`, which resolves the
   * deck's `highlight:` key). Setup is async, so like `fetchedFonts` the
   * caller runs it first. Its hook is registered for this build only, and its
   * stylesheet rides in the theme CSS.
   */
  highlighter?: Highlighter;
  /**
   * The deck's loaded extensions (see `loadExtensions`, which resolves the
   * `extensions:` key). Loading is async, so like the highlighter the caller
   * runs it first. Warnings the extensions' hooks raise while building are
   * reported through `onWarning`.
   */
  extensions?: ExtensionRegistry;
}

/** Warn when self-contained left assets external, so the claim stays honest. */
function warnSkipped(skipped: SkippedAsset[], warn: WarningSink): void {
  if (skipped.length === 0) return;
  const seen = new Map<string, SkippedAsset>();
  for (const s of skipped) if (!seen.has(s.path)) seen.set(s.path, s);
  const lines = [
    `Self-contained: ${seen.size} asset(s) left external ` +
      `(build is not fully portable):`,
  ];
  for (const s of seen.values()) {
    const kb = (s.size / 1024).toFixed(1);
    lines.push(`  - ${s.ref} (${kb} KB, ${s.reason})`);
  }
  warn({ code: 'ASSETS_LEFT_EXTERNAL', message: lines.join('\n') });
}

/** A provider font that failed to download keeps its remote `<link>`; say so. */
function warnFetchFailures(
  fetched: FetchedFonts | undefined,
  warn: WarningSink,
): void {
  for (const f of fetched?.failed ?? []) {
    warn({
      code: 'FONT_FETCH_FAILED',
      message: `fonts: could not download ${f.url} (${f.reason}); keeping the remote link`,
    });
  }
}

/** A self-contained build with provider fonts still loaded remotely is not portable. */
function warnRemoteFonts(count: number, warn: WarningSink): void {
  if (count === 0) return;
  warn({
    code: 'FONTS_REMOTE',
    message:
      `Self-contained: ${count} provider font(s) still load from the provider ` +
      `(build is not fully portable); pass --fetch-fonts to download them.`,
  });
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
function warnPlaceholders(
  placeholders: UnfilledPlaceholder[],
  warn: WarningSink,
): void {
  if (placeholders.length === 0) return;
  const lines = [
    `${placeholders.length} unfilled placeholder(s) in this deck ` +
      `(not blocking, build shipped anyway):`,
  ];
  for (const p of placeholders) lines.push(`  - ${p.slideId}: "${p.text}"`);
  warn({ code: 'PLACEHOLDERS_UNFILLED', message: lines.join('\n') });
}

/** A `theme:<ref>` (issue #270) the active theme ships no matching asset for: non-blocking, same shape as `warnPlaceholders`/`warnSkipped`. */
function warnMissingThemeAssets(
  missing: MissingThemeAsset[],
  warn: WarningSink,
): void {
  if (missing.length === 0) return;
  const lines = [
    `${missing.length} theme: asset reference(s) the active theme has no ` +
      `matching file for (left unresolved):`,
  ];
  for (const m of missing) lines.push(`  - theme:${m.ref}`);
  warn({ code: 'THEME_ASSET_MISSING', message: lines.join('\n') });
}

/** Fence languages the highlighter cannot handle stay plain blocks: non-blocking, same shape as the other warnings. */
function warnUnavailableLanguages(langs: string[], warn: WarningSink): void {
  if (langs.length === 0) return;
  warn({
    code: 'HIGHLIGHT_LANG_UNAVAILABLE',
    message:
      `${langs.length} code block language(s) not available for highlighting ` +
      `(rendered as plain blocks): ${langs.join(', ')}\n` +
      `  to download grammars: emiljs grammar add ${langs.join(' ')}`,
  });
}

export function build(input: string, options: BuildOptions = {}): string {
  const mode = options.mode ?? 'deck';
  const inputPath = resolve(input);
  const deckDir = dirname(inputPath);
  const outFile = options.outFile
    ? resolve(options.outFile)
    : join(resolve(options.out ?? 'dist'), 'index.html');
  const outDir = dirname(outFile);
  const warn = options.onWarning ?? consoleSink;

  const deck = parse(readFileSync(inputPath, 'utf8'));
  if (options.notes === false) deck.frontmatter.notes = false;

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
  warnFetchFailures(fetched, warn);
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

  for (const w of options.highlighter?.warnings ?? []) warn(w);
  warnUnavailableLanguages(options.highlighter?.unavailable ?? [], warn);
  // The registry `loadExtensions` composed, or a bare one holding only the
  // built-in defaults (KaTeX, and the highlighter when one was handed in).
  const registry =
    options.extensions ??
    createExtensionRegistry([], {
      mode: options.sanitize ? 'untrusted' : 'trusted',
      frontmatter: deck.frontmatter as Record<string, unknown>,
      defaults: builtinDefaults({ highlighter: options.highlighter, warn }),
    });
  const warningsSeen = registry.warnings.length;
  const { html: fragment } = emit(deck, {
    mode: emittedMode,
    sanitize: options.sanitize ?? false,
    extensions: registry,
  });
  forwardExtensionWarnings(registry, warningsSeen, warn);
  warnPlaceholders(findPlaceholders(fragment), warn);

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
    // Extension stylesheets, each in its own cascade layer (below the unlayered
    // theme and deck CSS, in list order among themselves).
    extensionCss(registry.css),
    aspectCss,
  ]
    .filter(Boolean)
    .join('\n');
  const theme = normalizeTheme(options.theme ?? deck.frontmatter.theme);

  mkdirSync(outDir, { recursive: true });

  // The runtime halves of the deck's extensions, written only where the runtime
  // runs (deck mode). A bad `runtime.code` throws here, naming the extension.
  const extScripts = includeRuntime ? extensionScripts(registry) : [];

  const doc = selfContained
    ? renderSelfContained({
        deck,
        fragment,
        baseCssText: getAssets().baseCss(),
        themeCssText,
        includeRuntime,
        extScripts,
        deckDir,
        theme,
        outDir,
        limit,
        noInline,
        inlineLocalAssets: options.localAssets !== 'external',
        headExtra,
        fetchedFonts: fetched,
        remoteFontCount: remoteFonts.length,
        warn,
      })
    : renderLinked({
        deck,
        fragment,
        themeCssText,
        includeRuntime,
        extScripts,
        outDir,
        deckDir,
        theme,
        headExtra,
        fetchedFonts: fetched,
        remoteFontCount: remoteFonts.length,
        warn,
      });

  writeFileSync(outFile, doc);
  return outFile;
}

/** Copy the deck's sibling `assets/` into `outDir`, unless that is the deck folder itself. */
function copyDeckAssets(deckDir: string, outDir: string): void {
  if (resolve(deckDir) === resolve(outDir)) return;
  const assetsDir = join(deckDir, 'assets');
  if (existsSync(assetsDir)) {
    cpSync(assetsDir, join(outDir, 'assets'), { recursive: true });
  }
}

interface RenderContext {
  deck: Deck;
  fragment: string;
  themeCssText: string;
  includeRuntime: boolean;
  /** The extensions' runtime halves, as page scripts. */
  extScripts: ExtensionScript[];
  deckDir: string;
  /** The resolved, normalized `theme` source list (issue #270's `theme:<ref>` resolves against its last/active entry). */
  theme: string[];
  /** Extra `<head>` markup (e.g. the social-card meta tags). */
  headExtra?: string;
  /** Provider fonts downloaded at build time (their files + rules), if any. */
  fetchedFonts?: FetchedFonts;
  /** Provider fonts still loaded from the provider at view time. */
  remoteFontCount: number;
  warn: WarningSink;
}

/** The default multi-file emit: linked CSS/JS + copied assets. */
function renderLinked(ctx: RenderContext & { outDir: string }): string {
  const assets = getAssets();
  writeFileSync(join(ctx.outDir, 'emiljs.css'), assets.baseCss());
  if (ctx.includeRuntime) {
    writeFileSync(join(ctx.outDir, 'emiljs-runtime.js'), assets.runtimeJs());
    // Drop scripts an earlier build left for an extension since removed or
    // renamed, so they are not published unreferenced.
    const extDir = join(ctx.outDir, 'extensions');
    if (existsSync(extDir)) {
      const current = new Set(ctx.extScripts.map((s) => basename(s.file)));
      for (const f of readdirSync(extDir)) {
        if (f.endsWith('.js') && !current.has(f)) rmSync(join(extDir, f));
      }
    }
    if (ctx.extScripts.length > 0) {
      mkdirSync(extDir, { recursive: true });
      for (const script of ctx.extScripts) {
        writeFileSync(join(ctx.outDir, script.file), script.text);
      }
    }
  }

  copyDeckAssets(ctx.deckDir, ctx.outDir);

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
  warnMissingThemeAssets([...missing, ...themeCss.missing], ctx.warn);
  writeFileSync(join(ctx.outDir, 'theme.css'), themeCss.html);

  warnFonts(
    ctx.deck,
    copyFontFiles(ctx.deck, ctx.deckDir, ctx.outDir),
    ctx.warn,
  );
  if (ctx.fetchedFonts) writeFetchedFonts(ctx.fetchedFonts, ctx.outDir);

  const css: CssSource[] = [{ href: 'emiljs.css' }, { href: 'theme.css' }];
  return renderDocument({
    fragment,
    lang: ctx.deck.frontmatter.lang ?? 'en',
    title: ctx.deck.frontmatter.title ?? 'emil.js',
    css,
    runtimeSrc: ctx.includeRuntime ? 'emiljs-runtime.js' : undefined,
    extensionSrcs: ctx.extScripts.map((s) => s.file),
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
    inlineLocalAssets: boolean;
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
  warnRemoteFonts(ctx.remoteFontCount, ctx.warn);

  const { html: fragment, missing } = inlineThemeRefs(ctx.fragment, resolveRef);
  warnMissingThemeAssets([...missing, ...themeResolved.missing], ctx.warn);

  const css: CssSource[] = [{ inline: base.css }, { inline: theme.css }];
  const doc = renderDocument({
    fragment,
    lang: ctx.deck.frontmatter.lang ?? 'en',
    title: ctx.deck.frontmatter.title ?? 'emil.js',
    css,
    runtimeInline: ctx.includeRuntime ? getAssets().runtimeJs() : undefined,
    extensionInline: ctx.extScripts.map((s) => s.text),
    runtimeOptions: ctx.includeRuntime ? runtimeOptions(ctx.deck) : undefined,
    headExtra: ctx.headExtra,
  });

  // `external`: leave the deck's own images and files as references that
  // resolve from the deck folder (the embeddable build writes beside the deck).
  const inlined = ctx.inlineLocalAssets
    ? inlineAssets(doc, inlineOpts)
    : { html: doc, skipped: [] };
  skipped.push(...inlined.skipped);

  // Assets left external (over-limit / opted-out) still need their files on
  // disk; copy the sibling assets/ so those references resolve.
  if (skipped.length > 0) copyDeckAssets(ctx.deckDir, ctx.outDir);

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
    ctx.warn,
  );

  warnSkipped(skipped, ctx.warn);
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
