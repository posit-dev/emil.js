#!/usr/bin/env node
// Pre-render step for the docs site: write docs/reference/cli.qmd from the
// shipped CLI's own command definitions (`createCli()`), so the page cannot
// drift from what the binary accepts. Needs `pnpm build` first.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { renderCliReference } from './lib/cli-reference.mjs';
import * as text from './lib/cli-reference-text.mjs';

const docsDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(docsDir, '..');
const { createCli, ERROR_CODES } = await import(
  pathToFileURL(join(repoRoot, 'packages/cli/dist/index.js')).href
);

const outFile = join(docsDir, 'reference/cli.qmd');
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, renderCliReference(createCli(), ERROR_CODES, text));
console.log('  CLI reference: reference/cli.qmd');
