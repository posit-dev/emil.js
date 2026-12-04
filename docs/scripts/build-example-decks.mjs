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
  { name: 'custom', file: 'deck-custom.md' },
  { name: 'layered', file: 'deck-layered.md' },
  { name: 'autoplay', file: 'deck-autoplay.md' },
  { name: 'content-types', file: 'deck-content-types.md' },
];

rmSync(outRoot, { recursive: true, force: true });
mkdirSync(outRoot, { recursive: true });

for (const { name, file } of decks) {
  const outDir = join(outRoot, name);
  const input = join(deckDir, file);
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
