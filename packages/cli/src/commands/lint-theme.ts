/**
 * `emiljs lint-theme <file.css>` (issue #550): check a theme the way the
 * bundled themes are checked. The engine is `lintTheme` from
 * `@emiljs/themes/lint`; this file loads the layers beneath the theme (the
 * shared rules and the `default` token values, as every build does), formats
 * the findings and decides the exit code.
 *
 * `build` and `dev` run the same lint on a deck's own theme and report errors
 * and warnings as non-blocking warnings (see `themeLintWarnings`).
 */
import { readFileSync } from 'node:fs';
import { lintTheme } from '@emiljs/themes/lint';
import type { LintFinding } from '@emiljs/themes/lint';
import { getAssets } from '../assets.js';
import { resolveCustomThemes } from '../theme.js';
import type { BuildWarning } from '../warnings.js';

export type { LintFinding };

/** The layers a theme cascades on top of, as the CLI loads them. */
function baseLayers(): string {
  const assets = getAssets();
  return `${assets.themeText('base/rules.css')}\n${assets.themeText('themes/default.css')}`;
}

/** Lint one theme's CSS against the shared layers. */
export function lintThemeCss(css: string): LintFinding[] {
  return lintTheme(css, { base: baseLayers() });
}

/** Lint a theme file on disk. */
export function lintThemeFile(path: string): LintFinding[] {
  return lintThemeCss(readFileSync(path, 'utf8'));
}

export interface FindingCounts {
  errors: number;
  warnings: number;
  infos: number;
}

export function countFindings(findings: LintFinding[]): FindingCounts {
  return {
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    infos: findings.filter((f) => f.severity === 'info').length,
  };
}

/** Whether the findings fail the run: errors always, warnings under `--strict`. */
export function failsLint(findings: LintFinding[], strict: boolean): boolean {
  const { errors, warnings } = countFindings(findings);
  return errors > 0 || (strict && warnings > 0);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Human lines for one file's findings: a header, one line each, a summary. */
export function formatFindings(
  label: string,
  findings: LintFinding[],
): string[] {
  const counts = countFindings(findings);
  const lines = [label];
  for (const f of findings) {
    const where = f.line === undefined ? '' : `line ${f.line}: `;
    lines.push(`  ${f.severity.padEnd(7)} ${f.rule}  ${where}${f.message}`);
  }
  lines.push(
    findings.length === 0
      ? '  no findings'
      : `  ${plural(counts.errors, 'error')}, ${plural(counts.warnings, 'warning')}, ${plural(counts.infos, 'info note')}`,
  );
  return lines;
}

/**
 * Errors and warnings in the deck's own theme(s), as non-blocking build
 * warnings. Info findings stay out of `build` and `dev` (they are advice, shown
 * by `lint-theme`). Never throws: the lint is advisory, and an unresolvable
 * theme is the build's error to raise.
 */
export function themeLintWarnings(
  theme: string | string[] | undefined,
  deckDir: string,
): BuildWarning[] {
  const warnings: BuildWarning[] = [];
  try {
    const custom = resolveCustomThemes(theme, deckDir);
    // A deck on a bundled theme reads nothing and loads no parser work.
    if (custom.length === 0) return warnings;
    const base = baseLayers();
    for (const { source, css } of custom) {
      const findings = lintTheme(css, { base }).filter(
        (f) => f.severity !== 'info',
      );
      if (findings.length === 0) continue;
      const lines = [
        `theme ${source}: ${plural(findings.length, 'lint finding')}:`,
      ];
      for (const f of findings) {
        const where = f.line === undefined ? '' : `line ${f.line}: `;
        lines.push(`  - ${f.rule}: ${where}${f.message}`);
      }
      lines.push('  (emiljs lint-theme <file.css> also shows advice)');
      warnings.push({ code: 'THEME_LINT', message: lines.join('\n') });
    }
  } catch {
    // Advisory only.
  }
  return warnings;
}
