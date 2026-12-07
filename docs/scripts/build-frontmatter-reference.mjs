#!/usr/bin/env node
// Pre-render step for the docs site: write docs/reference/frontmatter.qmd from
// the contract's JSON Schemas, so the key lists cannot drift from what the
// parser accepts.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderFrontmatterReference } from './lib/frontmatter-reference.mjs';
import * as text from './lib/frontmatter-reference-text.mjs';

const docsDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schemas = join(docsDir, '../packages/contract/schemas');
const read = (name) => JSON.parse(readFileSync(join(schemas, name), 'utf8'));

const outFile = join(docsDir, 'reference/frontmatter.qmd');
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(
  outFile,
  renderFrontmatterReference(
    read('document.schema.json'),
    read('slide.schema.json'),
    text,
  ),
);
console.log('  frontmatter reference: reference/frontmatter.qmd');
