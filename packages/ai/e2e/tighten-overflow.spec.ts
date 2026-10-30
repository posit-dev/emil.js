import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { emit } from '../../core/src/emit.js';
import { parse } from '../../core/src/parse.js';
import {
  createPageMeasurer,
  runSkillOnSource,
  tightenOverflow,
} from '../src/index.js';

// Stage 8 (M8.c): tighten-overflow resolves a known overflow against the fixed
// canvas. The deck is rendered by the real core emitter with the real base,
// rules, vocabulary and default theme CSS, measured in a real browser, fixed by
// the skill, and then checked with an independent measurement of our own.
const here = dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) =>
  readFileSync(join(here, '..', '..', ...p), 'utf8');
const css = [
  read('core', 'src', 'base.css'),
  read('themes', 'src', 'base', 'rules.css'),
  read('themes', 'src', 'vocabulary.css'),
  read('themes', 'src', 'themes', 'default.css'),
].join('\n');

const bullets = (n: number, text = 'A bullet point of ordinary length') =>
  Array.from({ length: n }, (_, i) => `- ${text} ${i + 1}`).join('\n');

/** How far each slide's in-flow content runs past its content box, measured directly in the DOM. */
async function overhang(page: Page, source: string): Promise<number[]> {
  const { html } = emit(parse(source), { sanitize: false });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><title>d</title><style>${css}</style></head><body>${html}</body></html>`,
  );
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.emiljs-surface')].map((s) => {
      const scale = s.getBoundingClientRect().width / s.offsetWidth;
      const cs = getComputedStyle(s);
      const limit = s.offsetHeight - parseFloat(cs.paddingBottom);
      const bottoms = [...s.children]
        .filter((c) => getComputedStyle(c).position === 'static')
        .map(
          (c) =>
            (c.getBoundingClientRect().bottom - s.getBoundingClientRect().top) /
            scale,
        );
      return Math.max(0, ...bottoms) - limit;
    }),
  );
}

const run = (page: Page, source: string, input = {}) =>
  runSkillOnSource(tightenOverflow, source, input, {
    measure: createPageMeasurer(page, { css }),
  });

/** The slide's own `font-size` token as a number of percent, from its frontmatter. */
const fontSizeOf = (slide: { frontmatter: Record<string, unknown> | null }) =>
  parseFloat(
    (slide.frontmatter?.style as { 'font-size'?: string } | undefined)?.[
      'font-size'
    ] ?? '',
  );

test('a slide that overflows is shrunk by the least that fits', async ({
  page,
}) => {
  const source = `## Title\n\n${bullets(9)}`;
  expect((await overhang(page, source))[0]).toBeGreaterThan(1);

  const result = await run(page, source);
  expect(result.output.fixed).toMatchObject([
    { slide: 0, remedy: 'font-size', fontSize: expect.stringMatching(/%$/) },
  ]);
  expect(result.output.unresolved).toEqual([]);
  expect(result.deck.slides).toHaveLength(1);
  // The Markdown is untouched; only the slide's own token changed.
  expect(result.deck.slides[0]!.source).toBe(parse(source).slides[0]!.source);

  // Fits, in an independent measurement.
  expect((await overhang(page, result.source))[0]).toBeLessThanOrEqual(1);

  // And it is close to the least that fits: a slightly larger size still overflows.
  const chosen = fontSizeOf(result.deck.slides[0]!);
  const larger = `---\ntitle: x\n---\n\n---\nstyle:\n  font-size: ${chosen * 1.05}%\n---\n\n## Title\n\n${bullets(9)}`;
  expect((await overhang(page, larger))[0]).toBeGreaterThan(1);
});

test('wrapped lines are accounted for: long bullets that re-wrap at a smaller size', async ({
  page,
}) => {
  const long =
    'A much longer bullet point that is certain to wrap onto a second line at the normal size, and may or may not at a smaller one';
  const source = `## Title\n\n${bullets(8, long)}`;
  expect((await overhang(page, source))[0]).toBeGreaterThan(1);
  const result = await run(page, source);
  expect(result.output.unresolved).toEqual([]);
  expect((await overhang(page, result.source))[0]).toBeLessThanOrEqual(1);
});

