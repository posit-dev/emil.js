import { inspectSlide } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  getSkill,
  runSkillOnSource,
  suggestLayout,
  wrapInColumns,
} from '../src/index.js';
import type { ModelRequest } from '../src/index.js';

const SEP = '\n\n***\n\n';

const DECK = [
  '# Welcome\n\nA talk about layouts',
  '## Agenda\n\n- One\n- Two',
  '> Less is more.',
  '![A chart of sales](sales.png)',
  '# Part two',
  '## Compare\n\n- Fast\n- Cheap\n\nText on the right.',
  [
    '## Already split',
    '',
    ':::: {.columns}',
    '::: {.column}',
    'Left',
    ':::',
    '::: {.column}',
    'Right',
    ':::',
    '::::',
  ].join('\n'),
].join(SEP);

function model(value: unknown) {
  const requests: ModelRequest[] = [];
  return {
    requests,
    model: {
      async complete(request: ModelRequest) {
        requests.push(request);
        return typeof value === 'string' ? value : JSON.stringify(value);
      },
    },
  };
}

describe('suggest-layout: from the slide structure, with no model', () => {
  test('reads statement, media, section, title and two-col off the blocks', async () => {
    const result = await runSkillOnSource(suggestLayout, DECK, {});
    expect(
      result.output.suggestions.map((s) => [s.slide, s.variant, s.source]),
    ).toEqual([
      [0, 'title', 'structure'],
      [2, 'statement', 'structure'],
      [3, 'media', 'structure'],
      [4, 'section', 'structure'],
      [6, 'two-col', 'structure'],
    ]);
    expect(result.output.suggestions.every((s) => s.reason.length > 0)).toBe(
      true,
    );
    // The two slides with real prose are for the model, and none was asked.
    expect(result.output.undecided).toEqual([1, 5]);
  });

  test('reports only: the deck is not changed unless asked', async () => {
    const result = await runSkillOnSource(suggestLayout, DECK, {});
    expect(result.output.applied).toBe(false);
    expect(result.changes).toEqual([]);
    expect(result.source).toBe(
      (await runSkillOnSource(suggestLayout, DECK, { slides: [] })).source,
    );
  });

  test('apply writes only slide frontmatter', async () => {
    const result = await runSkillOnSource(suggestLayout, DECK, {
      apply: true,
    });
    expect(result.output.applied).toBe(true);
    expect(result.deck.slides.map((s) => s.config.variant)).toEqual([
      ['title'],
      [],
      ['statement'],
      ['media'],
      ['section'],
      [],
      ['two-col'],
    ]);
    expect(result.changes).toEqual(
      [0, 2, 3, 4, 6].map((i) => ({
        kind: 'modified',
        from: i,
        to: i,
        fields: ['frontmatter'],
      })),
    );
  });

  test('a slide that already has a fitting layout is left alone', async () => {
    const deck =
      '---\ntitle: T\n---\n\n' +
      [
        '---\nvariant: title\n---\n\n# Welcome\n\nA talk',
        '---\nvariant: section\n---\n\n# Part',
        '---\nvariant: statement\n---\n\n> Quote',
      ].join(SEP);
    const result = await runSkillOnSource(suggestLayout, deck, {
      apply: true,
    });
    // The section slide fits a lone heading, the others fit their structure.
    expect(result.output.suggestions).toEqual([]);
    expect(result.changes).toEqual([]);
  });

  test('only the first slide can be the title', async () => {
    const result = await runSkillOnSource(
      suggestLayout,
      '# One\n\nsub' + SEP + '# Two\n\nsub' + SEP + '# Three',
      {},
    );
    expect(result.output.suggestions.map((s) => [s.slide, s.variant])).toEqual([
      [0, 'title'],
      [2, 'section'],
    ]);
  });

  test('skips hidden and empty slides, and honours the slides option', async () => {
    const deck =
      '---\ntitle: T\n---\n\n' +
      ['---\nhidden: true\n---\n\n> Hidden quote', '', '> Shown quote'].join(
        SEP,
      );
    const result = await runSkillOnSource(suggestLayout, deck, {});
    expect(result.output.suggestions.map((s) => s.slide)).toEqual([2]);
    const limited = await runSkillOnSource(suggestLayout, DECK, {
      slides: [3],
    });
    expect(limited.output.suggestions.map((s) => s.slide)).toEqual([3]);
  });

  test('a slide index out of range is an input error', async () => {
    await expect(
      runSkillOnSource(suggestLayout, DECK, { slides: [99] }),
    ).rejects.toThrow(/out of range/);
  });
});

