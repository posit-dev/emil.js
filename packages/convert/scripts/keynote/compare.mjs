#!/usr/bin/env node
// Fidelity harness (macOS + Keynote required; not a CI gate).
//   node packages/convert/scripts/keynote/compare.mjs <in.key> <work-dir> [--threshold 0.25] [--export-dir dir]
// Converts the deck, builds it with the emil.js CLI, exports Keynote's own PNG per visible slide,
// screenshots each built slide, and writes per slide: <n>-keynote.png, <n>-emiljs.png,
// <n>-side-by-side.png and a normalised RMSE (0 identical .. 1 opposite) in report.json.
// Exit code 1 when any slide is above the threshold. Thresholds start loose and tighten.
import { spawnSync, execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// Needs the package built first: pnpm --filter @emiljs/convert build (and the CLI: pnpm --filter @emiljs/cli build).
import { convertKey, openKey, readDocument } from '../../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const EMILJS = join(here, '..', '..', '..', '..');
const require = createRequire(join(EMILJS, 'package.json'));
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const threshold = Number(flag('--threshold', '0.25'));
// Use already-exported Keynote PNGs (sorted by name) instead of driving Keynote: for CI and offline runs.
const exportOverride = flag('--export-dir');
const [input, work] = args.map((p) => resolve(p));
if (!input || !work) {
  console.error('usage: compare.mjs <in.key> <work-dir> [--threshold 0.25]');
  process.exit(2);
}

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const deckDir = join(work, 'deck');
const exportDir = exportOverride
  ? resolve(exportOverride)
  : join(work, 'keynote-export');

// 1. Convert and build.
const key = openKey(input);
const doc = readDocument(key);
convertKey(key, {
  title: basename(input, '.key'),
  outDir: deckDir,
  sourceName: basename(input),
});
execFileSync(
  'node',
  [
    join(EMILJS, 'packages/cli/dist/bin.js'),
    'build',
    'deck.md',
    '--out',
    'dist',
  ],
  { cwd: deckDir, stdio: 'pipe' },
);

// 2. Keynote's own export (skipped slides excluded).
if (!exportOverride)
  execFileSync(
    'osascript',
    [join(here, 'export-slides.applescript'), input, exportDir],
    { stdio: 'pipe' },
  );
const exported = readdirSync(exportDir)
  .filter((n) => n.endsWith('.png'))
  .sort();
const visible = doc.slides.filter((s) => !s.hidden);
if (exported.length !== visible.length) {
  console.error(
    `Keynote exported ${exported.length} PNGs but the document has ${visible.length} visible slides`,
  );
  process.exit(2);
}

// 3. Screenshot each visible slide of the built deck (navigate by #sN: deck mode ignores keys until focused).
const viewport = {
  width: 1280,
  height: Math.round((1280 * doc.height) / doc.width),
};
const browser = await chromium.launch();
const page = await browser.newPage({ viewport });
const rows = [];
for (const [i, slide] of visible.entries()) {
  const n = String(i + 1).padStart(2, '0');
  await page.goto(
    `file://${join(deckDir, 'dist', 'index.html')}#s${slide.index + 1}`,
  );
  await page.waitForTimeout(600);
  const mine = join(work, `${n}-emiljs.png`);
  const theirs = join(work, `${n}-keynote.png`);
  await page.screenshot({ path: mine });
  // 4. Normalise Keynote's export to the screenshot size, then compare and build a side by side.
  execFileSync('magick', [
    join(exportDir, exported[i]),
    '-resize',
    `${viewport.width}x${viewport.height}!`,
    theirs,
  ]);
  const cmp = spawnSync(
    'magick',
    ['compare', '-metric', 'RMSE', theirs, mine, 'null:'],
    { encoding: 'utf8' },
  );
  const rmse = Number(/\(([\d.e-]+)\)/.exec(cmp.stderr)?.[1] ?? NaN);
  execFileSync('magick', [
    theirs,
    mine,
    '+append',
    join(work, `${n}-side-by-side.png`),
  ]);
  rows.push({
    slide: slide.index + 1,
    rmse: Math.round(rmse * 10000) / 10000,
    ok: rmse <= threshold,
  });
}
await browser.close();

writeFileSync(
  join(work, 'report.json'),
  JSON.stringify(
    {
      input: basename(input),
      build: doc.buildVersion,
      threshold,
      slides: rows,
    },
    null,
    2,
  ),
);
for (const r of rows)
  console.log(
    `slide ${r.slide}: rmse ${r.rmse} ${r.ok ? 'ok' : 'ABOVE THRESHOLD'}`,
  );
process.exit(rows.every((r) => r.ok) ? 0 : 1);
