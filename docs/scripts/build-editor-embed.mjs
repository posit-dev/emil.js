#!/usr/bin/env node
// Pre-render step for the docs site: build the real editor (`@emiljs/editor-app`)
// as a static web app and drop it under docs/examples/editor/, so the Editor page
// and the home page can embed it in an <iframe> with the `editor-live` shortcode
// (docs/_extensions/deck-live/). It is the same app the desktop shell wraps, in
// the browser-tab form: the starter deck, no folder access, edits kept in memory.
//
// `--mode docs` swaps the starter deck for the one the docs screenshots use
// (packages/editor-app/docs-shots/deck), and `base: './'` keeps asset URLs
// relative so the app works from any path the site is published under.
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const docsDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appDir = join(docsDir, '../packages/editor-app');
const outDir = join(docsDir, 'examples/editor');

// Resolve vite from the editor app's own dependencies (it is not a docs dependency).
const requireFromApp = createRequire(join(appDir, 'package.json'));
const { build } = await import(
  pathToFileURL(requireFromApp.resolve('vite')).href
);

await build({
  root: appDir,
  mode: 'docs',
  base: './',
  logLevel: 'warn',
  build: { outDir, emptyOutDir: true },
});
console.log('  embedded editor: examples/editor/index.html');
