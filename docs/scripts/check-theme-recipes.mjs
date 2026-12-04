#!/usr/bin/env node
// Pre-render step for the docs site: check the code in the theme guide
// (docs/legacy/guide/writing-a-theme.qmd). The worked example and every recipe under
// "Recipes" is a complete theme, so each is run through `emiljs lint-theme` and
// used to build the reference deck's theme lab deck. A recipe that stops
// working (a token renamed, a rule the lint now rejects, a build that warns)
// fails the docs build instead of shipping a broken example.
//
// Runs against the shipped CLI, like build-example-decks.mjs. An optional
// argument is the guide to check (the tests use it to feed a broken one).
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const docsDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(docsDir, '..');
const cli = join(repoRoot, 'packages/cli/dist/bin.js');
const labDeck = join(repoRoot, 'examples/reference-deck/deck-theme-lab.md');
const guidePath = process.argv[2]
  ? resolve(process.argv[2])
  : join(docsDir, 'legacy/guide/writing-a-theme.qmd');

/** The text under a `## heading`, up to the next `## `. */
function section(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l === `## ${heading}`);
  if (start === -1) throw new Error(`no "## ${heading}" section in the guide`);
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  return lines.slice(start + 1, end === -1 ? undefined : end).join('\n');
}

/** The first ```css fence in a block of text, or undefined. */
function firstCssFence(body) {
  return /^```css\n([\s\S]*?)^```/m.exec(body)?.[1];
}

const guide = readFileSync(guidePath, 'utf8');
const targets = [];

const example = firstCssFence(section(guide, 'A worked example'));
if (example) targets.push({ name: 'The worked example', css: example });

// Each `### ` under "Recipes" is one recipe, with one css fence.
const recipes = section(guide, 'Recipes').split(/^### /m).slice(1);
for (const recipe of recipes) {
  const name = recipe.split('\n')[0].trim();
  const css = firstCssFence(recipe);
  if (css) targets.push({ name, css });
}

// A renamed heading or a fence that lost its language must not make the check
// quietly pass on nothing.
if (targets.length < 5) {
  console.error(
    `check-theme-recipes: found ${targets.length} theme(s) in the guide, expected the worked example and at least four recipes. Did a heading or a code fence change?`,
  );
  process.exit(1);
}

const run = (args, options = {}) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', ...options });

const work = mkdtempSync(join(tmpdir(), 'emiljs-recipes-'));
const failures = [];

for (const [i, { name, css }] of targets.entries()) {
  const dir = join(work, String(i));
  mkdirSync(dir);
  const themeFile = join(dir, 'theme.css');
  writeFileSync(themeFile, css);
  const problems = [];

  // 1. The lint: no errors or warnings, and a palette that keeps its contrast.
  const lint = run(['lint-theme', '--json', themeFile]);
  let result;
  try {
    result = JSON.parse(lint.stdout);
  } catch {
    problems.push(`lint-theme gave no result: ${lint.stderr.trim()}`);
  }
  if (result) {
    for (const finding of result.files.flatMap((f) => f.findings)) {
      if (finding.severity !== 'info' || finding.rule === 'contrast-low') {
        problems.push(
          `${finding.severity} ${finding.rule}: ${finding.message}${finding.line ? ` (line ${finding.line})` : ''}`,
        );
      }
    }
  }

  // 2. A build of the theme lab deck with the theme, with nothing to warn about.
  const lab = readFileSync(labDeck, 'utf8').replace(
    /^---\n/,
    '---\ntheme: ./theme.css\n',
  );
  writeFileSync(join(dir, 'deck.md'), lab);
  const out = join(dir, 'out');
  const build = run(['build', join(dir, 'deck.md'), '--out', out], {
    cwd: dir,
  });
  if (build.status !== 0) {
    problems.push(`build failed: ${(build.stderr || build.stdout).trim()}`);
  } else {
    if (build.stderr.trim()) {
      problems.push(`build warned: ${build.stderr.trim()}`);
    }
    const built = readFileSync(join(out, 'theme.css'), 'utf8');
    if (!built.includes(css.trim())) {
      problems.push('the built theme.css does not contain the theme');
    }
  }

  if (problems.length === 0) {
    console.log(`  ok  ${name}`);
  } else {
    console.log(`  FAIL  ${name}`);
    for (const p of problems) console.log(`        ${p}`);
    failures.push(name);
  }
}

rmSync(work, { recursive: true, force: true });

if (failures.length > 0) {
  console.error(
    `check-theme-recipes: ${failures.length} of ${targets.length} theme(s) in the guide failed: ${failures.join('; ')}`,
  );
  process.exit(1);
}
console.log(`check-theme-recipes: ${targets.length} theme(s) in the guide ok`);
