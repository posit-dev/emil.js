/**
 * Node-only loader for the conformance fixtures. Reads the fixture directories
 * shipped in this package so renderers can drive them without a publish step.
 * This entry point uses the file system and is not for browser consumers.
 */
import { readdirSync, readFileSync } from 'node:fs';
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
}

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
  return {
    name,
    input: read('input.md'),
    expected,
    schemaResults: JSON.parse(read('schema-results.json')) as SchemaResults,
    a11y: JSON.parse(read('a11y.json')) as A11yExpectations,
  };
}

/** Load every fixture. */
export function loadFixtures(): Fixture[] {
  return listFixtures().map(loadFixture);
}
