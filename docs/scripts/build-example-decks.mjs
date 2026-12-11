#!/usr/bin/env node
// Pre-render step for the docs site: build the repository's reference decks as
// self-contained HTML and drop them under docs/examples/decks/<name>/ so pages
// can embed them in an <iframe>. Runs against the shipped CLI, so it exercises
// exactly what a user would run.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const docsDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(docsDir, '..');
const cli = join(repoRoot, 'packages/cli/dist/bin.js');
const deckDir = join(repoRoot, 'examples/reference-deck');
const outRoot = join(docsDir, 'examples/decks');

// The decks to publish. `name` becomes the URL slug under examples/decks/.
const decks = [
  { name: 'reference', file: 'deck.md' },
  { name: 'dark', file: 'deck-dark.md' },
  { name: 'editorial', file: 'deck-editorial.md' },
  { name: 'solarized-dark', file: 'deck-solarized-dark.md' },
  { name: 'solarized-light', file: 'deck-solarized-light.md' },
  { name: 'nord', file: 'deck-nord.md' },
  { name: 'catppuccin-latte', file: 'deck-catppuccin-latte.md' },
  { name: 'catppuccin-mocha', file: 'deck-catppuccin-mocha.md' },
  { name: 'dracula', file: 'deck-dracula.md' },
  { name: 'custom', file: 'deck-custom.md' },
  { name: 'layered', file: 'deck-layered.md' },
  { name: 'autoplay', file: 'deck-autoplay.md' },
  { name: 'content-types', file: 'deck-content-types.md' },
  // Embedded with the `deck-live` shortcode (docs/_extensions/deck-live/) on pages.
  // This one is the "Your first deck" sample on Getting started (keep in step with it).
  { name: 'first', path: join(docsDir, 'first-deck/deck.md') },
  // The live samples on the Deck options page (docs/deck-options-decks/<name>.md).
  ...['per-slide', 'defaults', 'steps', 'effects', 'step-state'].map((n) => ({
    name: `options-${n}`,
    path: join(docsDir, `deck-options-decks/${n}.md`),
  })),
  // The live samples on the Supported Markdown page (docs/supported-markdown-decks/<name>.md).
  ...['callouts', 'tabsets', 'columns', 'captions', 'math'].map((n) => ({
    name: `markdown-${n}`,
    path: join(docsDir, `supported-markdown-decks/${n}.md`),
  })),
  // The live samples on the Highlighting code page (docs/highlighting-code-decks/<name>.md).
  ...['basic', 'dark', 'themes', 'aliases'].map((n) => ({
    name: `highlight-${n}`,
    path: join(docsDir, `highlighting-code-decks/${n}.md`),
  })),
  // The live sample on the Themes reference page (docs/themes-decks/<name>.md).
  {
    name: 'themes-layout-skeletons',
    path: join(docsDir, 'themes-decks/layout-skeletons.md'),
  },
  // The live samples on the Class vocabulary page (docs/classes-decks/<name>.md).
  ...[
    'location',
    'bleed',
    'fit',
    'aside',
    'callouts',
    'tabsets',
    'steps',
    'overflow',
  ].map((n) => ({
    name: `classes-${n}`,
    path: join(docsDir, `classes-decks/${n}.md`),
  })),
  // The live sample on the Variants reference page (docs/variants-decks/<name>.md).
  {
    name: 'variants-starter',
    path: join(docsDir, 'variants-decks/starter.md'),
  },
  // The live samples on the Stable Canvas page (docs/stable-canvas-decks/<name>.md).
  ...['scaling', 'four-three', 'tall'].map((n) => ({
    name: `canvas-${n}`,
    path: join(docsDir, `stable-canvas-decks/${n}.md`),
  })),
  // The live samples on the Step behaviors page: each is a folder with a deck and
  // the extension (docs/step-behaviors-decks/<name>/) that carries the behavior.
  ...['count-up', 'slide-in'].map((n) => ({
    name: `behavior-${n}`,
    path: join(docsDir, `step-behaviors-decks/${n}/deck.md`),
  })),
  // The live samples on the Writing a theme guide (docs/writing-a-theme-decks/):
  // each deck uses the theme file beside it, a copy of the guide's CSS.
  ...['sunrise', 'midnight', 'title', 'chrome', 'ground'].map((n) => ({
    name: `theme-${n}`,
    path: join(docsDir, `writing-a-theme-decks/${n}.md`),
  })),
];

rmSync(outRoot, { recursive: true, force: true });
mkdirSync(outRoot, { recursive: true });

for (const { name, file, path } of decks) {
  const outDir = join(outRoot, name);
  const input = path ?? join(deckDir, file);
  execFileSync(
    process.execPath,
    [cli, 'build', input, '--self-contained', '--out', outDir],
    { stdio: 'inherit' },
  );
  console.log(`  embedded deck: examples/decks/${name}/index.html`);
}

// Copy any asset referenced by the decks into each deck's own folder, so
// relative asset URLs that the self-contained pass left external (a video, an
// embedded page) resolve from the deck's page.
const assets = join(deckDir, 'assets');
if (existsSync(assets)) {
  for (const { name } of decks) {
    cpSync(assets, join(outRoot, name, 'assets'), { recursive: true });
  }
}
