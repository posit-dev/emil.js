import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emit } from '../../core/src/emit.js';
import { parse } from '../../core/src/parse.js';
import { runSkillOnSource, translate } from '../src/index.js';
import type { ModelRequest } from '../src/index.js';

// Stage 8 stage gate (the wedge, DESIGN 1): the translate skill produces a
// localized deck that keeps its structure and, for a right-to-left language,
// renders right to left. The deck is rendered by the real core emitter and
// checked in a real browser, before and after the skill runs.
const here = dirname(fileURLToPath(import.meta.url));
const baseCss = readFileSync(
  join(here, '..', '..', 'core', 'src', 'base.css'),
  'utf8',
);

const DECK = [
  '---',
  'title: Quarterly review',
  'defaults:',
  '  footer: Quarterly review',
  '---',
  '',
  '# Quarterly review',
  '',
  'Results are **up**. Read [the report](https://example.com/report).',
  '',
  '- Grow the team',
  '- Ship the release',
  '',
  '***',
  '',
  '## Numbers',
  '',
  '![A bar chart of revenue](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7)',
  '',
  'Energy is $E = mc^2$.',
].join('\n');

// An "Arabic" model: real Arabic letters in front of every string, with the
// markers and Markdown left in place, which is all the structure check needs.
const model = {
  async complete(request: ModelRequest) {
    const { strings } = JSON.parse(request.prompt) as { strings: string[] };
    return JSON.stringify(strings.map((s) => `نص ${s}`));
  },
};

async function render(page: Page, source: string) {
  const { html } = emit(parse(source), { sanitize: false });
  await page.setContent(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Deck</title><style>${baseCss}</style></head><body>${html}</body></html>`,
  );
  return page.evaluate(() => {
    const root = document.querySelector('.emiljs')!;
    return {
      lang: root.getAttribute('lang'),
      dir: root.getAttribute('dir'),
      direction: getComputedStyle(root).direction,
      slides: document.querySelectorAll('section.slide').length,
      headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(
        (h) => h.tagName,
      ),
      images: document.querySelectorAll('img').length,
      links: [...document.querySelectorAll('a')].map((a) =>
        a.getAttribute('href'),
      ),
      listItems: document.querySelectorAll('li').length,
      text: root.textContent ?? '',
    };
  });
}

async function axeRules(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'best-practice'])
    .analyze();
  return results.violations.map((v) => v.id).sort();
}

test('translating into Arabic keeps the deck structure and renders right to left', async ({
  page,
}) => {
  const original = await render(page, DECK);
  expect(original.dir).toBe('ltr');
  const axeBefore = await axeRules(page);

  const result = await runSkillOnSource(
    translate,
    DECK,
    { to: 'ar' },
    { model },
  );
  expect(result.output.unresolved).toEqual([]);
  expect(result.output.rtl).toBe(true);

  const localized = await render(page, result.source);
  expect(localized.lang).toBe('ar');
  expect(localized.dir).toBe('rtl');
  expect(localized.direction).toBe('rtl');

  // Same structure: slides, headings, images, links, list items.
  expect(localized.slides).toBe(original.slides);
  expect(localized.headings).toEqual(original.headings);
  expect(localized.images).toBe(original.images);
  expect(localized.links).toEqual(original.links);
  expect(localized.listItems).toBe(original.listItems);

  // And the words really changed.
  expect(localized.text).toContain('نص');
  expect(original.text).not.toContain('نص');

  // The localized deck introduces no accessibility violation the original lacked.
  for (const id of await axeRules(page)) expect(axeBefore).toContain(id);
});
