import { parse, renderMarkdown } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { runSkillOnSource, translate } from '../src/index.js';
import type { ModelRequest } from '../src/index.js';
import { hasProse, protect, restore } from '../src/skills/translate-text.js';

/**
 * A model that translates the `strings` in a request with `fn`, and records
 * every request. The reply is JSON, as the skill asks for.
 */
function fakeModel(fn: (s: string, i: number) => string) {
  const requests: ModelRequest[] = [];
  return {
    requests,
    model: {
      async complete(request: ModelRequest) {
        requests.push(request);
        const { strings } = JSON.parse(request.prompt) as { strings: string[] };
        return JSON.stringify(strings.map(fn));
      },
    },
  };
}

const DE: Record<string, string> = {
  Welcome: 'Willkommen',
  'Our goals': 'Unsere Ziele',
  'Grow the team': 'Das Team vergrößern',
  'Ship the release': 'Die Version veröffentlichen',
  Name: 'Name',
  Amount: 'Betrag',
  Total: 'Summe',
  'Our goals ⟦1⟧': 'Unsere Ziele ⟦1⟧',
};
/** Translate known strings, and tag the rest so a change is visible. */
const german = (s: string) =>
  DE[s] ??
  s.replace(/[A-Za-z]+/g, (w) => `${w}-de`).replace(/⟦(\d+)-de⟧/g, '⟦$1⟧');

const DECK = [
  '---',
  'title: Welcome',
  'defaults:',
  '  footer: Our goals',
  '---',
  '',
  '# Welcome',
  '',
  'Our goals {.fragment}',
  '',
  '- Grow the team',
  '- Ship the release',
  '',
  '> Quote here',
  '',
  '| Name | Amount |',
  '| ---- | ------ |',
  '| Total | 5 |',
  '',
  '```js',
  'const welcome = "not translated";',
  '```',
  '',
  '***',
  '',
  '## Next',
  '',
  'Read [the docs](https://example.com/docs) and `code("welcome")`, then $x^2 + 1$.',
  '',
  '![The team](team.png)',
].join('\n');

