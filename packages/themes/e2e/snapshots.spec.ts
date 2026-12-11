import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { emit } from '../../core/src/emit.js';
import { parse } from '../../core/src/parse.js';

// Visual snapshots of the bundled themes (#495). A review deck is rendered by
// the real core emitter under each bundled theme, at 1280x720 on screen and
// through the print path, and compared against committed baselines.
//
// Determinism: glyph widths differ between machines, so the environment is
// pinned instead of trusted. Baselines are Linux-only (Playwright's `-linux`
// suffix); the suite skips elsewhere. Every font token is overridden with the
// Liberation family (installed by `playwright install --with-deps`), so the
// result does not depend on the runner's fontconfig fallbacks. A theme's font
// stack is therefore NOT under test here, only its colors, sizes, spacing and
// structure. Revisit once bundled fonts land (#227).
//
// Update baselines on an intentional change with the "Update snapshots"
// workflow (Actions tab), or `pnpm --filter @emiljs/themes test:e2e:update`
// on Linux, and review the image diff in the PR.
const here = dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) =>
  readFileSync(join(here, '..', '..', ...p), 'utf8');

const deck = readFileSync(join(here, 'fixtures', 'review-deck.md'), 'utf8');
// Editorial keeps its serif character (Liberation Serif); the others are sans.
const pinnedFonts = (theme: string) => {
  const body =
    theme === 'editorial'
      ? "'Liberation Serif', serif"
      : "'Liberation Sans', sans-serif";
  return `.emiljs {
  --emiljs-font-family: ${body};
  --emiljs-header-font-family: ${body};
  --emiljs-mono-font-family: 'Liberation Mono', monospace;
}
.emiljs-footer { font-family: ${body}; }`;
};

const themes = [
  'default',
  'dark',
  'editorial',
  'solarized-dark',
  'solarized-light',
  'nord',
  'catppuccin-latte',
  'catppuccin-mocha',
] as const;
const themes = ['default', 'dark', 'editorial', 'dracula'] as const;

// The CLI always loads rules.css + default.css first; dark and editorial
// layer over it.
function css(theme: (typeof themes)[number]): string {
  const layers = [
    read('core', 'src', 'base.css'),
    read('themes', 'src', 'base', 'rules.css'),
    read('themes', 'src', 'themes', 'default.css'),
  ];
  if (theme !== 'default') {
    layers.push(read('themes', 'src', 'themes', `${theme}.css`));
  }
  layers.push(pinnedFonts(theme));
  return layers.join('\n');
}

async function render(page: Page, theme: (typeof themes)[number]) {
  const { html } = emit(
    parse(deck.replace('lang: en', `lang: en\ntheme: ${theme}`)),
    {
      sanitize: false,
    },
  );
  await page.setContent(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>html,body{margin:0}</style><style>${css(theme)}</style></head><body>${html}</body></html>`,
  );
  await page.evaluate(() => document.fonts.ready);
}

test.describe('theme snapshots', () => {
  test.skip(
    process.platform !== 'linux',
    'baselines are rendered on Linux (pinned fonts); see the header comment',
  );
  test.use({ viewport: { width: 1280, height: 720 } });

  for (const theme of themes) {
    test(`${theme}: screen`, async ({ page }) => {
      await render(page, theme);
      const slides = page.locator('.slide');
      const count = await slides.count();
      expect(count).toBe(4);
      for (let i = 0; i < count; i++) {
        await expect(slides.nth(i)).toHaveScreenshot(
          `${theme}-screen-${i + 1}.png`,
          { animations: 'disabled', maxDiffPixelRatio: 0.002 },
        );
      }
    });

    test(`${theme}: print`, async ({ page }) => {
      await page.emulateMedia({ media: 'print' });
      await render(page, theme);
      await expect(page).toHaveScreenshot(`${theme}-print.png`, {
        fullPage: true,
        animations: 'disabled',
        maxDiffPixelRatio: 0.002,
      });
    });
  }
});
