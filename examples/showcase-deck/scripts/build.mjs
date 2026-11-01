/**
 * Build the showcase deck to static HTML for the three render modes. Each
 * file is self-contained (base.css inlined) so the Playwright gates can open
 * it over file:// with no server.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, loadExtensions } from '@emiljs/cli';
import { emit, parse } from '@emiljs/core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(root, 'dist');

const baseCss = readFileSync(
  fileURLToPath(import.meta.resolve('@emiljs/core/base.css')),
  'utf8',
);
const source = readFileSync(join(root, 'deck.md'), 'utf8');
const deck = parse(source);
// The deck's extensions (the built-in Shiki and KaTeX, and the Graphviz it
// lists), loaded once and used for every render mode.
const loaded = await loadExtensions({
  entries: deck.frontmatter.extensions,
  deckDir: root,
  source,
  frontmatter: deck.frontmatter,
});

mkdirSync(dist, { recursive: true });
cpSync(join(root, 'assets'), join(dist, 'assets'), { recursive: true });

const lang = deck.frontmatter.lang ?? 'en';
const title = deck.frontmatter.title ?? 'emil.js';

for (const mode of ['scroll', 'deck', 'print']) {
  const { html } = emit(deck, { mode, extensions: loaded.registry });
  const doc = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
html, body { margin: 0; }
${baseCss}
</style>
</head>
<body>
${html}</body>
</html>
`;
  writeFileSync(join(dist, `${mode}.html`), doc);
}

// The deck-enabled artifact (CLI's build() API, so we don't depend on the
// `emiljs` bin being on PATH under `pnpm -r build`).
build(join(root, 'deck.md'), {
  out: dist,
  highlighter: loaded.highlighter,
  extensions: loaded.registry,
});

console.log(`built showcase deck (${deck.slides.length} slides) to ${dist}`);
