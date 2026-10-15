import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emit } from '../../core/src/emit.js';
import { parse } from '../../core/src/parse.js';
import { runSkillOnSource, suggestLayout } from '../src/index.js';
import type { ModelRequest } from '../src/index.js';

// A layout suggestion changes how a slide is built, so it is checked where it
// counts: the deck is rendered by the real core emitter and CSS before and
// after `suggest-layout` is applied, and the applied slide must keep every word
// and element, carry the new variant, sit side by side in two columns that
// both fit inside the slide, and add no accessibility violation.
const here = dirname(fileURLToPath(import.meta.url));
// `.columns` and `.column` come from the bundled vocabulary, not the core base.
const baseCss = [
  join(here, '..', '..', 'core', 'src', 'base.css'),
  join(here, '..', '..', 'themes', 'src', 'vocabulary.css'),
]
  .map((file) => readFileSync(file, 'utf8'))
  .join('\n');

const DECK = [
  '---',
  'title: Layouts',
  '---',
  '',
  '# Layouts',
  '',
  'Choosing one',
  '',
  '***',
  '',
  '> Less is more.',
  '',
  '***',
  '',
  '## Compare',
  '',
  '- Fast to write',
  '- Cheap to run',
  '- Easy to read',
  '',
  'Text that sits beside the list, in the second column.',
].join('\n');

// The model is only asked about the one slide the structure cannot decide.
const model = {
  async complete(_request: ModelRequest) {
    return JSON.stringify({
      slides: [
        {
          index: 2,
          variant: 'two-col',
          columnsAt: 2,
          reason: 'A list beside a paragraph.',
        },
      ],
    });
  },
};

async function render(page: Page, source: string) {
  const { html } = emit(parse(source), { sanitize: false });
  await page.setContent(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Deck</title><style>${baseCss}</style></head><body>${html}</body></html>`,
  );
  return page.evaluate(() => {
    const slides = [...document.querySelectorAll('section.slide')];
    const last = slides[slides.length - 1]!;
    const box = last.getBoundingClientRect();
    const columns = [...last.querySelectorAll('.column')].map((c) => {
      const r = c.getBoundingClientRect();
      return {
        left: r.left - box.left,
        right: r.right - box.left,
        bottom: r.bottom - box.top,
      };
    });
    return {
      variants: slides.map((s) => s.getAttribute('data-variant')),
      headings: document.querySelectorAll('h1,h2,h3,h4,h5,h6').length,
      listItems: document.querySelectorAll('li').length,
      words: (last.textContent ?? '').split(/\s+/).filter(Boolean).sort(),
      columns,
      slideWidth: box.width,
      slideHeight: box.height,
    };
  });
}

async function axeRules(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'best-practice'])
    .analyze();
  return results.violations.map((v) => v.id).sort();
}

test('applying suggest-layout sets variants and puts a list beside text without losing any of it', async ({
  page,
}) => {
  const before = await render(page, DECK);
  const axeBefore = await axeRules(page);
  expect(before.variants).toEqual([null, null, null]);
  expect(before.columns).toEqual([]);

  const result = await runSkillOnSource(
    suggestLayout,
    DECK,
    { apply: true },
    { model },
  );
  expect(result.output.suggestions.map((s) => [s.slide, s.variant])).toEqual([
    [0, 'title'],
    [1, 'statement'],
    [2, 'two-col'],
  ]);

  const after = await render(page, result.source);
  expect(after.variants).toEqual(['title', 'statement', 'two-col']);

  // Same headings, list items and words on the split slide.
  expect(after.headings).toBe(before.headings);
  expect(after.listItems).toBe(before.listItems);
  expect(after.words).toEqual(before.words);

  // Two columns, side by side, both inside the slide.
  expect(after.columns).toHaveLength(2);
  const [left, right] = after.columns;
  expect(left!.right).toBeLessThanOrEqual(right!.left + 1);
  for (const column of after.columns) {
    expect(column.left).toBeGreaterThanOrEqual(0);
    expect(column.right).toBeLessThanOrEqual(after.slideWidth + 1);
    expect(column.bottom).toBeLessThanOrEqual(after.slideHeight + 1);
  }

  for (const id of await axeRules(page)) expect(axeBefore).toContain(id);
});
