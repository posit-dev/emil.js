#!/usr/bin/env node
// Pre-render step for the docs site: build the home page's hero deck
// (docs/hero-deck/deck.md) as one self-contained HTML file at
// docs/assets/hero-deck/index.html, which the home page embeds in an iframe.
// Runs against the shipped CLI, like the example decks.
import { execFileSync } from 'node:child_process';
import { copyFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const docsDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(docsDir, '..');
const cli = join(repoRoot, 'packages/cli/dist/bin.js');
const outDir = join(docsDir, 'assets/hero-deck');

rmSync(outDir, { recursive: true, force: true });
execFileSync(
  process.execPath,
  [
    cli,
    'build',
    join(docsDir, 'hero-deck/deck.md'),
    '--self-contained',
    '--out',
    outDir,
  ],
  { stdio: 'inherit' },
);

// The home page's "Show source" button fetches this copy.
copyFileSync(join(docsDir, 'hero-deck/deck.md'), join(outDir, 'deck.md'));

console.log('  hero deck: assets/hero-deck/index.html');
