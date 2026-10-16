/**
 * Issue #350: opening a deck and saving it with no edits should not rewrite
 * the file. Saving runs `parse` then `serialize`, so any deck whose source is
 * not already in `serialize`'s canonical form is reformatted by the first save.
 *
 * Measured against the decks the repo ships, the known differences are YAML
 * style in frontmatter: `serialize` drops quotes the YAML does not need
 * (`footer: "emil.js showcase"` becomes `footer: emil.js showcase`) and
 * writes flow sequences as block sequences (`theme: [dark, x.css]`). Slide
 * bodies and separators are preserved. This suite pins three facts: a second
 * save never changes anything, a first save never changes what the deck
 * means, and it only ever reformats frontmatter.
 *
 * The editor's dirty tracking compares against `serialize(deck)`, not the raw
 * file text, so an unedited deck is never written regardless. This test is
 * about what happens once the user does make an edit and save.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseDeck, serialize } from '@emiljs/core';
import type { Deck } from '@emiljs/core';
import { describe, expect, test } from 'vitest';

const REPO_ROOT = join(import.meta.dirname, '../../../..');

function readText(...segments: string[]): string {
  return readFileSync(join(REPO_ROOT, ...segments), 'utf8');
}

/**
 * `parse`, minus each slide's `line`: that is where the slide sits in the file,
 * not what the deck says, and it moves when frontmatter is reformatted.
 */
const parse = (source: string): Deck => {
  const deck = parseDeck(source);
  return {
    ...deck,
    slides: deck.slides.map(({ line: _line, ...slide }) => slide),
  };
};

const roundTrip = (source: string): string => serialize(parseDeck(source));

/** Drop every `---` fenced frontmatter block (document and per-slide), leaving slide bodies and separators. */
const withoutFrontmatter = (source: string): string =>
  source.replace(/^---\n[\s\S]*?\n---\n/gm, '');

function shippedDecks(): { name: string; source: string }[] {
  const decks = [
    {
      name: 'showcase-deck/deck.md',
      source: readText('examples/showcase-deck/deck.md'),
    },
  ];
  for (const name of readdirSync(join(REPO_ROOT, 'examples/reference-deck'))) {
    if (name.endsWith('.md') && name !== 'README.md') {
      decks.push({
        name: `reference-deck/${name}`,
        source: readText('examples/reference-deck', name),
      });
    }
  }
  const fixturesDir = join(REPO_ROOT, 'packages/contract/fixtures');
  for (const name of readdirSync(fixturesDir)) {
    try {
      decks.push({
        name: `fixtures/${name}`,
        source: readFileSync(join(fixturesDir, name, 'input.md'), 'utf8'),
      });
    } catch {
      // Not a fixture directory (e.g. README.md).
    }
  }
  return decks;
}

describe('open-then-save with no edits', () => {
  test('serialize(parse(x)) is a fixed point: a second save never changes anything', () => {
    for (const { name, source } of shippedDecks()) {
      const once = roundTrip(source);
      expect(roundTrip(once), name).toBe(once);
    }
  });

  test('a first save never changes the deck the file describes', () => {
    for (const { name, source } of shippedDecks()) {
      expect(parse(roundTrip(source)), name).toEqual(parse(source));
    }
  });

  test('a first save only reformats frontmatter, never slide bodies', () => {
    for (const { name, source } of shippedDecks()) {
      expect(withoutFrontmatter(roundTrip(source)), name).toBe(
        withoutFrontmatter(source),
      );
    }
  });

  // Tracked in #350: make `serialize` preserve the author's original scalar
  // quoting (or accept the normalization explicitly) so this can be enabled.
  test.todo('every shipped deck round-trips byte-identically (#350)');
});
