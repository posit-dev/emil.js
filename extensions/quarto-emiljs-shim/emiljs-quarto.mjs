#!/usr/bin/env node
// Super-small Quarto -> emil.js shim. This is NOT the real Stage-5 integration
// (native `format: emiljs` via template + Lua filters); it is a deliberately
// thin experiment that proves computed output (e.g. matplotlib plots from a
// `{python}` chunk) can flow into a conformant emil.js deck.
//
// Pipeline: let Quarto execute the document and emit plain CommonMark + figure
// files, then bend that Markdown back onto emil.js's contract and build with
// the real @emiljs/cli.
//
//   node emiljs-quarto.mjs deck.qmd [--out dist] [--self-contained]
//
// See README.md for the caveats that make this a shim, not the integration.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
// The CLI lives in the same repo; use its built bin rather than the `emiljs`
// binary on PATH (which is not guaranteed inside the workspace).
const cli = resolve(here, '../../packages/cli/dist/bin.js');

const [, , input, ...rest] = process.argv;
if (!input) {
  console.error('usage: emiljs-quarto.mjs <deck.qmd> [emiljs build flags]');
  process.exit(1);
}

const qmd = resolve(input);
const dir = dirname(qmd);
const stem = basename(qmd).replace(/\.qmd$/, '');

// 1. Pull the deck-level frontmatter (title/lang/theme/...) out of the .qmd.
const src = readFileSync(qmd, 'utf8');
const fm = src.match(/^---\n([\s\S]*?)\n---/);
const frontmatter = fm ? fm[1] : '';
const titleLine = frontmatter.match(/^title:\s*(.+)$/m);
const title = titleLine
  ? titleLine[1].replace(/^["']|["']$/g, '').trim()
  : null;

// 2. Let Quarto execute the document and write plain CommonMark + figure files.
execFileSync('quarto', ['render', qmd, '--to', 'gfm'], {
  stdio: 'inherit',
  cwd: dir,
});
const mdPath = join(dir, `${stem}.md`);
let md = readFileSync(mdPath, 'utf8');

// 3. Map Quarto's output back onto emil.js's contract.
//    a) drop Quarto's injected title H1 (the gfm writer re-adds `# <title>`).
if (title) {
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  md = md.replace(new RegExp(`^#\\s+${escaped}\\s*\\n+`), '');
}
//    b) pandoc normalises every thematic break to a dashed rule; emil.js splits
//       slides on `***` only, so turn each all-dashes rule line back into `***`.
md = md.replace(/^-{3,}\s*$/gm, '***');
//    c) Interactive widgets (e.g. an Altair/Vega chart) come out as a raw HTML
//       <style>/<div>/<script> bundle with newlines entity-encoded as `&#10;`.
//       That does not survive the Markdown round-trip: decoded, the indented JS
//       is re-parsed as a code block; left encoded, it is invalid JS. So pull
//       each widget out, leave a placeholder, and re-inject it verbatim into the
//       built HTML afterwards, bypassing the Markdown parser entirely.
const widgets = [];
md = md.replace(/<style>[\s\S]*?<\/script>/g, (block) => {
  const token = `EMILJSWIDGET${widgets.length}`;
  widgets.push(block.replace(/&#10;/g, '\n'));
  return token;
});
//    d) re-attach the emil.js frontmatter the gfm writer stripped.
md = `---\n${frontmatter}\n---\n\n${md.trimStart()}`;

const outMd = join(dir, `${stem}.emiljs.md`);
writeFileSync(outMd, md);

// 4. Build the deck with the real CLI. Relative figure URLs resolve from `dir`.
const outDir = (() => {
  const i = rest.indexOf('--out');
  return i >= 0 ? resolve(rest[i + 1]) : join(dir, 'dist');
})();
const outFlags = rest.length ? rest : ['--out', outDir, '--self-contained'];
execFileSync(process.execPath, [cli, 'build', outMd, ...outFlags], {
  stdio: 'inherit',
});

// 5. Re-inject each extracted widget verbatim, replacing its placeholder (which
//    emil.js rendered as a `<p>EMILJSWIDGET…</p>`).
if (widgets.length) {
  const outHtml = join(outDir, 'index.html');
  let html = readFileSync(outHtml, 'utf8');
  widgets.forEach((w, i) => {
    html = html.replace(new RegExp(`<p>\\s*EMILJSWIDGET${i}\\s*</p>`), () => w);
  });
  writeFileSync(outHtml, html);
}
