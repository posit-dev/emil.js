import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { emit } from '../../core/src/emit.js';
import { parse } from '../../core/src/parse.js';

// The tokens-vs-rules seam (DESIGN 5.6, #15): a theme rule that reads a token
// through `var(--emiljs-*)` follows a `style:` override, while a rule that
// hardcodes its value does not. The deck is rendered by the real core emitter
// and styled with the real base, rules and default CSS, plus two test-only
// rules standing in for a theme's own arbitrary CSS.
const here = dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) =>
  readFileSync(join(here, '..', '..', ...p), 'utf8');
const css = [
  read('core', 'src', 'base.css'),
  read('themes', 'src', 'base', 'rules.css'),
  read('themes', 'src', 'themes', 'default.css'),
  // `h2` reads the token; `h3` hardcodes the same value the default has.
  `.emiljs .slide h2.seam-var { color: var(--emiljs-header-color); }
   .emiljs .slide h3.seam-hard { color: rgb(17, 17, 17); }
   .emiljs { --seam-private: rgb(1, 2, 3); }
   .emiljs .slide h4.seam-private { color: var(--seam-private); }`,
].join('\n');

const deck = (style: string) =>
  `---\n---\n\n---\n${style}---\n\n## Var {.seam-var}\n\n### Hard {.seam-hard}\n\n#### Private {.seam-private}\n`;

async function colors(page: import('@playwright/test').Page, style: string) {
  const { html } = emit(parse(deck(style)), { sanitize: false });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`,
  );
  return page.evaluate(() => {
    const c = (s: string) => getComputedStyle(document.querySelector(s)!).color;
    return { v: c('.seam-var'), h: c('.seam-hard'), p: c('.seam-private') };
  });
}

test('a style: override reaches a rule that reads the token, not one that hardcodes it', async ({
  page,
}) => {
  const base = await colors(page, '');
  expect(base.v).toBe('rgb(17, 17, 17)');
  expect(base.h).toBe('rgb(17, 17, 17)');

  const over = await colors(page, 'style:\n  header-color: rgb(200, 0, 0)\n');
  expect(over.v).toBe('rgb(200, 0, 0)');
  expect(over.h).toBe('rgb(17, 17, 17)');
});

test('a private --seam-* property is not reachable through style:', async ({
  page,
}) => {
  const over = await colors(page, 'style:\n  seam-private: rgb(9, 9, 9)\n');
  expect(over.p).toBe('rgb(1, 2, 3)');
});
