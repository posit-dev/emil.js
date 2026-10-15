import { parse } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import {
  auditDeck,
  draftFromOutline,
  runSkill,
  runSkillOnSource,
} from '../src/index.js';
import type { ModelRequest } from '../src/index.js';
import { cleanInline } from '../src/skills/draft.js';

/** A model that answers every request with `reply`, and records the requests. */
function reply(value: unknown) {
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

const REPLY = {
  title: 'Launch plan',
  slides: [
    { layout: 'title', title: 'Launch plan', subtitle: 'Q3 kickoff' },
    { layout: 'section', title: 'Goals' },
    {
      layout: 'content',
      title: 'Why now',
      text: 'The market moved.',
      bullets: ['Rivals shipped', 'Demand is up'],
    },
    {
      layout: 'statement',
      quote: { text: 'Ship it.', attribution: 'The team' },
    },
    {
      layout: 'two-col',
      title: 'Before and after',
      columns: [
        { heading: 'Before', bullets: ['Manual'] },
        { heading: 'After', text: 'Automatic.' },
      ],
    },
    { layout: 'media', image: { description: 'A map of the launch regions' } },
  ],
};

describe('draft-from-outline', () => {
  test('composes each layout from its structure', async () => {
    const { model } = reply(REPLY);
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'launch plan' },
      { model },
    );
    const slides = result.deck.slides;
    expect(slides.map((s) => s.source)).toEqual([
      '# Launch plan\nQ3 kickoff',
      '# Goals',
      '## Why now\n\nThe market moved.\n\n- Rivals shipped\n- Demand is up',
      '> Ship it.\n>\n> -- The team',
      [
        '## Before and after',
        '',
        ':::: {.columns}',
        '::: {.column}',
        '### Before',
        '',
        '- Manual',
        ':::',
        '',
        '::: {.column}',
        '### After',
        '',
        'Automatic.',
        ':::',
        '::::',
      ].join('\n'),
      '![A map of the launch regions](){placeholder="Click to add a picture"}',
    ]);
    expect(slides.map((s) => s.config.variant)).toEqual([
      ['title'],
      ['section'],
      [],
      ['statement'],
      ['two-col'],
      ['media'],
    ]);
    expect(result.deck.frontmatter.title).toBe('Launch plan');
    expect(result.output).toEqual({ added: 6, first: 0, dropped: [] });
  });

  test('replaces an empty deck, and adds after the slides already there otherwise', async () => {
    const { model } = reply({ slides: [{ layout: 'section', title: 'New' }] });
    const empty = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model },
    );
    expect(empty.deck.slides).toHaveLength(1);
    expect(empty.output.first).toBe(0);

    const existing = await runSkillOnSource(
      draftFromOutline,
      '---\ntitle: Mine\n---\n\n# One\n\n***\n\n# Two',
      { outline: 'x' },
      { model },
    );
    expect(existing.deck.slides.map((s) => s.source)).toEqual([
      '# One',
      '# Two',
      '# New',
    ]);
    expect(existing.output).toMatchObject({ added: 1, first: 2 });
    // The deck's own title is kept.
    expect(existing.deck.frontmatter.title).toBe('Mine');
    expect(existing.changes).toEqual([{ kind: 'added', index: 2 }]);
  });

  test('the draft passes the framework checks and has no accessibility errors it caused', async () => {
    const { model } = reply(REPLY);
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model },
    );
    // The picture placeholder is deliberately unfilled, so it is not an alt finding.
    expect(
      auditDeck(result.deck).filter((f) => f.rule.startsWith('image')),
    ).toEqual([]);
  });

  test('a layout outside the theme vocabulary becomes a content slide', async () => {
    const { model } = reply({
      slides: [{ layout: 'wild', title: 'Hi', bullets: ['a'] }],
    });
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model },
    );
    expect(result.deck.slides[0]!.source).toBe('## Hi\n\n- a');
    expect(result.deck.slides[0]!.config.variant).toEqual([]);
  });

  test('a variant the theme defines is used, with the content shape', async () => {
    const { model } = reply({ slides: [{ layout: 'pitch', title: 'Hi' }] });
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model, vocabulary: { variants: ['pitch'] } },
    );
    expect(result.deck.slides[0]!.config.variant).toEqual(['pitch']);
    expect(result.deck.slides[0]!.source).toBe('## Hi');
  });

  test('a two-col slide without two columns falls back to content', async () => {
    const { model } = reply({
      slides: [
        {
          layout: 'two-col',
          title: 'T',
          columns: [{ text: 'only one' }],
          text: 'Body',
        },
      ],
    });
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model },
    );
    expect(result.deck.slides[0]!.source).toBe('## T\n\nBody');
    expect(result.deck.slides[0]!.config.variant).toEqual([]);
  });

  test('an image wanted on a content slide becomes a placeholder after the text', async () => {
    const { model } = reply({
      slides: [
        { layout: 'content', title: 'T', image: { description: 'A [chart]' } },
      ],
    });
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model },
    );
    expect(result.deck.slides[0]!.source).toBe(
      '## T\n\n![A chart](){placeholder="Click to add a picture"}',
    );
  });

  test('limits the slides and says what was left out, and drops empty slides', async () => {
    const { model } = reply({
      slides: [
        { layout: 'section', title: 'A' },
        { layout: 'content' },
        { layout: 'section', title: 'B' },
        { layout: 'section', title: 'C' },
      ],
    });
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x', slides: 2 },
      { model },
    );
    expect(result.deck.slides.map((s) => s.source)).toEqual(['# A', '# B']);
    expect(result.output.dropped).toEqual([
      { reason: 'Slide 2 had nothing to show.' },
      { reason: 'Slide 4 is past the 2 slide limit.' },
    ]);
  });

  test('sets the language when the deck has none, and passes the hints on', async () => {
    const { model, requests } = reply({
      slides: [{ layout: 'section', title: 'Hallo' }],
    });
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'Ein Plan', lang: 'de', audience: 'engineers', slides: 5 },
      { model },
    );
    expect(result.deck.frontmatter.lang).toBe('de');
    expect(JSON.parse(requests[0]!.prompt)).toEqual({
      outline: 'Ein Plan',
      maxSlides: 5,
      audience: 'engineers',
      language: 'de',
    });
    expect(requests[0]!.system).toMatch(/- statement: one big claim/);
    expect(requests[0]!.schema).toMatchObject({ required: ['slides'] });
  });

  test('a model cannot smuggle in styling, HTML or extra slides through a field', async () => {
    const { model } = reply({
      slides: [
        {
          layout: 'content',
          title: 'Hello {.evil left=0 width=100}',
          text: '# Not a heading',
          bullets: [
            '<script>alert(1)</script>ok',
            'one\n***\n# Two\n\n::: {.x}',
          ],
        },
      ],
    });
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model },
    );
    expect(result.deck.slides).toHaveLength(1);
    const source = result.deck.slides[0]!.source;
    expect(source).not.toContain('.evil');
    expect(source).not.toContain('<script>');
    expect(source).toContain('\\# Not a heading');
    expect(source).toContain('- alert(1)ok');
    // The line breaks are gone, so `***` and `:::` are text, not a separator or a div.
    expect(source).toContain('- one *** # Two :::');
    expect(parse(result.source).slides).toHaveLength(1);
  });

  test('rejects a reply that is not usable', async () => {
    const run = (value: unknown) =>
      runSkillOnSource(
        draftFromOutline,
        '',
        { outline: 'x' },
        { model: reply(value).model },
      );
    await expect(run('Sure, here is a deck!')).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(run({ nope: [] })).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(
      run({ slides: [{ layout: 'content' }] }),
    ).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  test('accepts a reply wrapped in a code fence', async () => {
    const { model } = reply(
      '```json\n{"slides":[{"layout":"section","title":"Hi"}]}\n```',
    );
    const result = await runSkillOnSource(
      draftFromOutline,
      '',
      { outline: 'x' },
      { model },
    );
    expect(result.deck.slides[0]!.source).toBe('# Hi');
  });

  test('needs a model and an outline', async () => {
    await expect(
      runSkillOnSource(draftFromOutline, '', { outline: 'x' }),
    ).rejects.toMatchObject({ code: 'NO_MODEL' });
    await expect(
      runSkill(
        draftFromOutline,
        parse(''),
        { outline: '' },
        { model: reply({}).model },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});

describe('cleanInline', () => {
  test('keeps code, math and links, and removes attribute spans and tags', () => {
    expect(
      cleanInline('Use `a {b}` and $x_{1}$ at [s](https://e.com) {.big}'),
    ).toBe('Use `a {b}` and $x_{1}$ at [s](https://e.com)');
    expect(cleanInline('<b>bold</b> text')).toBe('bold text');
  });

  test('drops both halves of an attribute span split around a placeholder', () => {
    expect(cleanInline('Hi {placeholder="x" .y}')).toBe('Hi x');
  });

  test('flattens line breaks and escapes a leading block marker', () => {
    expect(cleanInline('a\n\n  b')).toBe('a b');
    expect(cleanInline('- not a list')).toBe('\\- not a list');
    expect(cleanInline('1. not a list')).toBe('\\1. not a list');
    expect(cleanInline('> not a quote')).toBe('\\> not a quote');
    expect(cleanInline(42)).toBe('');
  });
});
