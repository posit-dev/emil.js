#!/usr/bin/env node
// Copy the images a `docs:shots` run produced (`docs-shots/.out/`) into the docs
// site (`docs/legacy/editor/images/`), but only the ones that really changed.
//
// The committed images are history forever, so a re-run on an unchanged UI must
// give an empty `git diff`. Two runs never match to the byte (and rarely to the
// pixel, at an edge of anti-aliased text), so an image is replaced only when
// more than a handful of pixels differ from the committed one beyond a small
// color tolerance. A replaced image is stripped of metadata and written with
// the strongest lossless PNG compression, to keep the repository small.
//
// Uses ImageMagick (`magick`), as the repo does for every image task.
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.DOCS_SHOTS_OUT ?? join(here, '.out');
const imagesDir = resolve(here, '../../../docs/legacy/editor/images');

/** Pixels allowed to differ (each by more than the fuzz) before an image counts as changed. */
const MAX_CHANGED_PIXELS = 40;
const FUZZ = '3%';

function magick(args) {
  return spawnSync('magick', args, { encoding: 'utf8' });
}

/** Whether `candidate` differs from the committed `current` by more than noise. */
function changed(current, candidate) {
  // `compare` exits 1 when the images differ and 2 on an error such as
  // different dimensions; the pixel count is on stderr.
  const result = magick([
    'compare',
    '-metric',
    'AE',
    '-fuzz',
    FUZZ,
    current,
    candidate,
    'null:',
  ]);
  if (result.error) throw result.error;
  if (result.status === 0) return false;
  if (result.status === 2) return true;
  const count = Number.parseFloat(result.stderr.trim());
  return !(count <= MAX_CHANGED_PIXELS);
}

if (!existsSync(outDir)) {
  console.error(`No screenshots in ${outDir}; run the shots first.`);
  process.exit(1);
}
mkdirSync(imagesDir, { recursive: true });

const names = readdirSync(outDir)
  .filter((f) => f.endsWith('.png'))
  .sort();
let updated = 0;
for (const name of names) {
  const candidate = join(outDir, name);
  const target = join(imagesDir, name);
  if (existsSync(target) && !changed(target, candidate)) continue;
  const optimized = `${target}.tmp.png`;
  const result = magick([
    candidate,
    '-strip',
    '-define',
    'png:compression-level=9',
    '-define',
    'png:compression-filter=5',
    optimized,
  ]);
  if (result.status !== 0) {
    console.error(`magick failed for ${name}: ${result.stderr}`);
    process.exit(1);
  }
  copyFileSync(optimized, target);
  rmSync(optimized);
  updated += 1;
  console.log(`  updated docs/legacy/editor/images/${name}`);
}
console.log(
  `docs shots: ${updated} of ${names.length} image(s) changed, ${names.length - updated} left as they were`,
);
