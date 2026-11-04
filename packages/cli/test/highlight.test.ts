import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parse } from '@emiljs/core';
import type { ExtensionEntry } from '@emiljs/extension';
import { describe, expect, test } from 'vitest';
import { build } from '../src/commands/build.js';
import {
  loadHighlighter,
  readHighlightSetup,
  shikiThemesFor,
  type HighlightKeys,
  type Highlighter,
} from '../src/highlight.js';
import { loadEmbeddedHighlighter } from '../src/embedded/highlight.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';

const FENCE = '```js\nconst x = 1;\n```\n\n```python\nx = 1\n```\n';

/** The deck frontmatter that configures the built-in shiki extension. */
const shiki = (
  entry: { enabled?: boolean; options?: Record<string, unknown> } = {},
): { extensions: ExtensionEntry[] } => ({
  extensions: [{ name: 'shiki', ...entry }],
});

/** The highlighter's hook and stylesheet, which now live on its extension. */
const code = (h: Highlighter | undefined, text: string, lang: string) =>
  h?.extension.build?.highlightCode?.(text, lang, {
    options: {},
    mode: 'trusted',
    frontmatter: {},
    warn: () => {},
  });

describe('loadHighlighter', () => {
  test('on by default when the deck has a fence with a language', async () => {
    const h = await loadHighlighter({}, FENCE, '.');
    expect(code(h, 'const x = 1;', 'js')).toContain('github-light');
  });

  test('none when the shiki entry is disabled, or a deck with no fenced code', async () => {
    expect(
      await loadHighlighter(shiki({ enabled: false }), FENCE, '.'),
    ).toBeUndefined();
    expect(await loadHighlighter({}, '# Hi\n\nText\n', '.')).toBeUndefined();
    expect(
      await loadHighlighter({}, '```\nno language\n```\n', '.'),
    ).toBeUndefined();
  });

  test('the default renders both palettes whatever the deck theme; the style option pins one', async () => {
    // A dark deck needs no different default: the slide's color-scheme picks.
    const dark = await loadHighlighter({ theme: 'dark' }, FENCE, '.');
    expect(code(dark, 'const x = 1;', 'js')).toContain(
      'shiki-themes github-light github-dark',
    );
    const own = await loadHighlighter(
      { theme: 'dark', ...shiki({ options: { style: 'github-light' } }) },
      FENCE,
      '.',
    );
    const pinned = code(own, 'const x = 1;', 'js');
    expect(pinned).toContain('class="shiki github-light"');
    expect(pinned).not.toContain('--shiki-');
  });

  test('the themes option picks the light and dark pair', async () => {
    const h = await loadHighlighter(
      shiki({ options: { themes: { light: 'vitesse-light', dark: 'nord' } } }),
      FENCE,
      '.',
    );
    expect(code(h, 'const x = 1;', 'js')).toContain(
      'shiki-themes vitesse-light nord',
    );
  });

  test('unavailable languages are only reported when the shiki entry has `enabled: true`', async () => {
    const src = '```zzz\nx\n```\n';
    expect((await loadHighlighter({}, src, '.'))?.unavailable).toEqual([]);
    expect(
      (await loadHighlighter(shiki({ enabled: true }), src, '.'))?.unavailable,
    ).toEqual(['zzz']);
  });

  test('shiki loads the languages the deck uses and honors the style option', async () => {
    const h = await loadHighlighter(
      shiki({ enabled: true, options: { style: 'github-dark' } }),
      FENCE,
      '.',
    );
    expect(code(h, 'const x = 1;', 'js')).toContain('github-dark');
    expect(code(h, 'x = 1', 'python')).toContain('shiki');
    // Not used by the deck, so not loaded: falls back to plain rendering.
    expect(code(h, 'fn main() {}', 'rust')).toBeUndefined();
    expect(h?.extension.css).toContain('pre.shiki');
  });
});

const FROB = JSON.stringify({
  name: 'frob',
  scopeName: 'source.frob',
  patterns: [{ name: 'keyword.control.frob', match: '\\b(frobnicate|the)\\b' }],
});

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'emiljs-grammars-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

