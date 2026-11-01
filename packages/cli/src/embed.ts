/**
 * `buildDeck`: the embeddable build. One call turns a deck Markdown file into
 * one HTML file, for a host that runs emil.js in-process (quarto-cli's
 * `format: emiljs` imports the bundled form, `emiljs-build.mjs`, on its own
 * Deno). Compared with the CLI's `build()`: it writes exactly `outFile`, always
 * inlines CSS and the runtime, reports warnings through a callback instead of
 * the console, never links a social card (that needs a browser), and never
 * touches the network. Errors are the same typed `EmiljsError`s the CLI raises.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createExtensionRegistry, parse } from '@emiljs/core';
import type { DocumentConfig, ExtensionInput } from '@emiljs/core';
import type { Extension } from '@emiljs/extension';
import { getAssets } from './assets.js';
import { builtinDefaults } from './builtins.js';
import { build } from './commands/build.js';
import type { Highlighter } from './highlight.js';
import type { WarningSink } from './warnings.js';

/**
 * Resolves a deck's highlighter synchronously (the embedded build has no async
 * step). The library's `buildDeck` takes none; the bundle's entry passes the
 * curated Shiki loader.
 */
export type SyncHighlighterLoader = (
  frontmatter: DocumentConfig,
  source: string,
  deckDir: string,
) => Highlighter | undefined;

export interface BuildDeckOptions {
  /** Path to the deck Markdown file. */
  input: string;
  /** Where to write the HTML file; its folder is where local assets resolve. */
  outFile: string;
  /**
   * The deck's local images and files: `inline` them as data URIs (a portable
   * file) or leave them `external`, as references that resolve from the output
   * folder. CSS and the runtime are inlined either way. Default `external`.
   */
  assets?: 'inline' | 'external';
  /**
   * Max bytes to inline per asset when `assets` is `inline`; a larger one stays
   * external and is reported. Default 100 KB, as `--asset-inline-limit`. A host
   * that deletes the files afterwards (Quarto's `embed-resources`) raises it, so
   * a large script such as a Plotly bundle is inlined rather than left dangling.
   */
  assetInlineLimit?: number;
  /** Override the document `theme:` (bundled name or local `.css` path). */
  theme?: string | string[];
  /** Receives each non-blocking warning (unfilled placeholders, missing files). */
  onWarning?: WarningSink;
  /**
   * The deck's extensions, already loaded by the host. The embedded build has no
   * async step and never touches the module loader, so loading is the host's
   * job. They are composed after the built-in defaults (Shiki, KaTeX), so one
   * that claims `highlightCode` or `renderMath` overrides them.
   */
  extensions?: ReadonlyArray<Extension | ExtensionInput>;
}

export function buildDeck(
  options: BuildDeckOptions,
  loadHighlighter?: SyncHighlighterLoader,
): { outFile: string } {
  try {
    let highlighter: Highlighter | undefined;
    if (loadHighlighter) {
      const source = readFileSync(options.input, 'utf8');
      highlighter = loadHighlighter(
        parse(source).frontmatter,
        source,
        dirname(resolve(options.input)),
      );
    }
    const onWarning = options.onWarning;
    const extensions = createExtensionRegistry(options.extensions ?? [], {
      defaults: builtinDefaults({ highlighter, warn: onWarning }),
      frontmatter: parse(readFileSync(options.input, 'utf8'))
        .frontmatter as Record<string, unknown>,
    });
    const outFile = build(options.input, {
      outFile: options.outFile,
      selfContained: true,
      localAssets: options.assets === 'inline' ? 'inline' : 'external',
      assetInlineLimit: options.assetInlineLimit,
      theme: options.theme,
      onWarning: options.onWarning,
      ogImage: false,
      highlighter,
      extensions,
    });
    return { outFile };
  } finally {
    getAssets().dispose?.();
  }
}
