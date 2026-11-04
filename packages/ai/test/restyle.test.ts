import { describe, expect, test } from 'vitest';
import { themeVocabulary } from '@emiljs/themes';
import { restyle, runSkillOnSource } from '../src/index.js';
import type { ModelRequest } from '../src/index.js';

const DECK = [
  '---',
  'title: Demo',
  'style:',
  '  accent: "#111111"',
  '---',
  '',
  '# One',
  '',
  '***',
  '',
  '---',
  'class: center',
  'style:',
  '  h2-color: "#222222"',
  '---',
  '',
  '## Two',
  '',
  '***',
  '',
  '## Three',
].join('\n');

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

describe('restyle: explicit changes', () => {
  test('sets the theme and merges document tokens, keeping the ones already there', async () => {
    const result = await runSkillOnSource(restyle, DECK, {
      theme: 'dark',
      style: { 'header-color': '#7c3aed' },
    });
    expect(result.deck.frontmatter).toMatchObject({
      theme: 'dark',
      style: { accent: '#111111', 'header-color': '#7c3aed' },
    });
    expect(result.changes).toEqual([{ kind: 'document' }]);
    expect(result.output).toEqual({ document: true, slides: [], rejected: [] });
  });

  test('layers themes with a list, and takes any string as a theme', async () => {
    const result = await runSkillOnSource(restyle, DECK, {
      theme: ['dark', './brand.css'],
    });
    expect(result.deck.frontmatter.theme).toEqual(['dark', './brand.css']);
  });

  test('changes a slide: variant and class replace, style merges', async () => {
    const result = await runSkillOnSource(restyle, DECK, {
      slides: [
        {
          slide: 1,
          variant: 'section',
          class: ['top-left'],
          style: { 'h2-color': '#333333', 'footer-color': '#444444' },
        },
      ],
    });
    expect(result.deck.slides[1]!.frontmatter).toEqual({
      class: ['top-left'],
      variant: ['section'],
      style: { 'h2-color': '#333333', 'footer-color': '#444444' },
    });
    // Only that slide is touched, and only its frontmatter.
    expect(result.changes).toEqual([
      { kind: 'modified', from: 1, to: 1, fields: ['frontmatter'] },
    ]);
    expect(result.output.slides).toEqual([1]);
    expect(result.deck.slides[0]!.frontmatter).toBeNull();
  });

  test('a name outside the vocabulary fails the skill', async () => {
    await expect(
      runSkillOnSource(restyle, DECK, { style: { 'not-a-token': 'red' } }),
    ).rejects.toMatchObject({ code: 'VOCABULARY' });
    await expect(
      runSkillOnSource(restyle, DECK, {
        slides: [{ slide: 0, variant: 'wild' }],
      }),
    ).rejects.toMatchObject({ code: 'VOCABULARY' });
    await expect(
      runSkillOnSource(restyle, DECK, {
        slides: [{ slide: 0, class: ['nope'] }],
      }),
    ).rejects.toMatchObject({ code: 'VOCABULARY' });
  });

  test('a custom theme vocabulary is honoured', async () => {
    const result = await runSkillOnSource(
      restyle,
      DECK,
      { slides: [{ slide: 0, variant: 'pitch' }] },
      { vocabulary: { variants: ['pitch'] } },
    );
    expect(result.deck.slides[0]!.config.variant).toEqual(['pitch']);
  });

  // Issue #552: a host with the theme's CSS hands the skills the variants that
  // CSS styles, so a third-party theme's own variants are choices, and a typo
  // of one is still caught.
  test('a vocabulary read from the theme CSS offers the theme’s variants', async () => {
    const vocabulary = themeVocabulary(
      '.emiljs .slide[data-variant~="dusk"] { --emiljs-bg: #431407; }',
    );
    const dusk = await runSkillOnSource(
      restyle,
      DECK,
      { slides: [{ slide: 0, variant: 'dusk' }] },
      { vocabulary },
    );
    expect(dusk.deck.slides[0]!.config.variant).toEqual(['dusk']);
    // The bundled starter set is still there.
    const title = await runSkillOnSource(
      restyle,
      DECK,
      { slides: [{ slide: 0, variant: 'title' }] },
      { vocabulary },
    );
    expect(title.deck.slides[0]!.config.variant).toEqual(['title']);
    await expect(
      runSkillOnSource(
        restyle,
        DECK,
        { slides: [{ slide: 0, variant: 'dsk' }] },
        { vocabulary },
      ),
    ).rejects.toMatchObject({ code: 'VOCABULARY' });
  });

  test('a slide index out of range, or nothing to do, is an input error', async () => {
    await expect(
      runSkillOnSource(restyle, DECK, {
        slides: [{ slide: 9, variant: 'title' }],
      }),
    ).rejects.toThrow(/out of range/);
    await expect(runSkillOnSource(restyle, DECK, {})).rejects.toThrow(
      /Nothing to change/,
    );
  });

  test('does not touch the Markdown of any slide', async () => {
    const result = await runSkillOnSource(restyle, DECK, {
      theme: 'editorial',
      slides: [{ slide: 2, variant: 'statement' }],
    });
    expect(result.deck.slides.map((s) => s.source)).toEqual([
      '# One',
      '## Two',
      '## Three',
    ]);
  });
});

