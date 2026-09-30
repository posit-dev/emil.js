import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Mode } from '@emiljs/core';

const distDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

/** file:// URL for a built mode artifact (scroll/deck/print from build.mjs). */
export function artifactUrl(mode: Mode): string {
  return pathToFileURL(join(distDir, `${mode}.html`)).href;
}

/** The CLI-built deck artifact (data-mode=scroll baseline + runtime script). */
export function deckUrl(): string {
  return pathToFileURL(join(distDir, 'index.html')).href;
}

/** The CLI-built autoplay fixture (frontmatter autoplay -> runtime). */
export function autoplayUrl(): string {
  return pathToFileURL(join(distDir, '..', 'dist-autoplay', 'index.html')).href;
}

/**
 * A CLI-built themed deck fixture, keyed by scenario (not by theme name):
 * `dark`/`editorial` select bundled themes, `custom` a user-supplied SCSS file,
 * `layered` an additive `theme:` list. Each maps to a `dist-<fixture>/` build.
 */
export function themeDeckUrl(
  fixture: 'dark' | 'editorial' | 'custom' | 'layered',
): string {
  return pathToFileURL(join(distDir, '..', `dist-${fixture}`, 'index.html'))
    .href;
}

/** The CLI-built content-type kitchen-sink deck (Step 4, implementation/CONTENT-TYPES.md). */
export function contentTypesUrl(): string {
  return pathToFileURL(join(distDir, '..', 'dist-content-types', 'index.html'))
    .href;
}

/** The CLI-built Grammar of Slides reference deck (phases 1-2). */
export function grammarUrl(): string {
  return pathToFileURL(join(distDir, '..', 'dist-grammar', 'index.html')).href;
}

/** The CLI-built writing-mode reference deck (issue #81). */
export function writingModeUrl(): string {
  return pathToFileURL(
    join(distDir, '..', 'dist-writing-mode', 'index.html'),
  ).href;
}

/** Evaluated in the browser: index of the runtime-marked current slide, or -1. */
export function currentIndex(): number {
  const slides = Array.from(document.querySelectorAll('section.slide'));
  return slides.findIndex((s) => s.hasAttribute('data-emiljs-current'));
}
