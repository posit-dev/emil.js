#!/usr/bin/env node
// Pre-render step for the docs site: build the home page's hero deck
// (docs/hero-deck/deck.md) as one self-contained HTML file at
// docs/assets/hero-deck/index.html, which the home page embeds in an iframe.
// Runs against the shipped CLI, like the example decks.
//
// TEMPORARY WORKAROUND: the deck must loop, and frontmatter has no `loop` key
// yet, so the serialized options object is patched after the build (see
// `patchLoopOptions`). Delete that function when the `loop` option lands
// (the "Loop option" phase of the docs redesign plan).
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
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

function patchLoopOptions(html) {
  const marker = /__EMILJS_OPTIONS__ = (\{[^\n]*?\})(?=[;\n<])/;
  const match = marker.exec(html);
  if (!match)
    throw new Error(
      'build-hero-deck: no __EMILJS_OPTIONS__ object found to patch',
    );
  const options = { ...JSON.parse(match[1]), loop: true, hash: false };
  return html.replace(
    marker,
    `__EMILJS_OPTIONS__ = ${JSON.stringify(options)}`,
  );
}

const file = join(outDir, 'index.html');
writeFileSync(file, patchLoopOptions(readFileSync(file, 'utf8')));
console.log('  hero deck: assets/hero-deck/index.html (looping)');
