#!/usr/bin/env node
// Run the fidelity harness over every fixture that has committed Keynote exports (no Keynote needed)
// and print one table. Writes per-fixture output under <work-dir>/<name>/.
//   node packages/convert/scripts/keynote/baseline.mjs <work-dir> [name ...]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, '..', '..', 'test', 'fixtures', 'keynote');
const [work, ...names] = process.argv.slice(2);
if (!work) {
  console.error('usage: baseline.mjs <work-dir> [name ...]');
  process.exit(2);
}
const all = readdirSync(join(fixtures, 'exports')).filter(
  (n) => !n.startsWith('.') && existsSync(join(fixtures, `${n}.key`)),
);
const rows = [];
for (const name of names.length ? names : all) {
  const dir = join(resolve(work), name);
  const r = spawnSync(
    'node',
    [
      join(here, 'compare.mjs'),
      join(fixtures, `${name}.key`),
      dir,
      '--export-dir',
      join(fixtures, 'exports', name),
      '--threshold',
      '1',
    ],
    { encoding: 'utf8' },
  );
  let report;
  try {
    report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
  } catch {
    rows.push(
      `${name.padEnd(14)} FAILED ${
        r.stderr
          .split('\n')
          .filter((l) => l && !l.includes('iCCP'))
          .pop() ?? ''
      }`,
    );
    continue;
  }
  rows.push(
    `${name.padEnd(14)} ${report.slides.map((s) => `s${s.slide}=${s.rmse}`).join('  ')}`,
  );
}
console.log(rows.join('\n'));
