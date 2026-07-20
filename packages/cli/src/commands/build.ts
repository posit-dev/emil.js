/**
 * `emiljs build` — parse a deck, emit the contract HTML, and write a multi-file
 * static build: index.html + linked emiljs.css (core's base.css) + the runtime
 * bundle for deck mode + copied assets. Self-contained inlining and exports are
 * Stage 3.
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
import { emit, parse } from '@emiljs/core';
import type { Deck, Mode } from '@emiljs/core';
import { renderDocument, type CssSource } from '../document.js';
import { baseCssPath, runtimeBundlePath } from '../paths.js';
import { aspectPrintCss, resolveThemeCss } from '../theme.js';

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
}

export function build(input: string, options: BuildOptions = {}): string {
  const mode = options.mode ?? 'deck';
  const inputPath = resolve(input);
  const outDir = resolve(options.out ?? 'dist');

  const deck = parse(readFileSync(inputPath, 'utf8'));

  // Deck and scroll modes both emit the scroll baseline DOM (data-mode="scroll",
  // the no-JS artifact); deck additionally ships the runtime that upgrades it.
  const emittedMode: Mode = mode === 'print' ? 'print' : 'scroll';
  const includeRuntime = mode === 'deck';

  const { html: fragment } = emit(deck, {
    mode: emittedMode,
    sanitize: options.sanitize ?? false,
  });

  mkdirSync(outDir, { recursive: true });
  copyFileSync(baseCssPath(), join(outDir, 'emiljs.css'));
  if (includeRuntime) {
    copyFileSync(runtimeBundlePath(), join(outDir, 'emiljs-runtime.js'));
  }

  // Resolve the active theme (CLI override wins over frontmatter) and write its
  // compiled CSS as a sibling linked after base.css so it overrides the tokens.
  const themeCss = resolveThemeCss(
    options.theme ?? deck.frontmatter.theme,
    dirname(inputPath),
  );
  const aspectCss = aspectPrintCss(deck.frontmatter.aspect);
  writeFileSync(
    join(outDir, 'theme.css'),
    aspectCss ? `${themeCss}\n${aspectCss}` : themeCss,
  );

  const css: CssSource[] = [{ href: 'emiljs.css' }, { href: 'theme.css' }];

  // Copy a sibling assets/ directory if present (relative asset references).
  const assetsDir = join(dirname(inputPath), 'assets');
  if (existsSync(assetsDir)) {
    cpSync(assetsDir, join(outDir, 'assets'), { recursive: true });
  }

  const doc = renderDocument({
    fragment,
    lang: deck.frontmatter.lang ?? 'en',
    title: deck.frontmatter.title ?? 'emil.js',
    css,
    runtimeSrc: includeRuntime ? 'emiljs-runtime.js' : undefined,
    runtimeOptions: includeRuntime ? runtimeOptions(deck) : undefined,
  });

  const outFile = join(outDir, 'index.html');
  writeFileSync(outFile, doc);
  return outFile;
}
