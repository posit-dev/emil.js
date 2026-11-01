/**
 * Node-only loader for the conformance fixtures. Reads the fixture directories
 * shipped in this package so renderers can drive them without a publish step.
 * This entry point uses the file system and is not for browser consumers.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Mode } from './types.js';

const FIXTURES_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'fixtures',
);

export interface SchemaResults {
  document: { valid: boolean };
  slides: { valid: boolean }[];
}

export interface A11yExpectations {
  axe: 'pass' | 'fail';
  requiredRegions: boolean;
}

export interface Fixture {
  name: string;
  input: string;
  expected: Record<Mode, string>;
  schemaResults: SchemaResults;
  a11y: A11yExpectations;
  /**
   * Present when the fixture only renders as expected with extensions the
   * renderer must supply (`requires.json`). A renderer that cannot supply them
   * skips the fixture.
   */
  requires?: { extensions: string[] };
}

/**
 * The extension behind the `56-extension-fence` fixture, as a plain object so
 * the contract package needs no dependency on `@emiljs/extension`. It claims the
 * `shout` fence and writes markup in its own namespace (SPEC A46).
 */
export const fixtureExtension = {
  name: 'fixture-shout',
  apiVersion: 1,
  build: {
    fences: {
      shout: (code: string) =>
        `<p class="ext-fixture-shout" data-ext-fixture-shout="loud">${code
          .trim()
          .toUpperCase()
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')}</p>`,
    },
  },
};

const MODES: Mode[] = ['scroll', 'deck', 'print'];

/** Fixture directory names, sorted (e.g. `01-single-slide`). */
export function listFixtures(): string[] {
  return readdirSync(FIXTURES_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

/** Load a single fixture by directory name. */
export function loadFixture(name: string): Fixture {
  const dir = join(FIXTURES_DIR, name);
  const read = (file: string) => readFileSync(join(dir, file), 'utf8');
  const expected = Object.fromEntries(
    MODES.map((mode) => [mode, read(`expected.${mode}.html`)]),
  ) as Record<Mode, string>;
  const fixture: Fixture = {
    name,
    input: read('input.md'),
    expected,
    schemaResults: JSON.parse(read('schema-results.json')) as SchemaResults,
    a11y: JSON.parse(read('a11y.json')) as A11yExpectations,
  };
  if (existsSync(join(dir, 'requires.json'))) {
    fixture.requires = JSON.parse(read('requires.json')) as {
      extensions: string[];
    };
  }
  return fixture;
}

/** Load every fixture. */
export function loadFixtures(): Fixture[] {
  return listFixtures().map(loadFixture);
}