describe('translate: text and structure', () => {
  test('translates the prose and nothing else, line for line', async () => {
    const { model } = fakeModel(german);
    const result = await runSkillOnSource(
      translate,
      DECK,
      { to: 'de' },
      { model },
    );
    const slides = parse(result.source).slides;

    expect(slides[0]!.source).toContain('# Willkommen');
    expect(slides[0]!.source).toContain('Unsere Ziele {.fragment}');
    expect(slides[0]!.source).toContain('- Das Team vergrößern');
    expect(slides[0]!.source).toContain('| Betrag |');
    expect(slides[0]!.source).toContain('| Summe | 5 |');
    // Code, math, link targets and attribute vocabulary are untouched.
    expect(slides[0]!.source).toContain('const welcome = "not translated";');
    expect(slides[1]!.source).toContain('(https://example.com/docs)');
    expect(slides[1]!.source).toContain('`code("welcome")`');
    expect(slides[1]!.source).toContain('$x^2 + 1$');
    expect(slides[1]!.source).toContain('(team.png)');
    expect(result.output.unresolved).toEqual([]);
  });

  test('keeps the rendered structure: the same tags, in the same order', async () => {
    const { model } = fakeModel(german);
    const before = parse(DECK).slides;
    const result = await runSkillOnSource(
      translate,
      DECK,
      { to: 'de' },
      { model },
    );
    const after = result.deck.slides;
    const shape = (s: string) =>
      renderMarkdown(s, false, null)
        .replace(/\balt="[^"]*"/g, 'alt=""')
        .replace(/>[^<]*</g, '><');
    expect(after.map((s) => shape(s.source))).toEqual(
      before.map((s) => shape(s.source)),
    );
    expect(after).toHaveLength(before.length);
  });

  test('translates the image alt text and leaves the image file alone', async () => {
    const { model } = fakeModel(german);
    const result = await runSkillOnSource(
      translate,
      DECK,
      { to: 'de' },
      { model },
    );
    expect(parse(result.source).slides[1]!.source).toContain(
      '![The-de team-de](team.png)',
    );
  });

  test('translates the deck title and footer, and sets lang', async () => {
    const { model } = fakeModel(german);
    const result = await runSkillOnSource(
      translate,
      DECK,
      { to: 'de' },
      { model },
    );
    expect(result.deck.frontmatter).toMatchObject({
      title: 'Willkommen',
      lang: 'de',
      defaults: { footer: 'Unsere Ziele' },
    });
    expect(result.deck.frontmatter.dir).toBeUndefined();
  });

  test('translates a placeholder prompt but not the rest of its attribute span', async () => {
    const { model } = fakeModel((s) =>
      s.replace('Click to add a title', 'Titel hinzufügen'),
    );
    const source = '## {placeholder="Click to add a title" .x}';
    const result = await runSkillOnSource(
      translate,
      source,
      { to: 'de' },
      { model },
    );
    expect(result.source).toContain('{placeholder="Titel hinzufügen" .x}');
  });

  test('translates each line of a paragraph that spans lines', async () => {
    const { model } = fakeModel((s) =>
      s
        .split('\n')
        .map((l) => `${l}!`)
        .join('\n'),
    );
    const result = await runSkillOnSource(
      translate,
      'One line\nanother line',
      { to: 'de' },
      { model },
    );
    expect(parse(result.source).slides[0]!.source).toBe(
      'One line!\nanother line!',
    );
  });

  test('a repeated word lands on the right occurrence', async () => {
    const { model } = fakeModel((s) => `${s}x`);
    const result = await runSkillOnSource(
      translate,
      '## Go\n\nGo\n\n- Go\n- Go',
      { to: 'de' },
      { model },
    );
    expect(parse(result.source).slides[0]!.source).toBe(
      '## Gox\n\nGox\n\n- Gox\n- Gox',
    );
  });

  test('sends the languages and glossary to the model', async () => {
    const { model, requests } = fakeModel(german);
    await runSkillOnSource(
      translate,
      '---\nlang: en\n---\n\n# Hello',
      { to: 'de', glossary: { emil: 'emil' } },
      { model },
    );
    const sent = JSON.parse(requests[0]!.prompt);
    expect(sent).toMatchObject({
      target: 'de',
      source: 'en',
      glossary: { emil: 'emil' },
    });
    expect(requests[0]!.system).toMatch(/Keep every marker/);
    expect(requests[0]!.schema).toMatchObject({ type: 'array' });
  });

  test('needs a model', async () => {
    await expect(
      runSkillOnSource(translate, '# Hi', { to: 'de' }),
    ).rejects.toMatchObject({ code: 'NO_MODEL' });
  });

  test('rejects a target that is not a language tag', async () => {
    const { model } = fakeModel(german);
    await expect(
      runSkillOnSource(translate, '# Hi', { to: 'not a tag' }, { model }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});

describe('translate: direction', () => {
  test('sets dir to rtl for a right-to-left language', async () => {
    const { model } = fakeModel((s) => `ع${s}`);
    const result = await runSkillOnSource(
      translate,
      '# Hi',
      { to: 'ar' },
      { model },
    );
    expect(result.output.rtl).toBe(true);
    expect(result.deck.frontmatter).toMatchObject({ lang: 'ar', dir: 'rtl' });
  });

  test.each(['he', 'fa', 'ur', 'ar-EG', 'yi'])(
    '%s is right to left',
    async (to) => {
      const { model } = fakeModel((s) => s);
      const result = await runSkillOnSource(
        translate,
        '# Hi',
        { to },
        { model },
      );
      expect(result.deck.frontmatter.dir).toBe('rtl');
    },
  );

  test('returns a right-to-left deck to left-to-right for a left-to-right target', async () => {
    const { model } = fakeModel(german);
    const result = await runSkillOnSource(
      translate,
      '---\nlang: ar\ndir: rtl\n---\n\n# Hallo',
      { to: 'de' },
      { model },
    );
    expect(result.deck.frontmatter.dir).toBeUndefined();
    expect(result.deck.frontmatter.lang).toBe('de');
  });

  test('leaves a slide-level lang or dir override alone', async () => {
    const { model } = fakeModel(german);
    const source = '# Hi\n\n***\n\n---\nlang: ja\n---\n\n# こんにちは';
    const result = await runSkillOnSource(
      translate,
      source,
      { to: 'de' },
      { model },
    );
    expect(result.deck.slides[1]!.frontmatter).toEqual({ lang: 'ja' });
  });
});

describe('translate: a bad reply is caught, not written', () => {
  test('a lost marker leaves that run in the source language, and says so', async () => {
    const { model } = fakeModel((s) => s.replace(/⟦\d+⟧/g, ''));
    const result = await runSkillOnSource(
      translate,
      'Open [the docs](https://example.com) now.',
      { to: 'de' },
      { model },
    );
    expect(result.source).toContain('(https://example.com)');
    expect(result.source).toContain('Open [the docs]');
    expect(result.output.translated).toBe(0);
    expect(result.output.unresolved).toMatchObject([
      { slide: 0, reason: expect.stringMatching(/marker/) },
    ]);
  });

  test('a changed line count is rejected', async () => {
    const { model } = fakeModel((s) => s.replace('\n', ' '));
    const result = await runSkillOnSource(
      translate,
      'One\ntwo',
      { to: 'de' },
      { model },
    );
    expect(result.output.unresolved[0]!.reason).toMatch(/number of lines/);
    expect(result.source).toContain('One\ntwo');
  });

  test('asks again once for what came back unusable', async () => {
    let calls = 0;
    const requests: ModelRequest[] = [];
    const model = {
      async complete(request: ModelRequest) {
        requests.push(request);
        const { strings } = JSON.parse(request.prompt) as { strings: string[] };
        calls++;
        // First reply drops the marker; the retry keeps it.
        return JSON.stringify(
          strings.map((s) =>
            calls === 1 ? s.replace(/⟦\d+⟧/g, '') : `${s} (de)`,
          ),
        );
      },
    };
    const result = await runSkillOnSource(
      translate,
      'Open [the docs](https://example.com) now.',
      { to: 'de' },
      { model },
    );
    expect(requests).toHaveLength(2);
    expect(JSON.parse(requests[1]!.prompt).note).toMatch(/rejected/);
    expect(result.output.unresolved).toEqual([]);
    expect(result.source).toContain('(https://example.com)');
    expect(result.source).toContain('(de)');
  });

  test('a reply that is not a JSON array is retried and then reported', async () => {
    const model = { complete: async () => 'Sure! Here you go.' };
    const result = await runSkillOnSource(
      translate,
      '# Hi',
      { to: 'de' },
      { model },
    );
    expect(result.output.translated).toBe(0);
    expect(result.output.unresolved[0]!.reason).toMatch(/JSON array/);
    expect(result.source).toContain('# Hi');
  });

  test('accepts a reply wrapped in a code fence', async () => {
    const model = {
      complete: async () => '```json\n["Hallo"]\n```',
    };
    const result = await runSkillOnSource(
      translate,
      '# Hi',
      { to: 'de' },
      { model },
    );
    expect(result.source).toContain('# Hallo');
  });

  test('puts back a slide whose structure the translation changed', async () => {
    // Adds emphasis the source did not have: a valid reply, but a different slide.
    const { model } = fakeModel((s) => `**${s}**`);
    const result = await runSkillOnSource(
      translate,
      '# Keep me\n\n***\n\n## And me',
      { to: 'de' },
      { model },
    );
    expect(parse(result.source).slides.map((s) => s.source)).toEqual([
      '# Keep me',
      '## And me',
    ]);
    expect(result.output.translated).toBe(0);
    expect(result.output.unresolved.map((u) => u.text)).toEqual([
      '(the whole slide)',
      '(the whole slide)',
    ]);
  });

  test('leaves a run alone when a protected span crosses lines', async () => {
    const { model, requests } = fakeModel(german);
    const source = 'Energy is $a\n= b$ in words.';
    const result = await runSkillOnSource(
      translate,
      source,
      { to: 'de' },
      { model },
    );
    expect(requests).toEqual([]);
    expect(result.output.unresolved[0]!.reason).toMatch(/across lines/);
    expect(result.source).toContain('$a\n= b$');
  });

  test('does not mutate the deck it was given', async () => {
    const { model } = fakeModel(german);
    const deck = parse(DECK);
    const frontmatter = structuredClone(deck.frontmatter);
    await translate.run(deck, { to: 'de' }, { model });
    expect(deck.frontmatter).toEqual(frontmatter);
  });
});

describe('protecting what is not prose', () => {
  test('swaps code, math, link targets, attributes and urls for markers', () => {
    const p = protect(
      'Use `a b` and $x$ at [site](https://e.com/x "T") {.big} <b>hi</b> https://z.org/p',
    );
    // Numbered in the order the kinds are protected, not left to right.
    expect(p.text).toBe('Use ⟦1⟧ and ⟦2⟧ at [site](⟦4⟧ "T") ⟦3⟧ ⟦5⟧hi⟦6⟧ ⟦7⟧');
    expect(p.slots).toEqual([
      '`a b`',
      '$x$',
      '{.big}',
      'https://e.com/x',
      '<b>',
      '</b>',
      'https://z.org/p',
    ]);
  });

  test('currency is not math', () => {
    expect(protect('It costs $5 or $10.').text).toBe('It costs $5 or $10.');
  });

  test('a reference link keeps its label', () => {
    expect(protect('See [the docs][ref].').text).toBe('See [the docs][⟦1⟧].');
  });

  test('text with only markers has nothing to translate', () => {
    expect(hasProse(protect('$$x$$').text)).toBe(false);
    expect(hasProse(protect('![](a.png)').text)).toBe(false);
    expect(hasProse(protect('Hello').text)).toBe(true);
    expect(hasProse('12 + 3')).toBe(false);
  });

  test('restore puts the originals back and lets the words move', () => {
    const p = protect('See `x` and [y](u).');
    expect(restore(p, 'Und [y](⟦2⟧) siehe ⟦1⟧.')).toEqual({
      ok: true,
      text: 'Und [y](u) siehe `x`.',
    });
  });

  test('restore rejects a repeated or invented marker', () => {
    const p = protect('See `x`.');
    expect(restore(p, '⟦1⟧ ⟦1⟧').ok).toBe(false);
    expect(restore(p, '⟦1⟧ ⟦2⟧').ok).toBe(false);
    expect(restore(p, 'none').ok).toBe(false);
  });
});