describe('readHighlightSetup', () => {
  test('reads grammars relative to the deck, as a path or an object', () => {
    const dir = folder({
      'grammars/frob.json': FROB,
      'other.json': FROB,
    });
    const { grammars, warnings } = readHighlightSetup(
      shiki({
        options: {
          langs: [
            'grammars/frob.json',
            { path: 'other.json', name: 'frob2', aliases: ['fb'] },
          ],
        },
      }),
      dir,
    );
    expect(warnings).toEqual([]);
    expect(grammars.map((g) => g.name)).toEqual(['frob', 'frob2']);
    expect(grammars[1]!.aliases).toEqual(['fb']);
  });

  test('a missing, invalid or incomplete grammar is a warning, not a failure', () => {
    const dir = folder({
      'bad.json': '{ not json',
      'nameless.json': JSON.stringify({ patterns: [] }),
      'ok.json': FROB,
    });
    const { grammars, warnings } = readHighlightSetup(
      shiki({
        options: {
          langs: ['nope.json', 'bad.json', 'nameless.json', 'ok.json'],
        },
      }),
      dir,
    );
    expect(grammars.map((g) => g.name)).toEqual(['frob']);
    expect(warnings.map((w) => w.code)).toEqual([
      'HIGHLIGHT_GRAMMAR_INVALID',
      'HIGHLIGHT_GRAMMAR_INVALID',
      'HIGHLIGHT_GRAMMAR_INVALID',
    ]);
    expect(warnings[0]!.message).toContain('no such file');
    expect(warnings[1]!.message).toContain('not valid JSON');
    expect(warnings[2]!.message).toContain('`name` and `scopeName`');
  });
});

const HOUSE = JSON.stringify({
  name: 'house',
  type: 'dark',
  colors: { 'editor.background': '#102030', 'editor.foreground': '#eeeeee' },
  tokenColors: [
    { scope: ['keyword', 'storage'], settings: { foreground: '#ff00aa' } },
  ],
});

describe('the themes option', () => {
  test('a side that is a file is read; a bare name is left to the highlighter', () => {
    const dir = folder({ 'themes/house.json': HOUSE });
    const fm = shiki({
      options: { themes: { light: 'github-light', dark: 'themes/house.json' } },
    });
    const setup = readHighlightSetup(fm, dir);
    expect(setup.themes?.dark?.name).toBe('house');
    expect(setup.themes?.light).toBeUndefined();
    expect(setup.warnings).toEqual([]);
    expect(shikiThemesFor(fm)).toEqual({
      light: 'github-light',
      dark: undefined,
    });
    // No `themes` at all means nothing to read or name.
    expect(
      readHighlightSetup(shiki({ options: {} }), dir).themes,
    ).toBeUndefined();
    expect(shikiThemesFor(shiki({ options: {} }))).toBeUndefined();
  });

  test('a bad theme file warns against the side it came from', () => {
    const dir = folder({});
    const { themes, warnings } = readHighlightSetup(
      shiki({ options: { themes: { dark: 'nope.json' } } }),
      dir,
    );
    expect(themes).toBeUndefined();
    expect(warnings.map((w) => w.code)).toEqual(['HIGHLIGHT_THEME_INVALID']);
    expect(warnings[0]!.message).toContain('`themes.dark`');
  });

  test.each([
    [
      'loadHighlighter',
      (fm: HighlightKeys, src: string, dir: string) =>
        loadHighlighter(fm, src, dir),
    ],
    [
      'loadEmbeddedHighlighter',
      async (fm: HighlightKeys, src: string, dir: string) =>
        loadEmbeddedHighlighter(fm, src, dir),
    ],
  ])('%s renders a deck theme file next to a bundled one', async (_n, load) => {
    const dir = folder({ 'house.json': HOUSE });
    const h = await load(
      shiki({ options: { themes: { dark: 'house.json' } } }),
      FENCE,
      dir,
    );
    const html = code(h, 'const x = 1;', 'js') ?? '';
    expect(html).toContain('shiki-themes github-light house');
    expect(html).toContain('--shiki-dark-bg:#102030');
    expect(h?.warnings).toEqual([]);
  });
});