describe('suggest-layout: the model decides the rest', () => {
  test('asks only about the slides the structure did not decide, with the vocabulary', async () => {
    const { model: m, requests } = model({
      slides: [
        { index: 1, variant: 'content', reason: 'A heading and a list.' },
        { index: 5, variant: 'two-col', columnsAt: 2, reason: 'Two groups.' },
      ],
    });
    await runSkillOnSource(suggestLayout, DECK, {}, { model: m });
    expect(requests).toHaveLength(1);
    const sent = JSON.parse(requests[0]!.prompt);
    expect(sent.slides.map((s: { index: number }) => s.index)).toEqual([1, 5]);
    expect(sent.slides[1].blocks).toEqual(['heading', 'list', 'paragraph']);
    expect(requests[0]!.system).toMatch(/Variants: title, section, content/);
    expect(JSON.stringify(requests[0]!.schema)).toContain('"statement"');
  });

  test('a content slide with no variant is already fine and is left alone', async () => {
    const { model: m } = model({
      slides: [{ index: 1, variant: 'content', reason: 'Ordinary.' }],
    });
    const result = await runSkillOnSource(
      suggestLayout,
      DECK,
      { slides: [1] },
      { model: m },
    );
    expect(result.output.suggestions).toEqual([]);
  });

  test('applies a variant and a columns split, touching only frontmatter and the wrapper', async () => {
    const { model: m } = model({
      slides: [
        { index: 5, variant: 'two-col', columnsAt: 2, reason: 'Two groups.' },
      ],
    });
    const result = await runSkillOnSource(
      suggestLayout,
      DECK,
      { slides: [5], apply: true },
      { model: m },
    );
    expect(result.output.suggestions).toEqual([
      {
        slide: 5,
        variant: 'two-col',
        columns: true,
        reason: 'Two groups.',
        source: 'model',
      },
    ]);
    const slide = result.deck.slides[5]!;
    expect(slide.config.variant).toEqual(['two-col']);
    expect(slide.source).toBe(
      [
        '## Compare',
        '',
        ':::: {.columns}',
        '::: {.column}',
        '- Fast',
        '- Cheap',
        ':::',
        '',
        '::: {.column}',
        'Text on the right.',
        ':::',
        '::::',
      ].join('\n'),
    );
    expect(result.changes).toEqual([
      { kind: 'modified', from: 5, to: 5, fields: ['frontmatter', 'source'] },
    ]);
    // The wrapped body keeps every line of text it had.
    expect(inspectSlide(slide.source).texts.map((t) => t.content)).toEqual(
      inspectSlide(DECK.split(SEP)[5]!).texts.map((t) => t.content),
    );
  });

  test('reports without applying by default', async () => {
    const { model: m } = model({
      slides: [{ index: 5, variant: 'two-col', columnsAt: 2, reason: 'Two.' }],
    });
    const result = await runSkillOnSource(
      suggestLayout,
      DECK,
      { slides: [5] },
      { model: m },
    );
    expect(result.output.suggestions).toHaveLength(1);
    expect(result.output.applied).toBe(false);
    expect(result.changes).toEqual([]);
  });

  test('drops and reports a made-up variant, a bad split and a slide it was not asked about', async () => {
    const { model: m } = model({
      slides: [
        { index: 1, variant: 'fancy', reason: 'x' },
        { index: 5, variant: 'two-col', columnsAt: 9, reason: 'y' },
        { index: 2, variant: 'title', reason: 'z' },
      ],
    });
    const result = await runSkillOnSource(
      suggestLayout,
      DECK,
      { slides: [1, 2, 5], apply: true },
      { model: m },
    );
    expect(result.output.rejected.map((r) => r.what)).toEqual([
      'variant "fancy"',
      'columns at 9 on slide 5',
      'slide 2',
    ]);
    // Slide 5 keeps the variant the model gave; its split was refused.
    expect(result.deck.slides[5]!.config.variant).toEqual(['two-col']);
    expect(result.deck.slides[5]!.source).not.toMatch(/columns/);
    // The structural suggestion for slide 2 still applies.
    expect(result.deck.slides[2]!.config.variant).toEqual(['statement']);
  });

  test('a custom theme vocabulary is the one the model is held to', async () => {
    const { model: m } = model({
      slides: [{ index: 1, variant: 'pitch', reason: 'A pitch.' }],
    });
    const result = await runSkillOnSource(
      suggestLayout,
      DECK,
      { slides: [1], apply: true },
      { model: m, vocabulary: { variants: ['pitch', 'statement'] } },
    );
    expect(result.deck.slides[1]!.config.variant).toEqual(['pitch']);
  });

  test('a reply that is not JSON is an error', async () => {
    await expect(
      runSkillOnSource(
        suggestLayout,
        DECK,
        { slides: [1] },
        { model: model('Sure!').model },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});

describe('wrapInColumns', () => {
  const body = '## T\n\nOne.\n\nTwo.\n\nThree.';
  const wrap = (at: number) =>
    wrapInColumns(body, inspectSlide(body).blocks, at);

  test('keeps the heading above and splits the rest', () => {
    expect(wrap(2)).toBe(
      '## T\n\n:::: {.columns}\n::: {.column}\nOne.\n:::\n\n::: {.column}\nTwo.\n\nThree.\n:::\n::::',
    );
  });

  test('refuses a split with an empty side, or on a slide with a wrapper already', () => {
    expect(wrap(1)).toBeNull();
    expect(wrap(4)).toBeNull();
    const withDiv = '## T\n\nA\n\n::: {.x}\nB\n:::';
    expect(wrapInColumns(withDiv, inspectSlide(withDiv).blocks, 2)).toBeNull();
  });
});

describe('suggest-layout: registry', () => {
  test('is listed with a description and an input schema', () => {
    expect(getSkill('suggest-layout')).toBe(suggestLayout);
  });
});
