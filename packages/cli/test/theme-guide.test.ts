import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';

// The theme guide (docs/legacy/guide/writing-a-theme.qmd) holds a worked example and
// four recipes that are complete themes. The docs pre-render step
// (docs/scripts/check-theme-recipes.mjs) lints each and builds the theme lab
// deck with it, so a broken recipe fails the docs build. The docs build only
// runs after a merge, so this runs the same script on every pull request.
//
// It drives the built CLI (`dist/bin.js`) and the built themes package, which
// exist only after `pnpm -r build` (the post-build `gates` CI job), so it is
// skipped in the pre-build unit stage.
const script = fileURLToPath(
  new URL('../../../docs/scripts/check-theme-recipes.mjs', import.meta.url),
);
const guide = fileURLToPath(
  new URL('../../../docs/legacy/guide/writing-a-theme.qmd', import.meta.url),
);
const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const ready =
  existsSync(bin) &&
  existsSync(baseCssPath()) &&
  existsSync(runtimeBundlePath());

const check = (path?: string) =>
  spawnSync(process.execPath, path ? [script, path] : [script], {
    encoding: 'utf8',
  });

describe.skipIf(!ready)("the theme guide's code", () => {
  test('the worked example and every recipe lint and build the theme lab deck', () => {
    const result = check();
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/theme\(s\) in the guide ok/);
    // The worked example and four named recipes, each reported.
    expect(result.stdout.match(/^ {2}ok {2}/gm)).toHaveLength(5);
    expect(result.stdout).not.toContain('FAIL');
  }, 120_000);

  test('a recipe with a misspelled token fails the check', () => {
    const broken = readFileSync(guide, 'utf8').replace(
      '--emiljs-footer-color: var(--emiljs-fg);',
      '--emiljs-footer-colour: var(--emiljs-fg);',
    );
    expect(broken).not.toBe(readFileSync(guide, 'utf8'));
    const file = join(
      mkdtempSync(join(tmpdir(), 'emiljs-guide-')),
      'guide.qmd',
    );
    writeFileSync(file, broken);

    const result = check(file);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('FAIL  The footer, the slide number');
    expect(result.stdout).toContain('unknown-token-assigned');
  }, 120_000);

  test('a guide that lost its recipes fails instead of passing on nothing', () => {
    const file = join(
      mkdtempSync(join(tmpdir(), 'emiljs-guide-')),
      'guide.qmd',
    );
    writeFileSync(file, '## A worked example\n\nNo code here.\n\n## Recipes\n');
    const result = check(file);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(
      /expected the worked example and at least four/,
    );
  }, 60_000);
});
