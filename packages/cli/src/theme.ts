/**
 * Resolve a document's `theme:` frontmatter to injectable CSS text (Phase 6).
 *
 * `theme` is one source or a list layered in cascade order (last wins), each of
 * three forms disambiguated by shape:
 *
 *   1. bundled name  — a bare word in the reserved set (`default | dark |
 *      editorial`) -> the compiled CSS shipped by `@emiljs/themes`.
 *   2. local path    — starts with `.`/`/`, or ends `.css` -> read from disk.
 *   3. npm package   — any other specifier -> resolved in `node_modules` and its
 *      exported theme CSS read.
 *
 * Precedence is bundled -> path -> package: a bare word is always the bundled
 * theme, never a same-named package. Themes are plain CSS everywhere (no SCSS
 * compile step); `@emiljs/themes`'s shared rules (`base/rules.css`), its
 * `default` token values, and its bundled class vocabulary (`vocabulary.css`,
 * issue #74) are *always* injected first, ahead of whatever `theme:` resolves
 * to, so a non-default theme (bundled or author-supplied) only needs to
 * declare the tokens it overrides, never the whole vocabulary (`base.css` +
 * `base/rules.css` + `themes/default.css` + `vocabulary.css` supply every
 * token's fallback and every bundled class/variant's styling). When `theme`
 * is unset, that always-loaded layer stands alone.
 *
 * `vocabulary.css` is opt-out: a document can set `vocabulary: false` in its
 * frontmatter (issue #74's "should the vocabulary be opt-out?" question) for
 * a theme that wants to own every class it renders; `base/rules.css` and the
 * default token layer are never optional.
 */
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  localTemplateFileName,
  mergeExtensionTemplates,
  mergeLayoutSkeletons,
  parse,
  serialize,
} from '@emiljs/core';
import type { ExtensionRegistry } from '@emiljs/core';
import { BUNDLED_THEMES } from '@emiljs/themes';
import { getAssets } from './assets.js';
import { ThemeNotFoundError } from './errors.js';

const BUNDLED = new Set<string>(BUNDLED_THEMES);

/**
 * The shared theme rules, default token values, and bundled class vocabulary
 * (`vocabulary.css`), always loaded first, in that order. `vocabulary.css`
 * goes last of the three (issue #74): it's theme-independent utility CSS that
 * only *consumes* tokens (needs `default.css`'s values already in scope) and
 * must itself lose to whatever the requested theme(s) declare, per the "a
 * theme should be able to override a helper; a helper should not override a
 * theme's tokens" rule the issue lays out — `resolveThemeCss` appends the
 * requested sources after this whole bundle, so cascade order keeps that.
 */
function alwaysLoadedCss(includeVocabulary: boolean): string {
  const assets = getAssets();
  const parts = [
    assets.themeText('base/rules.css'),
    assets.themeText('themes/default.css'),
  ];
  if (includeVocabulary) parts.push(assets.themeText('vocabulary.css'));
  return parts.join('\n');
}

/** Normalize `theme` frontmatter to an ordered source list (default when unset). */
export function normalizeTheme(theme: string | string[] | undefined): string[] {
  if (theme == null) return ['default'];
  const list = Array.isArray(theme) ? theme : [theme];
  return list.length === 0 ? ['default'] : list;
}

/** A local path form: relative/absolute, or a `.css` file. */
function isPathForm(source: string): boolean {
  return (
    source.startsWith('.') || source.startsWith('/') || source.endsWith('.css')
  );
}

/** Resolve one `theme` source (any of the three forms) to CSS text. */
function resolveSource(source: string, deckDir: string): string {
  if (BUNDLED.has(source)) {
    return getAssets().themeText(`themes/${source}.css`);
  }
  if (isPathForm(source)) {
    const abs = isAbsolute(source) ? source : resolve(deckDir, source);
    try {
      return readFileSync(abs, 'utf8');
    } catch (cause) {
      throw new ThemeNotFoundError(
        `Theme "${source}" could not be resolved (${abs}).`,
        { cause },
      );
    }
  }
  // npm package specifier: resolve relative to the deck, then read.
  try {
    const url = import.meta.resolve(source, `file://${deckDir}/`);
    return readFileSync(fileURLToPath(url), 'utf8');
  } catch (cause) {
    throw new ThemeNotFoundError(
      `Cannot resolve theme "${source}". Expected a bundled name ` +
        `(${BUNDLED_THEMES.join(' | ')}), a local .css path, or an ` +
        `installed npm package.`,
      { cause },
    );
  }
}

