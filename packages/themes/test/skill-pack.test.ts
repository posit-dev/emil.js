import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { renderThemeVocabulary } from './skill-vocabulary.js';

/**
 * The agent skill pack (`skills/emiljs`, issue #435) must not drift from the
 * source of truth. The vocabulary reference is generated; the frontmatter
 * reference is hand-written but must name every schema key.
 */

const root = fileURLToPath(new URL('../../../', import.meta.url));
const pack = `${root}skills/emiljs/`;
const read = (p: string): string => readFileSync(p, 'utf8');

describe('skill pack', () => {
  test('theme-vocabulary.md matches the registry (UPDATE_SKILL_PACK=1 regenerates)', () => {
    const file = `${pack}references/theme-vocabulary.md`;
    const fresh = `${renderThemeVocabulary()}\n`;
    if (process.env.UPDATE_SKILL_PACK === '1') writeFileSync(file, fresh);
    expect(read(file)).toBe(fresh);
  });

  test('core-frontmatter.md names every document and slide schema key', () => {
    const doc = read(`${pack}references/core-frontmatter.md`);
    for (const schema of ['document', 'slide']) {
      const json = JSON.parse(
        read(`${root}packages/contract/schemas/${schema}.schema.json`),
      ) as { properties: Record<string, unknown> };
      for (const key of Object.keys(json.properties)) {
        expect(doc, `${schema} key "${key}"`).toContain(`\`${key}\``);
      }
    }
  });

  test('SKILL.md has name and description frontmatter', () => {
    const skill = read(`${pack}SKILL.md`);
    expect(skill).toMatch(/^---\nname: emiljs\ndescription: .+\n---\n/);
  });

  test('every relative link in the pack resolves', () => {
    const files = [
      `${pack}SKILL.md`,
      ...readdirSync(`${pack}references`).map((f) => `${pack}references/${f}`),
    ];
    for (const file of files) {
      const dir = file.slice(0, file.lastIndexOf('/') + 1);
      for (const m of read(file).matchAll(
        /\]\(((?:references\/)?[\w-]+\.md)\)/g,
      )) {
        expect(existsSync(`${dir}${m[1]}`), `${file} -> ${m[1]}`).toBe(true);
      }
    }
  });
});
