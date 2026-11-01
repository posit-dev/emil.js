import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// The documented way to ship your own step behavior: an extension folder next
// to the deck (`emiljs-extensions/mine/`, an `index.js` plus a `runtime.js`)
// listed in the deck's `extensions:`. It must work in a normal build (the
// script is written to `extensions/`) and a self-contained one (it is
// inlined), with the deck built into a folder other than its source.
const DECK = `---
title: Behavior as an extension
extensions:
  - mine
---

# Own behavior

- Plain
- Mine {.step .mine}
`;

const INDEX = `export default { name: 'mine', apiVersion: 1, runtime: { enhancement: true } };`;

// The pattern from docs/reference/step-behaviors.qmd.
const RUNTIME = `
export default (deck) =>
  deck.steps.define({
    match: '.mine',
    apply(member, state) {
      member.el.setAttribute('data-mine', state);
    },
  });
`;

const root = mkdtempSync(join(tmpdir(), 'emiljs-script-file-'));
const source = join(root, 'src');
mkdirSync(join(source, 'emiljs-extensions', 'mine'), { recursive: true });
const deckPath = join(source, 'deck.md');
writeFileSync(deckPath, DECK);
writeFileSync(join(source, 'emiljs-extensions', 'mine', 'index.js'), INDEX);
writeFileSync(join(source, 'emiljs-extensions', 'mine', 'runtime.js'), RUNTIME);

const bin = fileURLToPath(
  new URL('../../../packages/cli/dist/bin.js', import.meta.url),
);

const builds = {
  linked: join(root, 'linked'),
  'self-contained': join(root, 'self-contained'),
};

test.beforeAll(() => {
  execFileSync('node', [bin, 'build', deckPath, '--out', builds.linked]);
  execFileSync('node', [
    bin,
    'build',
    deckPath,
    '--out',
    builds['self-contained'],
    '--self-contained',
  ]);
});

const mine = (page: Page) => page.locator('li', { hasText: 'Mine' });

for (const kind of ['linked', 'self-contained'] as const) {
  test(`a behavior shipped as an extension runs in a ${kind} build`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('requestfailed', (req) => errors.push(`failed: ${req.url()}`));
    await page.goto(`file://${join(builds[kind], 'index.html')}`);
    await page.locator('.emiljs').focus();

    await expect(mine(page)).toHaveAttribute('data-mine', 'before');
    await page.keyboard.press('ArrowRight');
    await expect(mine(page)).toHaveAttribute('data-mine', 'current');
    expect(errors).toEqual([]);
  });
}
