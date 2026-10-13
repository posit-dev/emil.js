/**
 * What reading a deck's highlighting keys involves, with no Shiki in it: the
 * `Highlighter` shape, and reading `shiki-langs` grammar files and
 * `shiki-aliases` from the deck folder. It is its own module because the
 * embedded single-file build imports it, and `highlight.ts` has a dynamic
 * `import('@emiljs/highlight-shiki')` that would make that bundle split into
 * chunk files and pull in every Shiki language.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { DocumentConfig } from '@emiljs/core';
import type { ShikiGrammar, ShikiHighlighter } from '@emiljs/highlight-shiki';
import type { BuildWarning } from './warnings.js';

/** A ready highlighter: the sync core hook plus the stylesheet it needs. */
export interface Highlighter {
  highlightCode: (code: string, lang: string) => string | undefined;
  css?: string;
  /** Fence languages in the deck that stay plain blocks (see `ShikiHighlighter`). */
  unavailable?: string[];
  /** Problems found while setting up (a grammar that would not load, a broken alias); `build()` reports each. */
  warnings?: BuildWarning[];
}

/** The frontmatter keys the highlighter reads. */
export type HighlightKeys = Pick<
  DocumentConfig,
  'shiki' | 'shiki-style' | 'shiki-langs' | 'shiki-aliases'
>;

/** Bundled themes that are dark, so a default-on highlighter picks a dark Shiki style for them. */
const DARK_THEMES = new Set(['dark']);

/**
 * How a deck's highlighting is on: `explicit` (`shiki: true`), `implicit` (no
 * `shiki` key, at least one fence names a language: the default), or `off`
 * (`shiki: false`, or nothing to highlight, so no highlighter is ever created).
 * Every tool that resolves `shiki` goes through this, so they cannot drift.
 */
export function highlightMode(
  frontmatter: HighlightKeys & Pick<DocumentConfig, 'theme'>,
  source: string,
): 'explicit' | 'implicit' | 'off' {
  if (frontmatter.shiki === true) return 'explicit';
  if (frontmatter.shiki === false) return 'off';
  return /^[ \t]*(?:`{3,}|~{3,})[ \t]*\{?\.?[\w#+.-]+/m.test(source)
    ? 'implicit'
    : 'off';
}

/** The Shiki style to use: the deck's `shiki-style`, else one matching its theme (the last `theme:` entry wins). */
export function shikiStyleFor(
  frontmatter: HighlightKeys & Pick<DocumentConfig, 'theme'>,
): string | undefined {
  if (frontmatter['shiki-style']) return frontmatter['shiki-style'];
  const theme = [frontmatter.theme ?? []].flat().at(-1);
  return theme && DARK_THEMES.has(theme) ? 'github-dark' : undefined;
}

/** What a deck's `shiki-langs` and `shiki-aliases` resolved to. */
export interface HighlightSetup {
  grammars: ShikiGrammar[];
  aliases: Record<string, string>;
  warnings: BuildWarning[];
}

function grammarWarning(path: string, reason: string): BuildWarning {
  return {
    code: 'HIGHLIGHT_GRAMMAR_INVALID',
    message: `shiki-langs: could not load "${path}" (${reason}); its fences render as plain blocks`,
  };
}

/**
 * Reads the deck's own grammars (paths are relative to the deck) and aliases.
 * A grammar that is missing or invalid is a warning, never a failed build: its
 * fences just render as plain blocks.
 */
export function readHighlightSetup(
  frontmatter: HighlightKeys,
  deckDir: string,
): HighlightSetup {
  const grammars: ShikiGrammar[] = [];
  const warnings: BuildWarning[] = [];
  for (const entry of frontmatter['shiki-langs'] ?? []) {
    const spec = typeof entry === 'string' ? { path: entry } : entry;
    let json: unknown;
    try {
      json = JSON.parse(readFileSync(resolve(deckDir, spec.path), 'utf8'));
    } catch (err) {
      const reason =
        (err as NodeJS.ErrnoException).code === 'ENOENT'
          ? 'no such file'
          : err instanceof SyntaxError
            ? 'not valid JSON'
            : String((err as Error).message);
      warnings.push(grammarWarning(spec.path, reason));
      continue;
    }
    const grammar = {
      ...(json as Record<string, unknown>),
      ...(spec.name ? { name: spec.name } : {}),
    } as Partial<ShikiGrammar>;
    if (
      typeof json !== 'object' ||
      json === null ||
      typeof grammar.name !== 'string' ||
      typeof grammar.scopeName !== 'string'
    ) {
      warnings.push(
        grammarWarning(
          spec.path,
          'a TextMate grammar needs `name` and `scopeName`',
        ),
      );
      continue;
    }
    const own = Array.isArray(grammar.aliases) ? grammar.aliases : [];
    grammars.push({
      ...grammar,
      aliases: [...own, ...(spec.aliases ?? [])],
    } as ShikiGrammar);
  }
  return { grammars, aliases: frontmatter['shiki-aliases'] ?? {}, warnings };
}

/** Folds the adapter's findings and the setup's problems into one `Highlighter`. */
export function toHighlighter(
  shiki: ShikiHighlighter,
  setup: HighlightSetup,
  mode: 'explicit' | 'implicit' = 'explicit',
): Highlighter {
  const warnings = [...setup.warnings];
  if (mode === 'explicit' && shiki.brokenAliases.length > 0) {
    warnings.push({
      code: 'HIGHLIGHT_ALIAS_UNAVAILABLE',
      message:
        `shiki-aliases: target language not available, alias ignored: ` +
        shiki.brokenAliases.join(', '),
    });
  }
  return {
    highlightCode: shiki.highlightCode,
    css: shiki.css,
    // A deck that never asked for highlighting is not warned about its languages.
    unavailable: mode === 'explicit' ? shiki.unavailable : [],
    warnings,
  };
}
