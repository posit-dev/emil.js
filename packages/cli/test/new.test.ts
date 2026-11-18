import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { parse } from '@emiljs/core';
import { TOKEN_DEFS, TOKENS } from '@emiljs/themes';
import { lintTheme } from '@emiljs/themes/lint';
import { build } from '../src/commands/build.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import {
  newDeck,
  newExtension,
  newTheme,
  ScaffoldError,
  themeSource,
} from '../src/commands/new.js';
import { formatInspect, loadReport } from '../src/commands/extensions.js';
import { loadExtensions } from '../src/extensions.js';

const built =
  existsSync(baseCssPath()) &&
  existsSync(runtimeBundlePath()) &&
  existsSync(
    fileURLToPath(import.meta.resolve('@emiljs/themes/themes/default.css')),
  );

const tmp = () => mkdtempSync(join(tmpdir(), 'emiljs-new-'));

describe('new deck', () => {
  test('writes deck.md and assets/', () => {
    const dir = join(tmp(), 'my-talk');
    const written = newDeck(dir);
    expect(written).toContain(join(dir, 'deck.md'));
    expect(existsSync(join(dir, 'assets'))).toBe(true);
    const source = readFileSync(join(dir, 'deck.md'), 'utf8');
    expect(parse(source).frontmatter).toMatchObject({ title: 'my-talk' });
  });

  // build() needs the dist of core, the runtime and the themes (post-build only).
  test.skipIf(!built)('the new deck builds', () => {
    const dir = join(tmp(), 'my-talk');
    newDeck(dir);
    const out = build(join(dir, 'deck.md'), { out: join(dir, 'dist') });
    expect(existsSync(out)).toBe(true);
  });

  test('refuses to overwrite an existing deck', () => {
    const dir = tmp();
    newDeck(dir);
    expect(() => newDeck(dir)).toThrow(/already exists/);
  });
});

describe('new theme', () => {
  test('writes <name>.css that only assigns registered tokens', () => {
    const dir = tmp();
    const [file] = newTheme('brand', { dir });
    expect(file).toBe(join(dir, 'brand.css'));
    const css = readFileSync(file!, 'utf8');
    const assigned = [...css.matchAll(/^\s*--emiljs-([a-z0-9-]+):/gm)].map(
      (m) => m[1]!,
    );
    expect(assigned.length).toBeGreaterThan(0);
    for (const stem of assigned) expect(TOKENS).toContain(stem);
  });

  test('lists every token, active or commented out', () => {
    const css = themeSource('brand');
    for (const stem of TOKENS) expect(css).toContain(`--emiljs-${stem}:`);
  });

  // A stable token is assigned for real, so promoting one in the registry
  // without a starter value would write `initial` into every new theme and
  // break whatever reads it.
  test('every stable token is assigned a real starter value, never `initial`', () => {
    const css = themeSource('brand');
    for (const def of TOKEN_DEFS.filter((t) => t.tier === 'stable')) {
      expect(css).toMatch(new RegExp(`^ {2}--emiljs-${def.name}: `, 'm'));
      expect(css).not.toMatch(
        new RegExp(`^ {2}--emiljs-${def.name}: initial;`, 'm'),
      );
    }
  });

  // The scaffold is the first theme a new author sees, so it should pass the
  // theme lint without a note: it re-points `muted` under high contrast. The
  // shared base layers are not loaded here, so `color-scheme` (which the default
  // theme sets) is left out of the check.
  test('the scaffold passes the theme lint with no findings', () => {
    const findings = lintTheme(themeSource('brand'), {
      skip: ['missing-color-scheme'],
    });
    expect(findings).toEqual([]);
  });

  test('rejects bad and bundled names, and existing files', () => {
    const dir = tmp();
    expect(() => newTheme('Bad Name', { dir })).toThrow(/Invalid theme name/);
    expect(() => newTheme('dark', { dir })).toThrow(/bundled/);
    newTheme('brand', { dir });
    expect(() => newTheme('brand', { dir })).toThrow(/already exists/);
  });
});

describe('new extension', () => {
  test('writes a folder extension that a deck can load', async () => {
    const dir = tmp();
    const written = newExtension('my-note', { dir });
    const root = join(dir, 'my-note');
    expect(written).toContain(join(root, 'index.js'));
    const report = await loadReport(join(root, 'deck.md'));
    const ext = report.extensions.find((e) => e.name === 'my-note');
    expect(ext).toBeDefined();
    const text = formatInspect(report).join('\n');
    expect(text).toMatch(/classes: +my-note/);
    expect(text).toMatch(/layouts: +My Note/);
    expect(text).toMatch(/css: +\d+ B/);
  });

  test('refuses built-in names and a file in the way', () => {
    const dir = tmp();
    for (const name of ['katex', 'shiki', 'graphviz']) {
      expect(() => newExtension(name, { dir })).toThrow(/built-in/);
    }
    writeFileSync(join(dir, 'taken'), '');
    expect(() => newExtension('taken', { dir })).toThrow(/not overwriting/);
  });

  // The scaffolded deck loads cleanly, builds, and the class lands on the text.
  test.skipIf(!built)(
    'the scaffolded deck builds with the class applied and no warning',
    async () => {
      const dir = tmp();
      newExtension('my-note', { dir });
      const root = join(dir, 'my-note');
      const deck = join(root, 'deck.md');
      const { registry } = await loadExtensions({
        entries: ['./'],
        deckDir: root,
        frontmatter: {},
      });
      expect(registry.warnings).toEqual([]);
      const out = build(deck, {
        out: join(root, 'dist'),
        extensions: registry,
      });
      expect(readFileSync(out, 'utf8')).toMatch(/class="[^"]*my-note[^"]*"/);
      const css = readdirSync(dirname(out))
        .filter((f) => f.endsWith('.css'))
        .map((f) => readFileSync(join(dirname(out), f), 'utf8'))
        .join('\n');
      expect(css).toContain('@layer emiljs-ext.my-note');
    },
  );

  test('refuses a bad name and a non-empty target', () => {
    const dir = tmp();
    expect(() => newExtension('Bad Name', { dir })).toThrow(ScaffoldError);
    newExtension('ok', { dir });
    expect(() => newExtension('ok', { dir })).toThrow(/not overwriting/);
  });
});
