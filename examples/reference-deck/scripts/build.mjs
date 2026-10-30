/**
 * Build the reference deck to static HTML for the three render modes. Each file
 * is self-contained (base.css inlined) so the Playwright gates can open it over
 * file:// with no server. This is the artifact the Stage 0 gate runs against.
 */
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '@emiljs/cli';
import { emit, parse } from '@emiljs/core';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dist = join(root, 'dist');

const baseCss = readFileSync(
  fileURLToPath(import.meta.resolve('@emiljs/core/base.css')),
  'utf8',
);
const deck = parse(readFileSync(join(root, 'deck.md'), 'utf8'));

mkdirSync(dist, { recursive: true });
cpSync(join(root, 'assets'), join(dist, 'assets'), { recursive: true });

const lang = deck.frontmatter.lang ?? 'en';
const title = deck.frontmatter.title ?? 'emil.js';

for (const mode of ['scroll', 'deck', 'print']) {
  const { html } = emit(deck, { mode });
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

// The deck-enabled artifact for the Stage 1 gates, via the CLI's build() API
// (calling it directly avoids depending on the `emiljs` bin being on PATH).
build(join(root, 'deck.md'), { out: dist });

// The canonical reference decks a spec owns (one slide per construct), built
// to `dist-<name>/`. The list is explicit so a new docs-only or experimental
// `deck-*.md` is never built by accident: add a name here when a spec needs it.
// Scenario decks that only prove one mechanism (themes, variants, autoplay) are
// declared inline by their spec instead (e2e/fixture.ts); the other
// `deck-*.md` files are the docs site's example decks and the CLI export
// test's fixture, and get no e2e build here.
const referenceDecks = [
  'content-types',
  'grammar',
  'theme-lab',
  'writing-mode',
];
for (const name of referenceDecks) {
  build(join(root, `deck-${name}.md`), { out: join(root, `dist-${name}`) });
}

// A single-file build (CSS + runtime + assets inlined) for the Stage 3
// self-contained gate: the e2e opens this over file:// with the network off
// and asserts it renders identically to the linked build (M3.a).
build(join(root, 'deck.md'), {
  out: join(root, 'dist-selfcontained'),
  selfContained: true,
});

console.log(`built reference deck (${deck.slides.length} slides) to ${dist}`);
