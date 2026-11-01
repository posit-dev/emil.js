/**
 * `emiljs build --check` (issue #86): measure the built deck in a browser and
 * warn about slides whose content reaches past the slide box, where
 * `overflow: clip` would silently crop it. Never fails the build: every outcome,
 * including "no browser to measure with", is a warning.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Deck, ExtensionRegistry } from '@emiljs/core';
import { NoBrowserError, type BrowserDriver } from '../export/browser.js';
import { puppeteerDriver } from '../export/driver-puppeteer.js';
import { measureOverflow, type OverflowFinding } from '../export/overflow.js';
import type { Highlighter } from '../highlight.js';
import type { BuildWarning } from '../warnings.js';
import { build } from './build.js';

const DEFAULT_ASPECT = 16 / 9;

export interface CheckOptions {
  /** Explicit browser executable path (else discovered / from env). */
  browser?: string;
  theme?: string | string[];
  sanitize?: boolean;
  highlighter?: Highlighter;
  /** The deck's loaded extensions, so the measured build is the one that shipped. */
  extensions?: ExtensionRegistry;
  /** Override the driver (tests inject a Playwright-backed one). */
  driver?: BrowserDriver;
}

/** What to call a block in a message, by its tag. */
const BLOCK_NAMES: Record<string, string> = {
  p: 'paragraph',
  ul: 'list',
  ol: 'list',
  pre: 'code block',
  figure: 'figure',
  img: 'image',
  table: 'table',
  blockquote: 'quote',
  div: 'block',
  section: 'block',
};

function blockName(tag: string): string {
  if (/^h[1-6]$/.test(tag)) return 'heading';
  return BLOCK_NAMES[tag] ?? `<${tag}>`;
}

/** "84px past the bottom", or "40px past the bottom and 12px past the right". */
function describePast(past: OverflowFinding['past']): string {
  const edges = (['top', 'right', 'bottom', 'left'] as const)
    .filter((edge) => past[edge] > 0)
    .map((edge) => `${past[edge]}px past the ${edge}`);
  return edges.join(' and ');
}

/**
 * Turn measured overflow into one non-blocking warning (or none), pointing each
 * finding at its slide and, via the block anchor's source lines (SPEC A12), at
 * the line of `file` where the block starts.
 */
export function overflowWarning(
  findings: OverflowFinding[],
  deck: Deck,
  file: string,
): BuildWarning | null {
  if (findings.length === 0) return null;
  const slideCount = new Set(findings.map((f) => f.slide)).size;
  const lines = [
    `${slideCount} slide(s) have content past the slide edge, which is cropped ` +
      `(not blocking, build shipped anyway):`,
  ];
  for (const f of findings) {
    const slide = deck.slides[f.slide - 1];
    const block = slide?.blocks.find((b) => b.anchor === f.anchor);
    const where =
      slide?.line != null && block
        ? `${file}:${slide.line + block.startLine}`
        : file;
    const what = f.excerpt
      ? `${blockName(f.tag)} "${f.excerpt}"`
      : blockName(f.tag);
    lines.push(
      `  - slide ${f.slide} (${where}): ${what} runs ${describePast(f.past)}`,
    );
  }
  return { code: 'SLIDE_OVERFLOW', message: lines.join('\n') };
}

/**
 * Check `input` for overflowing slides. Builds a throwaway scroll-mode artifact
 * (deck mode shows one slide at a time, which would hide the rest from
 * measurement) and measures it. Resolves to the warnings to report; a missing
 * browser is one of them rather than an error.
 */
export async function checkDeck(
  input: string,
  deck: Deck,
  options: CheckOptions = {},
): Promise<BuildWarning[]> {
  const aspect =
    typeof deck.frontmatter.aspect === 'number' && deck.frontmatter.aspect > 0
      ? deck.frontmatter.aspect
      : DEFAULT_ASPECT;

  const workDir = mkdtempSync(join(tmpdir(), 'emiljs-check-'));
  try {
    // The real build already reported its own warnings; don't repeat them.
    const artifact = build(input, {
      out: workDir,
      mode: 'scroll',
      theme: options.theme,
      sanitize: options.sanitize,
      highlighter: options.highlighter,
      extensions: options.extensions,
      onWarning: () => {},
    });
    const driver =
      options.driver ?? puppeteerDriver({ browserPath: options.browser });
    const findings = await driver.withPage(
      pathToFileURL(artifact).href,
      (page) => measureOverflow(page, { aspect }),
    );
    const warning = overflowWarning(findings, deck, input);
    return warning ? [warning] : [];
  } catch (err) {
    if (err instanceof NoBrowserError) {
      return [
        {
          code: 'CHECK_SKIPPED',
          message:
            '--check skipped, no browser to measure slides with (the build is ' +
            'unaffected). Install Chrome/Chromium/Edge, or pass --browser <path>.',
        },
      ];
    }
    throw err;
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