describe('the style option as a theme file', () => {
  test('a path or .json suffix is a file; a bare name is not', () => {
    const dir = folder({ 'themes/house.json': HOUSE, 'house.json': HOUSE });
    expect(
      readHighlightSetup(
        shiki({ options: { style: 'themes/house.json' } }),
        dir,
      ).theme?.name,
    ).toBe('house');
    expect(
      readHighlightSetup(shiki({ options: { style: 'house.json' } }), dir).theme
        ?.name,
    ).toBe('house');
    expect(
      readHighlightSetup(shiki({ options: { style: 'github-dark' } }), dir)
        .theme,
    ).toBeUndefined();
  });

  test('a file without a name takes its file name', () => {
    const dir = folder({
      'mine.json': JSON.stringify({ tokenColors: [] }),
    });
    expect(
      readHighlightSetup(shiki({ options: { style: 'mine.json' } }), dir).theme
        ?.name,
    ).toBe('mine');
  });

  test('a missing or invalid file is a warning, not a failure', () => {
    const dir = folder({
      'bad.json': '{ not json',
      'odd.json': JSON.stringify({ name: 'odd' }),
    });
    for (const [path, reason] of [
      ['nope.json', 'no such file'],
      ['bad.json', 'not valid JSON'],
      ['odd.json', '`tokenColors` or `colors`'],
    ] as const) {
      const { theme, warnings } = readHighlightSetup(
        shiki({ options: { style: path } }),
        dir,
      );
      expect(theme).toBeUndefined();
      expect(warnings.map((w) => w.code)).toEqual(['HIGHLIGHT_THEME_INVALID']);
      expect(warnings[0]!.message).toContain(reason);
    }
  });

  test.each([
    [
      'loadHighlighter',
      (fm: HighlightKeys, src: string, dir: string) =>
        loadHighlighter(fm, src, dir),
    ],
    [
      'loadEmbeddedHighlighter',
      async (fm: HighlightKeys, src: string, dir: string) =>
        loadEmbeddedHighlighter(fm, src, dir),
    ],
  ])('%s highlights with the deck theme, or falls back', async (_n, load) => {
    const dir = folder({ 'house.json': HOUSE });
    const own = await load(
      shiki({ options: { style: 'house.json' } }),
      FENCE,
      dir,
    );
    const html = code(own, 'const x = 1;', 'js') ?? '';
    expect(html).toContain('house');
    expect(html).toContain('#102030');
    expect(html).toContain('#FF00AA');
    expect(own?.warnings).toEqual([]);

    const broken = await load(
      shiki({ options: { style: 'nope.json' } }),
      FENCE,
      dir,
    );
    expect(code(broken, 'const x = 1;', 'js')).toContain('github-light');
    expect(broken?.warnings?.map((w) => w.code)).toEqual([
      'HIGHLIGHT_THEME_INVALID',
    ]);
  });
});

describe.each([
  [
    'loadHighlighter',
    (fm: HighlightKeys, src: string, dir: string) =>
      loadHighlighter(fm, src, dir),
  ],
  [
    'loadEmbeddedHighlighter',
    async (fm: HighlightKeys, src: string, dir: string) =>
      loadEmbeddedHighlighter(fm, src, dir),
  ],
])("%s with the deck's own languages", (_name, load) => {
  const fm: HighlightKeys = shiki({
    enabled: true,
    options: {
      langs: ['frob.json'],
      aliases: { rscript: 'r', broken: 'nosuchlang' },
    },
  });
  const src =
    '```frob\nfrobnicate the widget\n```\n\n```rscript\nx <- 1\n```\n';

  test('highlights the grammar and the alias, and reports a broken alias', async () => {
    const h = await load(fm, src, folder({ 'frob.json': FROB }));
    expect(code(h, 'frobnicate', 'frob')).toContain('<pre class="shiki');
    expect(code(h, 'x <- 1', 'rscript')).toContain('<pre class="shiki');
    expect(h?.unavailable).toEqual([]);
    expect(h?.warnings?.map((w) => w.code)).toEqual([
      'HIGHLIGHT_ALIAS_UNAVAILABLE',
    ]);
    expect(h?.warnings?.[0]?.message).toContain('broken -> nosuchlang');
  });

  test('a grammar that cannot be read leaves its fences plain, with warnings', async () => {
    const h = await load(fm, src, folder({}));
    expect(code(h, 'frobnicate', 'frob')).toBeUndefined();
    expect(h?.unavailable).toEqual(['frob']);
    expect(h?.warnings?.map((w) => w.code)).toContain(
      'HIGHLIGHT_GRAMMAR_INVALID',
    );
  });
});

describe.each([
  [
    'loadHighlighter',
    (fm: HighlightKeys & { theme?: string }, src: string) =>
      loadHighlighter(fm, src, '.'),
  ],
  [
    'loadEmbeddedHighlighter',
    async (fm: HighlightKeys & { theme?: string }, src: string) =>
      loadEmbeddedHighlighter(fm, src, '.'),
  ],
])('%s and the style option', (_name, load) => {
  const style = async (fm: HighlightKeys & { theme?: string }) =>
    code(await load(fm, FENCE), 'const x = 1;', 'js');

  test('the style option pins one theme; without it both palettes render', async () => {
    expect(await style({})).toContain(
      'shiki shiki-themes github-light github-dark',
    );
    expect(await style(shiki({ options: { style: 'github-dark' } }))).toContain(
      'class="shiki github-dark"',
    );
  });

  test('a dark deck theme does not change the default, and the style option still pins one', async () => {
    expect(await style({ theme: 'dark' })).toContain(
      'shiki shiki-themes github-light github-dark',
    );
    expect(
      await style({
        theme: 'dark',
        ...shiki({ options: { style: 'github-light' } }),
      }),
    ).toContain('class="shiki github-light"');
  });

  test('the themes option picks the pair, and wins over style', async () => {
    // The embedded build only carries the two github themes, so swap them.
    expect(
      await style(
        shiki({
          options: { themes: { light: 'github-dark', dark: 'github-light' } },
        }),
      ),
    ).toContain('shiki-themes github-dark github-light');
    expect(
      await style(
        shiki({
          options: { style: 'github-dark', themes: { dark: 'github-dark' } },
        }),
      ),
    ).toContain('shiki-themes github-light github-dark');
  });
});

