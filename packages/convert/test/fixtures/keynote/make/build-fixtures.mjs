#!/usr/bin/env node
// Build the single-feature fixtures with Keynote (macOS only), in one session:
//   node fixtures/make/build-fixtures.mjs [name ...]      (no names = all)
// Writes fixtures/<name>.key and Keynote's own PNGs as fixtures/exports/<name>/slide-NN.png.
// A failing fixture is reported and skipped so the rest still build.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '..');
export const NAMES = ['size-16x9', 'text-basic', 'text-runs', 'bullets', 'textbox', 'shapes', 'image', 'table', 'notes', 'layouts', 'transition'];

const wanted = process.argv.slice(2);
let failed = 0;
for (const name of wanted.length ? wanted : NAMES) {
  const tmp = join(fixtures, 'exports', `.tmp-${name}`);
  rmSync(tmp, { recursive: true, force: true });
  const r = spawnSync('osascript', [join(here, 'fixtures.applescript'), name, join(fixtures, `${name}.key`), tmp, join(here, 'assets')], { encoding: 'utf8', timeout: 120000 });
  if (r.status !== 0) {
    failed++;
    console.error(`FAILED ${name}: ${r.stderr.trim().split('\n').pop()}`);
    rmSync(tmp, { recursive: true, force: true });
    continue;
  }
  const out = join(fixtures, 'exports', name);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const pngs = readdirSync(tmp).filter((n) => n.endsWith('.png')).sort();
  pngs.forEach((n, i) => renameSync(join(tmp, n), join(out, `slide-${String(i + 1).padStart(2, '0')}.png`)));
  rmSync(tmp, { recursive: true, force: true });
  console.log(`ok ${name}: ${pngs.length} slide PNG(s)`);
}
process.exit(failed ? 1 : 0);
