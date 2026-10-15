import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emit } from '../../core/src/emit.js';
import { parse } from '../../core/src/parse.js';
import { a11yRepair, runSkillOnSource } from '../src/index.js';

// Stage 8 stage gate (the wedge, DESIGN 1): the a11y-repair skill demonstrably
// improves a deck's axe-core result. The deck is rendered by the real core
// emitter and checked with real axe-core, before and after the skill runs.
const here = dirname(fileURLToPath(import.meta.url));
const baseCss = readFileSync(
  join(here, '..', '..', 'core', 'src', 'base.css'),
  'utf8',
);

const PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// axe-core cannot see a missing alt on a plain Markdown image: emil.js always
// emits `alt=""`, which axe reads as "decorative". It does catch the case
// where it is unmistakably a failure, an image that is a link's only content
// and so leaves the link with no accessible name (`link-name`).
const BROKEN_DECK = [
  '---',
  'title: Axe check',
  '---',
  '',
  '# Quarterly report',
  '',
  `[![](${PIXEL})](https://example.com/report)`,
  '',
  '***',
  '',
  '#### Revenue detail',
  '',
  `[![chart.png](${PIXEL})](https://example.com/revenue)`,
].join('\n');

async function axeRules(page: Page, source: string): Promise<string[]> {
  const { html } = emit(parse(source), { sanitize: false });
  await page.setContent(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Axe check</title><style>${baseCss}</style></head><body>${html}</body></html>`,
  );
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'best-practice'])
    .analyze();
  return results.violations.map((v) => v.id).sort();
}

test('a11y-repair removes the link-name and heading-order violations axe finds', async ({
  page,
}) => {
  const before = await axeRules(page, BROKEN_DECK);
  expect(before).toContain('link-name');
  expect(before).toContain('heading-order');

  const model = {
    complete: async () => 'A table of quarterly revenue by region.',
  };
  const result = await runSkillOnSource(a11yRepair, BROKEN_DECK, {}, { model });
  expect(result.output.unresolved).toEqual([]);

  const after = await axeRules(page, result.source);
  expect(after).not.toContain('link-name');
  expect(after).not.toContain('heading-order');
  // Strictly better, and nothing new broke.
  expect(after.length).toBeLessThan(before.length);
  for (const id of after) expect(before).toContain(id);
});