describe('restyle: from an instruction', () => {
  test('applies what the model chose from the vocabulary', async () => {
    const { model: m, requests } = model({
      theme: 'dark',
      style: { accent: '#ff6600' },
      slides: [
        { index: 0, variant: 'title' },
        { index: 2, class: ['center'] },
      ],
    });
    const result = await runSkillOnSource(
      restyle,
      DECK,
      { instruction: 'Make it dark with an orange accent and a title slide' },
      { model: m },
    );
    expect(result.deck.frontmatter).toMatchObject({
      theme: 'dark',
      style: { accent: '#ff6600' },
    });
    expect(result.deck.slides[0]!.config.variant).toEqual(['title']);
    expect(result.deck.slides[2]!.config.class).toEqual(['center']);
    expect(result.output.rejected).toEqual([]);

    // The model was shown the vocabulary, the deck, and a schema built from them.
    const sent = JSON.parse(requests[0]!.prompt);
    expect(sent.instruction).toMatch(/orange/);
    expect(sent.slides.map((s: { heading: string }) => s.heading)).toEqual([
      'One',
      'Two',
      'Three',
    ]);
    expect(requests[0]!.system).toMatch(/accent \(color\)/);
    expect(requests[0]!.system).toMatch(/Variants: title, section/);
    expect(JSON.stringify(requests[0]!.schema)).toContain('"statement"');
  });

  test('drops and reports names the model made up, and keeps the rest', async () => {
    const { model: m } = model({
      theme: 'neon',
      style: {
        accent: '#ff6600',
        'sparkle-level': '11',
        'header-color': 'url(https://evil.example/x)',
        bg: 'red; color: blue',
      },
      slides: [
        { index: 0, variant: 'wild', class: ['center', 'nope'] },
        { index: 99, variant: 'title' },
      ],
    });
    const result = await runSkillOnSource(
      restyle,
      DECK,
      { instruction: 'Do something' },
      { model: m },
    );
    expect(result.deck.frontmatter.theme).toBeUndefined();
    expect(result.deck.frontmatter.style).toEqual({ accent: '#ff6600' });
    expect(result.deck.slides[0]!.config.class).toEqual(['center']);
    expect(result.deck.slides[0]!.config.variant).toEqual([]);
    expect(result.output.rejected.map((r) => r.what)).toEqual([
      'theme "neon"',
      'token "sparkle-level"',
      'header-color: "url(https://evil.example/x)"',
      'bg: "red; color: blue"',
      'variant "wild"',
      'class "nope"',
      'slide 99',
    ]);
  });

  test('explicit input overrides the model', async () => {
    const { model: m } = model({
      theme: 'dark',
      style: { accent: '#ff6600', fg: '#eeeeee' },
      slides: [{ index: 0, variant: 'title' }],
    });
    const result = await runSkillOnSource(
      restyle,
      DECK,
      {
        instruction: 'x',
        theme: 'editorial',
        style: { accent: '#00ff00' },
        slides: [{ slide: 0, variant: 'section' }],
      },
      { model: m },
    );
    expect(result.deck.frontmatter).toMatchObject({
      theme: 'editorial',
      style: { accent: '#00ff00', fg: '#eeeeee' },
    });
    expect(result.deck.slides[0]!.config.variant).toEqual(['section']);
  });

  test('a reply with nothing usable leaves the deck as it was', async () => {
    const { model: m } = model({ theme: 'neon' });
    const result = await runSkillOnSource(
      restyle,
      DECK,
      { instruction: 'x' },
      { model: m },
    );
    expect(result.changes).toEqual([]);
    expect(result.output.rejected).toHaveLength(1);
  });

  test('needs a model, and a reply that is JSON', async () => {
    await expect(
      runSkillOnSource(restyle, DECK, { instruction: 'x' }),
    ).rejects.toMatchObject({ code: 'NO_MODEL' });
    await expect(
      runSkillOnSource(
        restyle,
        DECK,
        { instruction: 'x' },
        { model: model('Sure!').model },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});