test('a slide too long to shrink is split, repeating its heading, losing nothing', async ({
  page,
}) => {
  const source = `---\ntitle: Long\n---\n\n## Title\n\n${bullets(40)}\n\n***\n\n## Last\n\nShort.`;
  const result = await run(page, source);

  const slides = result.deck.slides;
  expect(result.output.fixed).toMatchObject([{ slide: 0, remedy: 'split' }]);
  expect(slides.length).toBeGreaterThan(2);
  const pieces = slides.slice(0, -1);
  expect(pieces.every((s) => s.source.startsWith('## Title\n\n- '))).toBe(true);
  // Every bullet appears once, in order, and the other slide is untouched.
  const items = pieces.flatMap((s) => s.source.match(/^- .*$/gm) ?? []);
  expect(items).toEqual(bullets(40).split('\n'));
  expect(slides.at(-1)!.source).toBe('## Last\n\nShort.');
  // Every piece fits at its current size.
  for (const over of await overhang(page, result.source)) {
    expect(over).toBeLessThanOrEqual(1);
  }
  // And as few as can: one fewer piece would not hold 40 bullets.
  expect(pieces.length).toBe(
    result.output.fixed[0]!.remedy === 'split'
      ? (result.output.fixed[0] as { into: number }).into
      : 0,
  );
});

test('minScale decides between shrinking and splitting', async ({ page }) => {
  const source = `## Title\n\n${bullets(10)}`;
  const shrunk = await run(page, source, { minScale: 0.7 });
  expect(shrunk.output.fixed[0]!.remedy).toBe('font-size');
  const split = await run(page, source, { minScale: 0.95 });
  expect(split.output.fixed[0]!.remedy).toBe('split');
  expect(split.deck.slides.length).toBeGreaterThan(1);
  const none = await run(page, source, { minScale: 0.95, split: false });
  expect(none.output.fixed).toEqual([]);
  expect(none.output.unresolved[0]!.reason).toMatch(/Splitting is turned off/);
});

const codeSlide = (lines: number) => {
  const code = Array.from(
    { length: lines },
    (_, i) => `const value${i} = compute(${i});`,
  ).join('\n');
  return `## Code\n\n\`\`\`js\n${code}\n\`\`\``;
};

test('code, which scales with the font size, is shrunk to fit', async ({
  page,
}) => {
  // A code block is set at 0.7em of the body size (themes `rules.css`), so about
  // 11 lines fit at full size; 14 overflow but shrink to fit above the 75% floor.
  const source = codeSlide(14);
  expect((await overhang(page, source))[0]).toBeGreaterThan(1);
  const result = await run(page, source);
  expect(result.output.fixed[0]).toMatchObject({ remedy: 'font-size' });
  expect((await overhang(page, result.source))[0]).toBeLessThanOrEqual(1);
});

test('a single block too tall for the floor is reported, not split mid-block', async ({
  page,
}) => {
  // About 16 lines still fit at 75%; 24 do not.
  const result = await run(page, codeSlide(24));
  expect(result.output.fixed).toEqual([]);
  expect(result.output.unresolved).toMatchObject([
    {
      slide: 0,
      reason: expect.stringMatching(/not fit even at 75%.*cannot be split/),
    },
  ]);
  expect(result.changes).toEqual([]);
});

test('what cannot be fixed is reported and left alone', async ({ page }) => {
  // Raw HTML: a picture far taller than the slide, which neither shrinking nor splitting can help.
  const tall =
    '<img alt="A very tall picture" style="display:block;width:600px;height:2400px" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">';
  const source = `## Image\n\n${tall}\n\n***\n\n## Fine\n\nShort.`;
  const result = await run(page, source);
  expect(result.output.overflowing.map((o) => o.slide)).toEqual([0]);
  expect(result.output.fixed).toEqual([]);
  expect(result.output.unresolved).toMatchObject([
    { slide: 0, reason: expect.stringMatching(/cannot be split/) },
  ]);
  expect(result.changes).toEqual([]);
});

test('a deck that already fits is left exactly as it is', async ({ page }) => {
  const result = await run(
    page,
    `## One\n\n${bullets(4)}\n\n***\n\n## Two\n\nText.`,
  );
  expect(result.changes).toEqual([]);
  expect(result.output).toEqual({ overflowing: [], fixed: [], unresolved: [] });
});
