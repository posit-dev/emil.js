/**
 * Where the build finds the files other packages ship: core's `base.css`, the
 * runtime bundle, and `@emiljs/themes`' CSS and theme assets. The default
 * provider resolves them from the installed `@emiljs/*` packages
 * (`import.meta.resolve`), which is what the CLI wants. The embeddable build
 * (`emiljs-build.mjs`, see `embed-entry.ts`) swaps in a provider that carries
 * the same bytes inside the bundle, because a vendored single file has no
 * `node_modules` to resolve against.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { baseCssPath, runtimeBundlePath, stepsBundlePath } from './paths.js';

export interface Assets {
  /** `@emiljs/core`'s `base.css`. */
  baseCss(): string;
  /** `@emiljs/runtime`'s standalone auto-enhance IIFE bundle. */
  runtimeJs(): string;
  /**
   * `@emiljs/runtime`'s step helpers bundle, which the PDF exporter loads into
   * the print page for `--steps`. Optional: the embeddable build never exports
   * and does not carry it.
   */
  stepsJs?(): string;
  /** Text of a file `@emiljs/themes` ships, by package subpath (`themes/dark.css`). */
  themeText(subpath: string): string;
  /** Absolute path of a file `@emiljs/themes` ships (a bundled theme asset), if any. */
  themeFilePath(subpath: string): string | undefined;
  /** Release anything the provider created on disk; called when a build is done. */
  dispose?(): void;
}

const fsAssets: Assets = {
  baseCss: () => readFileSync(baseCssPath(), 'utf8'),
  runtimeJs: () => readFileSync(runtimeBundlePath(), 'utf8'),
  stepsJs: () => readFileSync(stepsBundlePath(), 'utf8'),
  themeText: (subpath) =>
    readFileSync(
      fileURLToPath(import.meta.resolve(`@emiljs/themes/${subpath}`)),
      'utf8',
    ),
  themeFilePath: (subpath) => {
    try {
      return fileURLToPath(import.meta.resolve(`@emiljs/themes/${subpath}`));
    } catch {
      return undefined;
    }
  },
};

let current: Assets = fsAssets;

export function getAssets(): Assets {
  return current;
}

/** Replace the asset provider (the embedded bundle does this once, at load). */
export function setAssets(assets: Assets): void {
  current = assets;
}
