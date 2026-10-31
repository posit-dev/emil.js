import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

// The documented way to ship your own step behavior: a script file in the
// deck's `assets/` folder, loaded with a `<script src>` in the deck. It must
// work in a normal build (the file is copied) and a self-contained one (the
// file is inlined), with the deck built into a folder other than its source.
const DECK = `---
title: Behavior in a file
---

# Own behavior

<script src="assets/mine.js"></script>

- Plain
- Mine {.step .mine}
`;

// The pattern from docs/reference/step-behaviors.qmd, verbatim.
const SCRIPT = `
const define = (deck) =>
  deck.steps.define({
    match: '.mine',
    apply(member, state) {
      member.el.setAttribute('data-mine', state);
    },
  });
(window.__EMILJS_DECKS__ || []).forEach(define);
document.addEventListener('emiljs:deck', (e) => define(e.detail));
`;

const root = mkdtempSync(join(tmpdir(), 'emiljs-script-file-'));
const source = join(root, 'src');
mkdirSync(join(source, 'assets'), { recursive: true });
const deckPath = join(source, 'deck.md');
writeFileSync(deckPath, DECK);
writeFileSync(join(source, 'assets', 'mine.js'), SCRIPT);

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
  test(`a behavior loaded from assets/ runs in a ${kind} build`, async ({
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
