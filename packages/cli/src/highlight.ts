/**
 * Syntax highlighting for `build`/`export` (issue #23). A deck turns it on with
 * the `shiki: true` frontmatter key, and `shiki-style:` names the Shiki theme.
 * The keys are prefixed with the engine, not `highlight`, because Quarto owns
 * `highlight-style` and `syntax-highlighting`, and the same keys then work
 * unchanged in both tools. Setup is async (Shiki loads grammars), so it runs
 * here ahead of the synchronous `build()`, the same way provider fonts do, and
 * its result is handed in as `BuildOptions.highlighter`.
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
): Highlighter {
  const warnings = [...setup.warnings];
  if (shiki.brokenAliases.length > 0) {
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
    unavailable: shiki.unavailable,
    warnings,
  };
}

/**
 * Resolves the deck's `shiki:` choice to a ready highlighter, or `undefined`
 * when the deck does not ask for one. `source` is the deck's Markdown, used to
 * load only the languages its fences use; `deckDir` is where `shiki-langs`
 * paths resolve from.
 */
export async function loadHighlighter(
  frontmatter: HighlightKeys,
  source: string,
  deckDir: string,
): Promise<Highlighter | undefined> {
  if (frontmatter.shiki !== true) return undefined;
  const { createShikiHighlighter, fenceLanguages } =
    await import('@emiljs/highlight-shiki');
  const setup = readHighlightSetup(frontmatter, deckDir);
  const shiki = await createShikiHighlighter({
    theme: frontmatter['shiki-style'],
    langs: fenceLanguages(source),
    grammars: setup.grammars,
    aliases: setup.aliases,
  });
  return toHighlighter(shiki, setup);
}