/**
 * The files of the theme sources the deck brings itself (a local path or an npm
 * package, not a bundled name), as absolute paths, in written order. What
 * `emiljs dev` watches, so an edit to a theme file updates the page. A source
 * that cannot be resolved has no file to watch and is left out: resolving it is
 * `resolveThemeCss`'s error to raise.
 */
export function customThemeFiles(
  theme: string | string[] | undefined,
  deckDir: string,
): string[] {
  const files: string[] = [];
  for (const source of normalizeTheme(theme)) {
    if (BUNDLED.has(source)) continue;
    if (isPathForm(source)) {
      files.push(isAbsolute(source) ? source : resolve(deckDir, source));
      continue;
    }
    try {
      files.push(
        fileURLToPath(import.meta.resolve(source, `file://${deckDir}/`)),
      );
    } catch {
      // Not installed: nothing to watch.
    }
  }
  return files;
}

/**
 * The CSS of each theme source the deck brings itself (a local path or an npm
 * package, not a bundled name), in written order. This is what the theme lint
 * checks: the bundled themes are held to the same rules by their own tests.
 */
export function resolveCustomThemes(
  theme: string | string[] | undefined,
  deckDir: string,
): { source: string; css: string }[] {
  return normalizeTheme(theme)
    .filter((source) => !BUNDLED.has(source))
    .map((source) => ({ source, css: resolveSource(source, deckDir) }));
}

/**
 * Resolve `theme` frontmatter to one CSS blob, always led by
 * `@emiljs/themes`'s shared rules + default token values, then the requested
 * sources concatenated in written order so the CSS cascade makes later
 * sources win. Injected after `base.css`.
 */
export function resolveThemeCss(
  theme: string | string[] | undefined,
  deckDir: string,
  vocabulary = true,
): string {
  const requested = normalizeTheme(theme)
    .map((source) => resolveSource(source, deckDir))
    .join('\n');
  return `${alwaysLoadedCss(vocabulary)}\n${requested}`;
}

/**
 * A print `@page` size override tracking a document `aspect` ratio. Core emits
 * `--emiljs-aspect` for the on-screen canvas (Phase 1b), but `@page size` can't
 * read custom properties, so the CLI generates a concrete inch size here: width
 * is held at the base 13.333in widescreen and height derives from the ratio
 * (`base.css:181` flagged this becomes configurable in Stage 2). Empty when
 * `aspect` is unset, so the base 16:9 default in `base.css` stands.
 */
export function aspectPrintCss(aspect: number | undefined): string {
  if (aspect == null || !(aspect > 0)) return '';
  const width = 13.333;
  const height = +(width / aspect).toFixed(3);
  return `@media print { @page { size: ${width}in ${height}in; margin: 0; } }`;
}

function sharedTemplatePath(): string {
  return fileURLToPath(
    import.meta.resolve('@emiljs/themes/shared.template.md'),
  );
}

/**
 * Resolve one `theme` source to the path of its own layout-skeleton deck
 * (SPEC A27, issue #271): `<theme-name>.template.md` sibling to the theme's
 * own CSS. Returns `undefined` when the theme has none — issue #279's
 * baseline-fallback case, left for `resolveTemplateDeck` to fill in from
 * `@emiljs/themes`'s theme-agnostic `shared.template.md` rather than treated
 * as an error. Mirrors `resolveSource`'s three theme forms, but each resolves
 * to a file *path* here (not read file contents) since the caller needs to
 * probe for existence first.
 */
function resolveTemplatePath(
  source: string,
  deckDir: string,
): string | undefined {
  if (BUNDLED.has(source)) {
    try {
      return fileURLToPath(
        import.meta.resolve(`@emiljs/themes/themes/${source}.template.md`),
      );
    } catch {
      return undefined;
    }
  }
  if (isPathForm(source)) {
    const abs = isAbsolute(source) ? source : resolve(deckDir, source);
    const templatePath = abs.replace(/\.css$/, '.template.md');
    return existsSync(templatePath) ? templatePath : undefined;
  }
  // npm package specifier: same sibling-file convention, once the package's
  // own CSS entry is located on disk.
  try {
    const cssPath = fileURLToPath(
      import.meta.resolve(source, `file://${deckDir}/`),
    );
    const templatePath = cssPath.replace(/\.css$/, '.template.md');
    if (existsSync(templatePath)) return templatePath;
  } catch {
    // Falls through to `undefined` below — an unresolvable `theme` source is
    // `resolveThemeCss`'s error to raise, not this lookup's.
  }
  return undefined;
}

