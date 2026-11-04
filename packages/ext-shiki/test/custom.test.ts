import { describe, expect, test } from 'vitest';
import { createEmbeddedHighlighter } from '../src/embedded.js';
import { createShikiHighlighter, type ShikiGrammar } from '../src/index.js';

// A tiny TextMate grammar, the JSON shape VS Code extensions ship.
const frob: ShikiGrammar = {
  name: 'frob',
  scopeName: 'source.frob',
  patterns: [
    { name: 'keyword.control.frob', match: '\\b(frobnicate|the)\\b' },
    { name: 'comment.line.frob', match: '#.*$' },
  ],
};

const code = 'frobnicate the widget # note';

describe.each([
  ['full', async (o = {}) => createShikiHighlighter(o)],
  ['embedded', async (o = {}) => createEmbeddedHighlighter(o)],
])("%s entry: a deck's own grammar", (_name, create) => {
  test("highlights a fence in the grammar's language", async () => {
    const h = await create({ grammars: [frob], langs: ['frob'] });
    const html = h.highlightCode(code, 'frob');
    expect(html).toContain('<pre class="shiki');
    expect(html).toMatch(
      /<span style="--shiki-light:#[0-9A-F]{6};--shiki-dark:#[0-9A-F]{6}">frobnicate<\/span>/i,
    );
    expect(h.unavailable).toEqual([]);
  });

  test('answers to the aliases the grammar declares', async () => {
    const h = await create({
      grammars: [{ ...frob, aliases: ['fb'] }],
      langs: ['fb'],
    });
    expect(h.highlightCode(code, 'fb')).toContain('shiki');
  });

  test('without the grammar the language is unavailable', async () => {
    const h = await create({ langs: ['frob'] });
    expect(h.highlightCode(code, 'frob')).toBeUndefined();
    expect(h.unavailable).toEqual(['frob']);
  });

  test('an alias maps a fence name onto a loaded language', async () => {
    const h = await create({
      grammars: [frob],
      aliases: { rscript: 'r', Frobscript: 'frob' },
      langs: ['rscript', 'frobscript'],
    });
    expect(h.highlightCode('x <- 1', 'rscript')).toContain('shiki');
    expect(h.highlightCode(code, 'FROBSCRIPT')).toContain('shiki');
    expect(h.unavailable).toEqual([]);
    expect(h.brokenAliases).toEqual([]);
  });

  test('an alias whose target is not loaded is reported and ignored', async () => {
    const h = await create({
      aliases: { zz: 'nosuchlang' },
      langs: ['zz'],
    });
    expect(h.highlightCode('x', 'zz')).toBeUndefined();
    expect(h.brokenAliases).toEqual(['zz -> nosuchlang']);
    expect(h.unavailable).toEqual(['zz']);
  });
});
