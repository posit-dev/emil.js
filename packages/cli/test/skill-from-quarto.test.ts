import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@emiljs/core';
import { describe, expect, test } from 'vitest';
import { build } from '../src/commands/build.js';
import { loadHighlighter } from '../src/highlight.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';

/**
 * The `emiljs-from-quarto` agent skill pack (issue #500). The prose is hand
 * written, so this guards what can be checked: frontmatter and links, that the
 * todo kinds the references mention are defined once, and that every worked
 * `after.md` is a clean emil.js deck with the slide count the skill promises.
 */

const root = fileURLToPath(new URL('../../../', import.meta.url));
const pack = `${root}skills/emiljs-from-quarto/`;
const read = (p: string): string => readFileSync(p, 'utf8');

const referenceFiles = readdirSync(`${pack}references`).map(
  (f) => `${pack}references/${f}`,
);
const packFiles = [`${pack}SKILL.md`, ...referenceFiles];

/** Slides each example converts to (title slide included, hidden ones too). */
const EXAMPLES: Record<string, number> = { basics: 4, workshop: 11 };

const exampleAfter = Object.keys(EXAMPLES).map(
  (n) => `${pack}examples/${n}/after.md`,
);

/** The todo kinds, one table row each in convert-unsupported.md. */
const defined = new Set(
  [
    ...read(`${pack}references/convert-unsupported.md`).matchAll(
      /^\| `([A-Z]+(?:_[A-Z]+)*)` \|/gm,
    ),
  ].map((m) => m[1]),
);

/** Quarto-only syntax the skill tells the agent to remove (see convert-workflow). */
const LEFTOVER =
  /^\. \. \.|\.incremental|\.nonincremental|\{[^}]*(background-|visibility=|auto-animate|transition=)|\.absolute|\.r-(stack|hstack|vstack|stretch|fit-text)/m;

/** Drop fenced code and HTML comments, where Quarto syntax may legitimately appear. */
function prose(md: string): string {
  return md.replace(/^```[\s\S]*?^```/gm, '').replace(/<!--[\s\S]*?-->/g, '');
}

describe('emiljs-from-quarto skill pack', () => {
  test('SKILL.md has name and description frontmatter', () => {
    expect(read(`${pack}SKILL.md`)).toMatch(
      /^---\nname: emiljs-from-quarto\ndescription: .+\n---\n/,
    );
  });

  test('every relative markdown link in the pack resolves', () => {
    for (const file of packFiles) {
      for (const m of read(file).matchAll(
        /\]\(((?:\.\.?\/)*[\w./-]+\.md)\)/g,
      )) {
        const target = resolve(dirname(file), m[1]!);
        expect(existsSync(target), `${file} -> ${m[1]}`).toBe(true);
      }
    }
  });

  test('every todo kind the pack mentions is defined in convert-unsupported.md', () => {
    expect(defined.size).toBeGreaterThan(5);
    for (const file of [...packFiles, ...exampleAfter]) {
      for (const m of read(file).matchAll(/\b([A-Z]+(?:_[A-Z]+)+)\b/g)) {
        expect(defined.has(m[1]), `${file}: ${m[1]}`).toBe(true);
      }
    }
  });

  describe.each(Object.keys(EXAMPLES))('example %s', (name) => {
    const dir = `${pack}examples/${name}/`;
    const after = read(`${dir}after.md`);

    test('has a revealjs before.qmd', () => {
      expect(read(`${dir}before.qmd`)).toMatch(/revealjs/);
    });

    test('parses as an emil.js deck with the promised slide count', () => {
      expect(parse(after).slides.length).toBe(EXAMPLES[name]);
    });

    test('has no Quarto-only syntax left outside code and comments', () => {
      expect(prose(after)).not.toMatch(LEFTOVER);
    });

    test('every todo marker is on its own line and names a defined kind', () => {
      const all = after.match(/TODO\(convert\)/g) ?? [];
      const wellFormed = [
        ...after.matchAll(
          /^<!-- TODO\(convert\): ([A-Z]+(?:_[A-Z]+)*) .+ -->$/gm,
        ),
      ];
      expect(wellFormed.length).toBe(all.length);
      for (const m of wellFormed) expect(defined.has(m[1]), m[1]).toBe(true);
    });
  });
});

// build() copies core's base.css and the runtime bundle from their dist, which
// exist only after `pnpm -r build`; the gates job runs this, the pre-build unit
// stage skips it.
const ready = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

describe.skipIf(!ready)('emiljs-from-quarto examples build', () => {
  test.each(Object.entries(EXAMPLES))(
    '%s builds with no warnings and the promised slide count',
    async (name, slides) => {
      const input = `${pack}examples/${name}/after.md`;
      const source = read(input);
      const highlighter = await loadHighlighter(
        parse(source).frontmatter,
        source,
        dirname(input),
      );
      const warnings: string[] = [];
      const out = join(mkdtempSync(join(tmpdir(), 'emiljs-quarto-')), 'dist');
      const html = read(
        build(input, {
          out,
          highlighter,
          onWarning: (w) => warnings.push(`${w.code}: ${w.message}`),
        }),
      );
      expect(warnings).toEqual([]);
      expect(html.match(/<section class="slide/g)?.length).toBe(slides);
    },
  );
});
