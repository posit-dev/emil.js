/**
 * `emiljs extensions list <deck>` and `emiljs extensions inspect <deck|name>`:
 * what a build of this deck would include, without building it. The deck's
 * `extensions:` list is loaded the way `build` loads it (so a bad entry fails the
 * same way) and the composed registry's report is printed, in text or as JSON.
 * It answers "what did this build include" (DESIGN 5.9).
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parse } from '@emiljs/core';
import type { ExtensionReportEntry } from '@emiljs/core';
import { loadExtensions } from '../extensions.js';
import type { BuildWarning } from '../warnings.js';

export interface ExtensionsReport {
  /** The deck the extensions came from, when the target was a deck. */
  deck?: string;
  /** What the build would include: the built-in defaults, then what the deck listed. */
  extensions: ExtensionReportEntry[];
  /** Conflicts, option problems, shadowed names and skipped extensions. */
  warnings: BuildWarning[];
}

export interface ExtensionsTargetOptions {
  /** `--no-extensions`: leave out every third-party extension. */
  skipThirdParty?: boolean;
}

const DECK = /\.(md|markdown|qmd)$/i;

/** A deck is an existing Markdown file; anything else is one extension (a name or a path). */
function isDeckFile(target: string): boolean {
  return DECK.test(target) && existsSync(target) && statSync(target).isFile();
}

/**
 * Load the extensions of a deck (`list`, `inspect <deck>`) or of one named
 * extension (`inspect <name>`, resolved from the current folder like a bare name
 * in a deck, or a `./` path).
 */
export async function loadReport(
  target: string,
  options: ExtensionsTargetOptions = {},
): Promise<ExtensionsReport> {
  const warnings: BuildWarning[] = [];
  const onWarning = (w: BuildWarning): void => {
    warnings.push(w);
  };

  if (isDeckFile(target)) {
    const source = readFileSync(target, 'utf8');
    const deck = parse(source);
    const { registry } = await loadExtensions({
      entries: deck.frontmatter.extensions,
      deckDir: dirname(resolve(target)),
      source,
      frontmatter: deck.frontmatter as Record<string, unknown>,
      skipThirdParty: options.skipThirdParty,
      lenientHighlighter: true,
      onWarning,
    });
    return { deck: target, extensions: registry.report, warnings };
  }

  // One extension. Shiki only registers when there is a fence to highlight.
  const { registry } = await loadExtensions({
    entries: [target],
    deckDir: process.cwd(),
    source: '```js\n```\n',
    frontmatter: {},
    skipThirdParty: options.skipThirdParty,
    lenientHighlighter: true,
    onWarning,
  });
  const name = registry.report.filter((e) => !e.isDefault);
  const one =
    name.length > 0 ? name : registry.report.filter((e) => e.name === target);
  return { extensions: one, warnings };
}

const bytes = (n: number): string =>
  n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;

/** What an extension contributes, as short phrases (shared by both text forms). */
function provides(e: ExtensionReportEntry): string[] {
  const parts: string[] = [];
  if (e.fences.length) parts.push(`fences ${e.fences.join(', ')}`);
  if (e.hooks.length) parts.push(`hooks ${e.hooks.join(', ')}`);
  if (e.classes.length) parts.push(`classes ${e.classes.join(', ')}`);
  if (e.variants.length) parts.push(`variants ${e.variants.join(', ')}`);
  if (e.layouts.length) parts.push(`layouts ${e.layouts.join(', ')}`);
  if (e.cssBytes > 0) parts.push(`css ${bytes(e.cssBytes)}`);
  if (e.hasTemplates) {
    parts.push(
      e.templateLayouts.length
        ? `templates ${e.templateLayouts.join(', ')}`
        : 'templates',
    );
  }
  if (e.hasRuntime) parts.push('runtime half');
  if (e.hasOptionsSchema) parts.push('options schema');
  return parts;
}

const label = (e: ExtensionReportEntry): string =>
  `${e.name}${e.version ? ` ${e.version}` : ''}`;
const origin = (e: ExtensionReportEntry): string =>
  e.isDefault ? `${e.source}, default` : e.source;

/** `list`: one line per extension. */
export function formatList(report: ExtensionsReport): string[] {
  const where = report.deck ? ` for ${report.deck}` : '';
  const lines = [`extensions${where} (${report.extensions.length}):`];
  const width = Math.max(0, ...report.extensions.map((e) => label(e).length));
  for (const e of report.extensions) {
    const what = provides(e).join('; ') || 'nothing';
    lines.push(`  ${label(e).padEnd(width)}  ${origin(e)}  ${what}`);
  }
  for (const w of report.warnings) lines.push(`warning: ${w.message}`);
  return lines;
}

/** `inspect`: a block per extension, every slot, and the notes a reviewer wants. */
export function formatInspect(report: ExtensionsReport): string[] {
  const lines: string[] = [];
  for (const e of report.extensions) {
    lines.push(`${label(e)} (${origin(e)}), apiVersion ${e.apiVersion}`);
    const row = (key: string, value: string): void => {
      lines.push(`  ${`${key}:`.padEnd(11)} ${value}`);
    };
    row('fences', e.fences.join(', ') || '-');
    row('hooks', e.hooks.join(', ') || '-');
    row('classes', e.classes.join(', ') || '-');
    row('variants', e.variants.join(', ') || '-');
    row('layouts', e.layouts.join(', ') || '-');
    row('css', e.cssBytes > 0 ? bytes(e.cssBytes) : '-');
    row(
      'templates',
      e.hasTemplates ? e.templateLayouts.join(', ') || 'yes' : '-',
    );
    row(
      'runtime',
      !e.hasRuntime
        ? '-'
        : e.enhancement
          ? 'yes, enhancement only (the build half is complete static HTML)'
          : 'yes, without runtime.enhancement',
    );
    row('options', e.hasOptionsSchema ? 'schema' : '-');
    if (e.hasRuntime && !e.enhancement) {
      lines.push(
        '  note: this runtime half does not declare `runtime.enhancement: true`. The build half must give complete static HTML and the runtime only enhance it.',
      );
    }
  }
  if (report.extensions.length === 0) lines.push('No extensions.');
  for (const w of report.warnings) lines.push(`warning: ${w.message}`);
  return lines;
}
