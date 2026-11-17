import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from '../src/parse.js';
import { serialize } from '../src/serialize.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const fixturesDir = join(root, 'packages/contract/fixtures');
const showcase = join(root, 'examples/showcase-deck/deck.md');

/**
 * Fixtures whose `input.md` is not already in serializer-normal form, with the
 * accepted normalization for each. Empty by default: add an entry only with a
 * reason (issue #350).
 */
const ACCEPTED_NORMALIZATIONS: Record<string, string> = {};

const fixtures = existsSync(fixturesDir)
  ? readdirSync(fixturesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .filter((name) => existsSync(join(fixturesDir, name, 'input.md')))
  : [];

describe('open-then-save is byte-identical (#350)', () => {
  test.skipIf(!existsSync(showcase))('the showcase deck', () => {
    const text = readFileSync(showcase, 'utf8');
    expect(serialize(parse(text))).toBe(text);
  });

  describe('contract fixtures', () => {
    for (const name of fixtures) {
      const run = name in ACCEPTED_NORMALIZATIONS ? test.fails : test;
      run(name, () => {
        const text = readFileSync(join(fixturesDir, name, 'input.md'), 'utf8');
        expect(serialize(parse(text))).toBe(text);
      });
    }
  });

  test('edited frontmatter is re-serialized, untouched frontmatter keeps its text', () => {
    const deck = parse(
      `---\ntitle: "Quoted"\n---\n\n---\nclass: "a"\n---\n\n# One\n`,
    );
    (deck.slides[0]!.frontmatter as Record<string, unknown>).class = 'b';
    expect(serialize(deck)).toBe(
      `---\ntitle: "Quoted"\n---\n\n---\nclass: b\n---\n\n# One\n`,
    );
  });

  test('serializing is idempotent', () => {
    const text = readFileSync(showcase, 'utf8');
    const once = serialize(parse(text));
    expect(serialize(parse(once))).toBe(once);
  });
});