// build() copies core's base.css and the runtime from dist (post-build only).
const ready = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

describe.skipIf(!ready)('build with a highlighter', () => {
  function deck(frontmatter: string): { input: string; out: string } {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-hl-'));
    writeFileSync(
      join(dir, 'deck.md'),
      `---\n${frontmatter}\n---\n\n# Code\n\n${FENCE}`,
    );
    return { input: join(dir, 'deck.md'), out: join(dir, 'dist') };
  }

  test('highlights fences and ships the stylesheet', async () => {
    const { input, out } = deck(
      'title: T\nextensions:\n  - name: shiki\n    enabled: true',
    );
    const highlighter = await loadHighlighter(
      shiki({ enabled: true }),
      readFileSync(input, 'utf8'),
      dirname(input),
    );
    const outFile = build(input, { out, highlighter });
    const html = readFileSync(outFile, 'utf8');
    expect(html).toMatch(
      /<pre [^>]*class="shiki shiki-themes github-light github-dark"/,
    );
    const css = readFileSync(join(out, 'theme.css'), 'utf8');
    expect(css).toContain('pre.shiki code');
    expect(css).toContain('light-dark(');
  });

  test('the style option reaches the built HTML', async () => {
    const { input, out } = deck(
      'title: T\nextensions:\n  - name: shiki\n    options:\n      style: github-dark',
    );
    const source = readFileSync(input, 'utf8');
    const highlighter = await loadHighlighter(
      parse(source).frontmatter,
      source,
      dirname(input),
    );
    const html = readFileSync(build(input, { out, highlighter }), 'utf8');
    expect(html).toMatch(/<pre [^>]*class="shiki github-dark"/);
    expect(html).not.toContain('github-light');
  });

  test('the aliases option highlights an alias fence in the built HTML', async () => {
    const dir = folder({});
    writeFileSync(
      join(dir, 'deck.md'),
      '---\nextensions:\n  - name: shiki\n    options:\n      aliases:\n        rscript: r\n---\n\n# A\n\n```rscript\nx <- 1\n```\n',
    );
    const source = readFileSync(join(dir, 'deck.md'), 'utf8');
    const highlighter = await loadHighlighter(
      parse(source).frontmatter,
      source,
      dir,
    );
    const html = readFileSync(
      build(join(dir, 'deck.md'), { out: join(dir, 'dist'), highlighter }),
      'utf8',
    );
    expect(html).toMatch(/<pre [^>]*class="shiki/);
  });

  test('without a highlighter fences stay plain, and the hook does not leak', async () => {
    const { input, out } = deck('title: T');
    const highlighter = await loadHighlighter(
      shiki({ enabled: true }),
      readFileSync(input, 'utf8'),
      dirname(input),
    );
    build(input, { out, highlighter });
    const html = readFileSync(build(input, { out }), 'utf8');
    expect(html).not.toContain('shiki');
    expect(html).toContain('class="language-js"');
  });

  test("--sanitize keeps the token span colors but strips the <pre>'s own style (SPEC A20, A43)", async () => {
    const { input, out } = deck('title: T');
    const highlighter = await loadHighlighter(
      shiki({ enabled: true }),
      readFileSync(input, 'utf8'),
      dirname(input),
    );
    const html = readFileSync(
      build(input, { out, highlighter, sanitize: true }),
      'utf8',
    );
    // Both palettes ride on the span (its style is not filtered), so the CSS
    // can still pick one; the <pre>'s own style is gone and the CSS falls back.
    expect(html).toContain('<span style="--shiki-light:#');
    expect(html).toContain('--shiki-dark:#');
    expect(html).not.toMatch(/<pre[^>]* style=/);
  });

  test('a grammar from the deck folder highlights its fences, and warnings reach the sink', async () => {
    const dir = folder({ 'frob.json': FROB });
    writeFileSync(
      join(dir, 'deck.md'),
      '---\nextensions:\n  - name: shiki\n    enabled: true\n    options:\n      langs: [frob.json, missing.json]\n---\n\n# G\n\n```frob\nfrobnicate\n```\n',
    );
    const source = readFileSync(join(dir, 'deck.md'), 'utf8');
    const highlighter = await loadHighlighter(
      shiki({
        enabled: true,
        options: { langs: ['frob.json', 'missing.json'] },
      }),
      source,
      dir,
    );
    const warnings: string[] = [];
    const outFile = build(join(dir, 'deck.md'), {
      out: join(dir, 'dist'),
      highlighter,
      onWarning: (w) => warnings.push(w.code),
    });
    expect(readFileSync(outFile, 'utf8')).toMatch(/<pre [^>]*class="shiki/);
    expect(warnings).toEqual(['HIGHLIGHT_GRAMMAR_INVALID']);
  });

  test('a theme file from the deck folder colors the built page, and a bad one warns and falls back', async () => {
    const dir = folder({ 'themes/house.json': HOUSE });
    const run = async (style: string) => {
      const deck = `---\nextensions:\n  - name: shiki\n    options:\n      style: ${style}\n---\n\n# T\n\n\`\`\`js\nconst x = 1;\n\`\`\`\n`;
      writeFileSync(join(dir, 'deck.md'), deck);
      const highlighter = await loadHighlighter(
        shiki({ options: { style } }),
        deck,
        dir,
      );
      const warnings: string[] = [];
      const outFile = build(join(dir, 'deck.md'), {
        out: join(dir, 'dist'),
        highlighter,
        onWarning: (w) => warnings.push(w.code),
      });
      return { html: readFileSync(outFile, 'utf8'), warnings };
    };

    const own = await run('themes/house.json');
    expect(own.html).toMatch(/<pre [^>]*class="shiki house"/);
    expect(own.html).toContain('background-color:#102030');
    expect(own.html).toContain('color:#FF00AA');
    expect(own.warnings).toEqual([]);

    const broken = await run('themes/missing.json');
    expect(broken.html).toMatch(
      /<pre [^>]*class="shiki shiki-themes github-light github-dark"/,
    );
    expect(broken.warnings).toEqual(['HIGHLIGHT_THEME_INVALID']);
  });
});

// These run the built artifacts (not the source the other tests alias to), so
// they catch a built dependency that lacks `customTheme`. They skip before a
// build and run in the CI `gates` job.
const here = dirname(fileURLToPath(import.meta.url));
const bin = resolve(here, '../dist/bin.js');
const bundle = resolve(here, '../dist/emiljs-build.mjs');
const THEME_DECK =
  '---\nextensions:\n  - name: shiki\n    options:\n      style: themes/house.json\n---\n\n# T\n\n```js\nconst x = 1;\n```\n';

describe.skipIf(!existsSync(bin))(
  'the built emiljs binary with a style theme file',
  () => {
    test('highlights with the deck theme', () => {
      const dir = folder({
        'themes/house.json': HOUSE,
        'deck.md': THEME_DECK,
      });
      const run = spawnSync(
        process.execPath,
        [bin, 'build', join(dir, 'deck.md'), '--out', join(dir, 'dist')],
        { encoding: 'utf8' },
      );
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      const html = readFileSync(join(dir, 'dist', 'index.html'), 'utf8');
      expect(html).toMatch(/<pre [^>]*class="shiki house"/);
      expect(html).toContain('background-color:#102030');
      expect(html).toContain('color:#FF00AA');
    });
  },
);

describe.skipIf(!existsSync(bundle))(
  'emiljs-build.mjs with a style theme file',
  () => {
    test('highlights with the deck theme, with no dependencies beside it', async () => {
      const dir = folder({
        'themes/house.json': HOUSE,
        'deck.md': THEME_DECK,
      });
      const { buildDeck } = (await import(pathToFileURL(bundle).href)) as {
        buildDeck: (o: Record<string, unknown>) => void;
      };
      const outFile = join(dir, 'out.html');
      const warnings: string[] = [];
      buildDeck({
        input: join(dir, 'deck.md'),
        outFile,
        assets: 'inline',
        onWarning: (w: { code: string }) => warnings.push(w.code),
      });
      const html = readFileSync(outFile, 'utf8');
      expect(html).toMatch(/<pre [^>]*class="shiki house"/);
      expect(html).toContain('color:#FF00AA');
      expect(warnings).not.toContain('HIGHLIGHT_THEME_INVALID');
    });
  },
);
