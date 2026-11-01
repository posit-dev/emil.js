/** Build the demo deck with the extension loaded from this folder, in CI. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, loadExtensions } from '@emiljs/cli';
import { parse } from '@emiljs/core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'deck.md'), 'utf8');
const deck = parse(source);
const loaded = await loadExtensions({
  entries: deck.frontmatter.extensions,
  deckDir: root,
  source,
  frontmatter: deck.frontmatter,
});
const out = build(join(root, 'deck.md'), {
  out: join(root, 'dist'),
  extensions: loaded.registry,
  highlighter: loaded.highlighter,
  onWarning: (w) => {
    throw new Error(`${w.code}: ${w.message}`);
  },
});
console.log(`built the callouts demo to ${out}`);