/**
 * Resolve `theme` frontmatter to its layout-skeleton deck source (SPEC A27):
 * the *last* source in the (possibly layered) `theme` list, mirroring
 * `resolveThemeCss`'s "last wins" cascade rule — a layout picker shows one
 * theme's skeletons, the same one whose CSS is actually in effect. Issue
 * #279: `@emiljs/themes`'s theme-agnostic `shared.template.md` is always the
 * baseline, so a theme (especially a third-party one that hasn't authored its
 * own skeletons at all, but also the bundled `default`/`dark`/`editorial`
 * themes) never has an empty picker. A theme's own `<name>.template.md`, when
 * it has one, is layered on top via `mergeLayoutSkeletons`: its skeletons
 * replace same-named baseline ones in place, and any it doesn't define fall
 * through to the baseline untouched. When `deckFile` is given and the deck has
 * its own `<deck>.template.md` with at least one named layout, that file is
 * returned as is instead (the editor's template mode writes it).
 */
export function resolveTemplateDeck(
  theme: string | string[] | undefined,
  deckDir: string,
  extensions?: Pick<ExtensionRegistry, 'templates'>,
  deckFile?: string,
): string {
  // A deck-local `<deck>.template.md` (SPEC A27) is the deck's whole set of
  // layouts: it replaces the theme's and the baseline rather than layering on
  // them, so a layout deleted or reordered there stays that way.
  if (deckFile !== undefined) {
    const localPath = resolve(deckDir, localTemplateFileName(deckFile));
    if (existsSync(localPath)) {
      const local = readFileSync(localPath, 'utf8');
      const named = parse(local).slides.some(
        (slide) => typeof slide.frontmatter?.['layout-name'] === 'string',
      );
      if (named) return local;
    }
  }
  const sources = normalizeTheme(theme);
  const active = sources[sources.length - 1]!;
  const sharedSource = readFileSync(sharedTemplatePath(), 'utf8');

  // Baseline, then the deck's extensions in list order, then the theme's own.
  const hasExtensions = (extensions?.templates.length ?? 0) > 0;
  const baseline = hasExtensions
    ? mergeExtensionTemplates(parse(sharedSource), extensions!)
    : undefined;

  const ownPath = resolveTemplatePath(active, deckDir);
  if (!ownPath) return baseline ? serialize(baseline) : sharedSource;

  const own = parse(readFileSync(ownPath, 'utf8'));
  return serialize(mergeLayoutSkeletons(baseline ?? parse(sharedSource), own));
}

/**
 * Resolve one `theme:<ref>` asset reference (issue #270) to an absolute path
 * under one theme source's own bundled assets directory: `<name>.assets/`,
 * sibling to its CSS entry — the same sibling-file convention `resolveTemplatePath`
 * already uses for `<name>.template.md` (SPEC A27). Mirrors that function's
 * three theme forms; returns `undefined` (not a throw) when the source has no
 * matching asset file, since a missing default asset is the caller's (build's)
 * warning to raise, not a hard error.
 */
function resolveAssetPath(
  source: string,
  deckDir: string,
  ref: string,
): string | undefined {
  if (BUNDLED.has(source)) {
    const abs = getAssets().themeFilePath(`themes/${source}.assets/${ref}`);
    return abs && existsSync(abs) ? abs : undefined;
  }
  if (isPathForm(source)) {
    const cssAbs = isAbsolute(source) ? source : resolve(deckDir, source);
    const abs = resolve(cssAbs.replace(/\.css$/, '.assets'), ref);
    return existsSync(abs) ? abs : undefined;
  }
  // npm package specifier: same sibling-directory convention, once the
  // package's own CSS entry is located on disk.
  try {
    const cssPath = fileURLToPath(
      import.meta.resolve(source, `file://${deckDir}/`),
    );
    const abs = resolve(cssPath.replace(/\.css$/, '.assets'), ref);
    return existsSync(abs) ? abs : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolve a `theme:<ref>` asset reference against the theme sources, last
 * (active) first, mirroring `resolveThemeCss`'s "last wins" cascade rule: a
 * deck gets the active theme's own default/placeholder asset (issue #270)
 * whenever it has one. A ref the active theme lacks falls back through the
 * earlier layers (issue #269), because a layered theme's CSS keeps its own
 * `@font-face` rules (`url(theme:fonts/x.woff2)`), which must still find the
 * font file shipped next to *that* layer's CSS.
 */
export function resolveThemeAssetPath(
  theme: string | string[] | undefined,
  deckDir: string,
  ref: string,
): string | undefined {
  const sources = normalizeTheme(theme);
  for (let i = sources.length - 1; i >= 0; i--) {
    const abs = resolveAssetPath(sources[i]!, deckDir, ref);
    if (abs) return abs;
  }
  return undefined;
}
