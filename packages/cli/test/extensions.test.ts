import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCli } from '../src/cli.js';
import { build } from '../src/commands/build.js';
import {
  formatInspect,
  formatList,
  loadReport,
} from '../src/commands/extensions.js';
import { ExtensionLoadError } from '../src/errors.js';
import { extensionScript } from '../src/extension-runtime.js';
import {
  loadExtensions,
  normalizeEntries,
  type FirstPartyLoaders,
} from '../src/extensions.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { resolveTemplateDeck } from '../src/theme.js';
import type { BuildWarning } from '../src/warnings.js';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'emiljs-ext-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
  process.exitCode = 0;
});

/** Write a file under the temp deck folder, creating parents. */
function put(path: string, content: string): string {
  const abs = join(dir, path);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
  return abs;
}

/** A tiny ESM extension module as source text. */
const extSource = (name: string, extra = ''): string =>
  `export default { name: '${name}', apiVersion: 1, build: { fences: { ${name.replace(/-/g, '_')}: (c) => '<p data-ext-${name}="1">' + c.trim() + '</p>' } }, ${extra} };`;

const warnings = () => {
  const got: BuildWarning[] = [];
  return { got, onWarning: (w: BuildWarning) => got.push(w) };
};

/** The extensions the deck listed, without the always-present built-in defaults. */
const listed = (registry: { report: Array<{ isDefault: boolean }> }) =>
  registry.report.filter((e) => !e.isDefault) as Array<
    (typeof registry.report)[number] & { name: string; source: string }
  >;

const load = (
  entries: unknown,
  extra: Partial<Parameters<typeof loadExtensions>[0]> = {},
) =>
  loadExtensions({
    entries: entries as never,
    deckDir: dir,
    frontmatter: {},
    ...extra,
  });

describe('normalizeEntries (SPEC A47)', () => {
  test('reads the three entry forms', () => {
    expect(
      normalizeEntries([
        'graphviz',
        './ext/a.js',
        '/abs/b.js',
        { name: 'charts', options: { p: 1 } },
        { src: 'ext/c', options: {}, enabled: false },
      ]),
    ).toEqual([
      { kind: 'name', ref: 'graphviz', options: {}, enabled: true },
      { kind: 'path', ref: './ext/a.js', options: {}, enabled: true },
      { kind: 'path', ref: '/abs/b.js', options: {}, enabled: true },
      { kind: 'name', ref: 'charts', options: { p: 1 }, enabled: true },
      { kind: 'path', ref: 'ext/c', options: {}, enabled: false },
    ]);
  });

  test('no list is no entries', () => {
    expect(normalizeEntries(undefined)).toEqual([]);
  });

  test('a string that is neither a bare name nor a path is an error', () => {
    expect(() => normalizeEntries(['ext/a.js'])).toThrow(ExtensionLoadError);
    expect(() => normalizeEntries(['ext/a.js'])).toThrow(
      /neither a bare extension name.*nor a path/,
    );
    expect(() => normalizeEntries(['Bad_Name'])).toThrow(/extensions\[0\]/);
  });

  test('an object needs exactly one of name or src, and a valid name', () => {
    expect(() => normalizeEntries([{ options: {} }])).toThrow(
      /exactly one of `name` or `src`/,
    );
    expect(() => normalizeEntries([{ name: 'a', src: './a.js' }])).toThrow(
      /exactly one/,
    );
    expect(() => normalizeEntries([{ name: './a.js' }])).toThrow(
      /use `src` for a path/,
    );
  });
});

describe('loadExtensions: resolution', () => {
  test('no list loads only the built-in defaults, and prints nothing', async () => {
    for (const entries of [undefined, []]) {
      const { registry, info, highlighter } = await load(entries);
      expect(info).toBeUndefined();
      expect(highlighter).toBeUndefined();
      expect(registry.report.map((e) => [e.name, e.isDefault])).toEqual([
        ['katex', true],
      ]);
    }
  });

  test('a ./ path loads a single-file extension', async () => {
    put('ext/shout.js', extSource('shout'));
    const { registry, info } = await load(['./ext/shout.js']);
    expect(registry!.fences.get('shout')!('hi')).toBe(
      '<p data-ext-shout="1">hi</p>',
    );
    expect(info).toBe('extensions: shout (./ext/shout.js)');
  });

  test('a path to a folder loads the folder form', async () => {
    put('ext/box/index.js', extSource('box'));
    const { registry } = await load(['./ext/box']);
    expect(listed(registry)[0]).toMatchObject({ name: 'box' });
  });

  test('a bare name resolves in emiljs-extensions/, folder before file', async () => {
    put('emiljs-extensions/callouts/index.js', extSource('callouts'));
    put('emiljs-extensions/callouts.js', extSource('callouts'));
    put('emiljs-extensions/solo.js', extSource('solo'));
    const { registry, info } = await load(['callouts', 'solo']);
    expect(listed(registry).map((e) => e.source)).toEqual([
      'emiljs-extensions/callouts',
      'emiljs-extensions/solo.js',
    ]);
    expect(info).toBe(
      'extensions: callouts (emiljs-extensions/callouts), solo (emiljs-extensions/solo.js)',
    );
  });

  test('a built-in name wins, and a local folder with that name is ignored with a warning', async () => {
    const firstParty: FirstPartyLoaders = {
      graphviz: async () => ({ name: 'graphviz', apiVersion: 1 }),
    };
    put('emiljs-extensions/graphviz/index.js', extSource('graphviz'));
    const w = warnings();
    const { registry } = await load(['graphviz'], {
      firstParty,
      onWarning: w.onWarning,
    });
    expect(listed(registry)[0]).toMatchObject({
      name: 'graphviz',
      source: 'built-in',
    });
    expect(registry!.fences.size).toBe(0);
    expect(w.got).toEqual([
      expect.objectContaining({
        code: 'EXTENSION_NAME_RESERVED',
        message: expect.stringContaining('./emiljs-extensions/graphviz'),
      }),
    ]);
  });

  test('a ./ path deliberately replaces a built-in', async () => {
    const firstParty: FirstPartyLoaders = {
      graphviz: async () => ({ name: 'graphviz', apiVersion: 1 }),
    };
    put('emiljs-extensions/graphviz/index.js', extSource('graphviz'));
    const { registry } = await load(['./emiljs-extensions/graphviz'], {
      firstParty,
    });
    expect(registry!.fences.size).toBe(1);
  });

  test('entries stay in list order and enabled: false is skipped', async () => {
    put('ext/a.js', extSource('a'));
    put('ext/b.js', extSource('b'));
    const { registry } = await load([
      './ext/b.js',
      { src: './ext/missing.js', enabled: false },
      './ext/a.js',
    ]);
    expect(listed(registry).map((e) => e.name)).toEqual(['b', 'a']);
  });

  test('options reach the extension and are validated as warnings', async () => {
    put(
      'ext/charts.js',
      `export default { name: 'charts', apiVersion: 1, optionsSchema: { type: 'object', properties: { palette: { enum: ['muted'] } } } };`,
    );
    const w = warnings();
    await load([{ src: './ext/charts.js', options: { palette: 'neon' } }], {
      onWarning: w.onWarning,
    });
    expect(w.got).toHaveLength(1);
    expect(w.got[0]).toMatchObject({ code: 'EXTENSION_WARNING' });
    expect(w.got[0]!.message).toMatch(/extension "charts": options\/palette/);
  });
});

describe('loadExtensions: the folder form', () => {
  test('sibling files fill css, runtime.code and templates', async () => {
    put('ext/box/index.js', extSource('box'));
    put('ext/box/style.css', '.ext-box-a { color: red; }');
    put('ext/box/runtime.js', 'export default () => {};');
    put('ext/box/template.md', '# layout');
    const { registry } = await load(['./ext/box']);
    expect(registry!.css).toEqual([
      { name: 'box', css: '.ext-box-a { color: red; }' },
    ]);
    expect(registry!.runtimes[0]).toMatchObject({
      name: 'box',
      code: 'export default () => {};',
    });
    expect(registry!.templates).toEqual([{ name: 'box', text: '# layout' }]);
  });

  test('a field set in index.js and by a sibling file is an error naming the extension', async () => {
    put('ext/box/index.js', extSource('box', "css: '.x{}'"));
    put('ext/box/style.css', '.y{}');
    await expect(load(['./ext/box'])).rejects.toThrow(
      /extension "\.\/ext\/box": .*"box" sets `css` in index\.js and also has style\.css/,
    );
  });

  test('a folder with no index.js is an error', async () => {
    put('ext/empty/style.css', '.a{}');
    await expect(load(['./ext/empty'])).rejects.toThrow(/needs an index\.js/);
  });
});

describe('loadExtensions: failures fail the build, naming the extension', () => {
  test('not found by path', async () => {
    await expect(load(['./ext/nope.js'])).rejects.toThrow(
      /extension "\.\/ext\/nope\.js": no such file or folder/,
    );
  });

  test('not found by name', async () => {
    const err = await load(['nope']).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtensionLoadError);
    expect((err as ExtensionLoadError).code).toBe('EXTENSION_LOAD_FAILED');
    expect((err as Error).message).toMatch(
      /extension "nope": not built in, and not found in emiljs-extensions\//,
    );
  });

  test('an unsupported apiVersion', async () => {
    put('ext/future.js', "export default { name: 'future', apiVersion: 2 };");
    await expect(load(['./ext/future.js'])).rejects.toThrow(
      /Extension "future": unsupported apiVersion 2/,
    );
  });

  test('a module that throws on load', async () => {
    put('ext/boom.js', "throw new Error('kaboom');");
    await expect(load(['./ext/boom.js'])).rejects.toThrow(
      /extension "\.\/ext\/boom\.js": kaboom/,
    );
  });

  test('a module that does not export an extension object', async () => {
    put('ext/odd.js', 'export default 42;');
    await expect(load(['./ext/odd.js'])).rejects.toThrow(
      /must default-export an extension object/,
    );
  });

  test('the same extension listed twice', async () => {
    put('ext/a.js', extSource('a'));
    await expect(load(['./ext/a.js', './ext/a.js'])).rejects.toThrow(
      /"a" is listed twice/,
    );
  });
});

describe('loadExtensions: trust', () => {
  /** An extension whose top-level code leaves a trace when it is imported. */
  const marked = (name: string, marker: string): string =>
    `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'ran'); export default { name: '${name}', apiVersion: 1 };`;

  test('a trusted load imports the module (the marker is written)', async () => {
    const marker = join(dir, 'marker');
    put('ext/m.js', marked('m', marker));
    await load(['./ext/m.js']);
    expect(existsSync(marker)).toBe(true);
  });

  test('the untrusted path never imports a third-party module (no marker)', async () => {
    const marker = join(dir, 'marker');
    put('ext/m.js', marked('m', marker));
    put('emiljs-extensions/n.js', marked('n', marker));
    const w = warnings();
    const result = await load(['./ext/m.js', 'n'], {
      trusted: false,
      onWarning: w.onWarning,
    });
    expect(existsSync(marker)).toBe(false);
    expect(result.info).toBeUndefined();
    expect(listed(result.registry)).toEqual([]);
    expect(w.got.map((x) => x.code)).toEqual([
      'EXTENSION_SKIPPED',
      'EXTENSION_SKIPPED',
    ]);
    expect(w.got[0]!.message).toMatch(/never run on the sanitizing path/);
  });

  test('the untrusted path does not even look for a missing third-party module', async () => {
    // A missing file would be a hard error when trusted; untrusted skips first.
    const w = warnings();
    const { registry } = await load(['./ext/nope.js', 'nope'], {
      trusted: false,
      onWarning: w.onWarning,
    });
    expect(listed(registry)).toEqual([]);
    expect(w.got).toHaveLength(2);
  });

  test('the untrusted path still loads the first-party allowlist, in untrusted mode', async () => {
    const firstParty: FirstPartyLoaders = {
      graphviz: async () => ({
        name: 'graphviz',
        apiVersion: 1,
        build: {
          fences: {
            dot: (_c, ctx) => `<p data-ext-graphviz="${ctx.mode}">x</p>`,
          },
        },
      }),
    };
    put('ext/m.js', marked('m', join(dir, 'marker')));
    const { registry } = await load(['graphviz', './ext/m.js'], {
      firstParty,
      trusted: false,
      onWarning: () => {},
    });
    expect(listed(registry).map((e) => e.name)).toEqual(['graphviz']);
    expect(registry!.fences.get('dot')!('')).toBe(
      '<p data-ext-graphviz="untrusted">x</p>',
    );
    expect(existsSync(join(dir, 'marker'))).toBe(false);
  });

  test('skipThirdParty (--no-extensions) skips third-party and keeps first-party', async () => {
    const marker = join(dir, 'marker');
    put('ext/m.js', marked('m', marker));
    const firstParty: FirstPartyLoaders = {
      graphviz: async () => ({ name: 'graphviz', apiVersion: 1 }),
    };
    const w = warnings();
    const { registry } = await load(['graphviz', './ext/m.js'], {
      firstParty,
      skipThirdParty: true,
      onWarning: w.onWarning,
    });
    expect(listed(registry).map((e) => e.name)).toEqual(['graphviz']);
    expect(existsSync(marker)).toBe(false);
    expect(w.got[0]!.message).toMatch(/--no-extensions/);
  });
});

describe('the built-in defaults (Shiki and KaTeX)', () => {
  const FENCE = '# A\n\n```js\nconst x = 1;\n```\n';
  const fm = (extensions?: unknown[]) => ({ extensions });

  test('Shiki is registered first when the deck has a fenced language, and not otherwise', async () => {
    const on = await load(undefined, { source: FENCE, frontmatter: fm() });
    expect(on.registry.report.map((e) => e.name)).toEqual(['katex', 'shiki']);
    expect(on.highlighter?.extension.name).toBe('shiki');
    expect(on.registry.css.map((c) => c.name)).toEqual(['shiki']);
    expect(on.info).toBeUndefined();
    const off = await load(undefined, {
      source: '# A\n\ntext\n',
      frontmatter: fm(),
    });
    expect(off.registry.report.map((e) => e.name)).toEqual(['katex']);
  });

  test('a shiki entry configures it in place, never adds a second copy, and shows in the info line', async () => {
    const entries = [{ name: 'shiki', options: { style: 'github-dark' } }];
    const { registry, info } = await load(entries, {
      source: FENCE,
      frontmatter: fm(entries),
    });
    expect(registry.report.filter((e) => e.name === 'shiki')).toHaveLength(1);
    expect(info).toBe('extensions: shiki (built-in)');
    expect(registry.hooks.highlightCode?.('const x = 1;', 'js')).toContain(
      'github-dark',
    );
  });

  test('enabled: false turns Shiki off; enabled: true loads it with no fence', async () => {
    const off = [{ name: 'shiki', enabled: false }];
    const a = await load(off, { source: FENCE, frontmatter: fm(off) });
    expect(a.registry.report.map((e) => e.name)).toEqual(['katex']);
    const on = [{ name: 'shiki', enabled: true }];
    const b = await load(on, { source: '# A\n', frontmatter: fm(on) });
    expect(b.registry.report.map((e) => e.name)).toEqual(['katex', 'shiki']);
  });

  test('Shiki loads on the untrusted path too (first-party), with its options', async () => {
    const entries = [{ name: 'shiki', options: { style: 'github-dark' } }];
    const { registry } = await load(entries, {
      source: FENCE,
      frontmatter: fm(entries),
      trusted: false,
    });
    expect(registry.hooks.highlightCode?.('x', 'js')).toContain('github-dark');
  });

  test('KaTeX cannot be turned off, and a local folder named like a built-in is ignored', async () => {
    put('emiljs-extensions/shiki/index.js', extSource('shiki'));
    const w = warnings();
    const { registry } = await load(
      [{ name: 'katex', enabled: false }, 'shiki'],
      { onWarning: w.onWarning },
    );
    expect(registry.report.map((e) => e.name)).toEqual(['katex']);
    expect(w.got.map((x) => x.code)).toEqual([
      'EXTENSION_WARNING',
      'EXTENSION_NAME_RESERVED',
    ]);
    expect(w.got[0]!.message).toMatch(/cannot be turned off/);
  });

  test('a listed extension overrides a default without a conflict warning', async () => {
    put(
      'ext/m.js',
      "export default { name: 'm', apiVersion: 1, build: { renderMath: (t) => '<math>' + t + '</math>' } };",
    );
    const w = warnings();
    const { registry } = await load(['./ext/m.js'], { onWarning: w.onWarning });
    expect(registry.hooks.renderMath?.('x', false)).toBe('<math>x</math>');
    expect(w.got).toEqual([]);
  });

  test('a Shiki setup that fails is an error, or with lenientHighlighter a warning and plain code', async () => {
    const entries = [{ name: 'shiki', options: { style: 'no-such-theme' } }];
    const opts = { source: FENCE, frontmatter: fm(entries) };
    await expect(load(entries, opts)).rejects.toThrow(
      /extension "shiki": .*no-such-theme/,
    );
    const w = warnings();
    const { registry, highlighter } = await load(entries, {
      ...opts,
      lenientHighlighter: true,
      onWarning: w.onWarning,
    });
    expect(highlighter).toBeUndefined();
    expect(registry.report.map((e) => e.name)).toEqual(['katex']);
    expect(w.got.map((x) => x.code)).toEqual(['HIGHLIGHT_SETUP_FAILED']);
  });

  test('a formula that does not parse is a MATH_INVALID warning from the KaTeX default', async () => {
    const w = warnings();
    const { registry } = await load(undefined, { onWarning: w.onWarning });
    expect(registry.hooks.renderMath?.('\\frac{', false)).toBeUndefined();
    expect(w.got.map((x) => x.code)).toEqual(['MATH_INVALID']);
  });
});

// build() copies assets from the dist of core, the runtime and the themes, which
// do not exist when the tests run before the build (the CI `gates` job runs them).
const ready =
  existsSync(baseCssPath()) &&
  existsSync(runtimeBundlePath()) &&
  existsSync(
    fileURLToPath(import.meta.resolve('@emiljs/themes/themes/default.css')),
  );

describe.skipIf(!ready)('build() with extensions', () => {
  const deckSource = (extensions: string) =>
    `---\nextensions:\n${extensions}\n---\n\n# Hi\n\n\`\`\`shout\nhello\n\`\`\`\n`;

  test('a loaded extension shapes the built page', async () => {
    put('ext/shout.js', extSource('shout'));
    const input = put('deck.md', deckSource('  - ./ext/shout.js'));
    const { registry } = await load(['./ext/shout.js']);
    const out = build(input, {
      out: join(dir, 'out'),
      mode: 'scroll',
      extensions: registry,
      onWarning: () => {},
    });
    expect(readFileSync(out, 'utf8')).toContain(
      '<p data-ext-shout="1">hello</p>',
    );
  });

  test('without the registry the same deck stays a plain code block', () => {
    const input = put('deck.md', deckSource('  - ./ext/shout.js'));
    const out = build(input, {
      out: join(dir, 'out'),
      mode: 'scroll',
      onWarning: () => {},
    });
    expect(readFileSync(out, 'utf8')).not.toContain('data-ext-shout');
  });

  test('warnings raised by a hook while building reach onWarning', async () => {
    put(
      'ext/warny.js',
      "export default { name: 'warny', apiVersion: 1, build: { fences: { shout: (c, ctx) => { ctx.warn('careful'); return '<p>x</p>'; } } } };",
    );
    const input = put('deck.md', deckSource('  - ./ext/warny.js'));
    const { registry } = await load(['./ext/warny.js']);
    const w = warnings();
    build(input, {
      out: join(dir, 'out'),
      mode: 'scroll',
      extensions: registry,
      onWarning: w.onWarning,
    });
    expect(w.got).toEqual([
      { code: 'EXTENSION_WARNING', message: 'extension "warny": careful' },
    ]);
  });

  test('a listed extension overrides the built-in math hook', async () => {
    put(
      'ext/m.js',
      "export default { name: 'm', apiVersion: 1, build: { renderMath: (t) => '<math><mi>ext-' + t + '</mi></math>' } };",
    );
    const input = put(
      'deck.md',
      '---\nextensions:\n  - ./ext/m.js\n---\n\n# Hi\n\n$x$\n',
    );
    const { registry } = await load(['./ext/m.js']);
    const out = build(input, {
      out: join(dir, 'out'),
      mode: 'scroll',
      extensions: registry,
      onWarning: () => {},
    });
    expect(readFileSync(out, 'utf8')).toContain('ext-x');
  });
});

describe('the built-in graphviz extension', () => {
  test('loads by name, on the untrusted path too, and claims the dot fence', async () => {
    for (const trusted of [true, false]) {
      const { registry, info } = await load(['graphviz'], { trusted });
      expect(info).toBe('extensions: graphviz (built-in)');
      expect(registry.fences.has('dot')).toBe(true);
      expect(registry.css.map((c) => c.name)).toContain('graphviz');
    }
  });

  test('is skipped by --no-extensions only when it is third-party (it is not)', async () => {
    const { registry } = await load(['graphviz'], { skipThirdParty: true });
    expect(registry.fences.has('dot')).toBe(true);
  });

  test('a deck that does not list it leaves the dot fence a plain code block', async () => {
    const { registry } = await load(undefined);
    expect(registry.fences.has('dot')).toBe(false);
  });

  test('options reach it', async () => {
    const { registry } = await load([
      { name: 'graphviz', options: { engine: 'circo' } },
    ]);
    const html = registry.fences.get('dot')!('digraph { a -> b }');
    expect(html).toContain('data-ext-graphviz="circo"');
  });
});

describe.skipIf(!ready)('building a deck with a dot fence', () => {
  const deck =
    '---\nextensions:\n  - graphviz\n---\n\n# D\n\n```dot\ndigraph { a -> b }\n```\n';

  test('the diagram is inline SVG with its stylesheet, linked and self-contained', async () => {
    const input = put('deck.md', deck);
    const { registry } = await load(['graphviz']);
    const out = build(input, {
      out: join(dir, 'out'),
      mode: 'scroll',
      extensions: registry,
      onWarning: () => {},
    });
    const html = readFileSync(out, 'utf8');
    expect(html).toContain('<figure class="ext-graphviz-figure"');
    expect(html).toContain('role="img"');
    expect(readFileSync(join(dir, 'out', 'theme.css'), 'utf8')).toContain(
      '.ext-graphviz-figure',
    );
    const sc = build(input, {
      out: join(dir, 'sc'),
      mode: 'scroll',
      selfContained: true,
      extensions: registry,
      onWarning: () => {},
    });
    expect(readFileSync(sc, 'utf8')).toContain('.ext-graphviz-figure');
  });

  test('--sanitize keeps the diagram', async () => {
    const input = put('deck.md', deck);
    const { registry } = await load(['graphviz'], { trusted: false });
    const out = build(input, {
      out: join(dir, 'out'),
      mode: 'scroll',
      sanitize: true,
      extensions: registry,
      onWarning: () => {},
    });
    const html = readFileSync(out, 'utf8');
    expect(html).toContain('role="img"');
    expect(html).toContain('<polygon');
  });
});

describe('extensionScript (the page side of runtime.code)', () => {
  const entry = (code: string) => ({
    name: 'counter',
    code,
    options: { n: 1, tag: '</script>' },
    enhancement: true,
  });

  test('registers the default export on window.__EMILJS_EXTENSIONS__ with its options', () => {
    const { text, file } = extensionScript(
      entry('export default (deck, options) => { deck.go(options.n); };'),
    );
    expect(file).toBe('extensions/counter.js');
    expect(text).toContain('window.__EMILJS_EXTENSIONS__');
    expect(text).not.toMatch(/export\s+default/);
    // The options are JSON with `<` escaped, so they cannot end an inline script.
    expect(text).toContain('\\u003c/script>');
    // Run it the way the page does.
    const win: { __EMILJS_EXTENSIONS__?: Array<Record<string, unknown>> } = {};
    new Function('window', text)(win);
    const [registered] = win.__EMILJS_EXTENSIONS__!;
    expect(registered).toMatchObject({
      name: 'counter',
      options: { n: 1, tag: '</script>' },
    });
    const gone: number[] = [];
    (registered!.run as (d: unknown, o: unknown) => void)(
      { go: (i: number) => gone.push(i) },
      { n: 3 },
    );
    expect(gone).toEqual([3]);
  });

  test('a function declaration and a cleanup return work too', () => {
    const { text } = extensionScript(
      entry('export default function (deck) {\n  return () => {};\n}\n'),
    );
    const win: { __EMILJS_EXTENSIONS__?: Array<Record<string, unknown>> } = {};
    new Function('window', text)(win);
    expect(typeof (win.__EMILJS_EXTENSIONS__![0]!.run as () => unknown)()).toBe(
      'function',
    );
  });

  test('runs in strict mode, as a module would', () => {
    const { text } = extensionScript(
      entry('export default () => { return this === undefined; };'),
    );
    expect(text).toContain("'use strict'");
    const win: { __EMILJS_EXTENSIONS__?: Array<Record<string, unknown>> } = {};
    new Function('window', text)(win);
    // The arrow's `this` is the wrapper's: undefined when strict, the global otherwise.
    expect((win.__EMILJS_EXTENSIONS__![0]!.run as () => unknown)()).toBe(true);
  });

  test.each([
    ['no default export', 'const x = 1;', /exactly one/],
    [
      'two default exports',
      'export default 1;\nexport default 2;',
      /exactly one/,
    ],
    [
      'an import',
      "import x from './x.js';\nexport default () => x;",
      /self-contained/,
    ],
    [
      'another export',
      'export const a = 1;\nexport default () => {};',
      /self-contained/,
    ],
  ])('rejects %s, naming the extension', (_name, code, why) => {
    expect(() => extensionScript(entry(code))).toThrow(
      new RegExp(`extension "counter": runtime.code .*${why.source}`),
    );
  });
});

describe.skipIf(!ready)(
  'building a deck whose extension has a runtime half',
  () => {
    const runtime =
      "export default (deck, options) => { document.documentElement.dataset.ext = options.label + ':' + deck.total; };";
    const ext = (extra = '') =>
      `export default { name: 'tick', apiVersion: 1, runtime: { code: ${JSON.stringify(runtime)}, enhancement: true } ${extra} };`;
    const deck =
      '---\nextensions:\n  - name: ./ext/tick.js\n---\n\n# One\n\n<script>alert(1)</script>\n';
    const frontmatter = (options: string) =>
      `---\nextensions:\n  - src: ./ext/tick.js\n    options:\n      label: ${options}\n---\n\n# One\n\n***\n\n# Two\n`;

    async function built(options: Record<string, unknown>) {
      put('ext/tick.js', ext());
      const input = put('deck.md', frontmatter('hi'));
      const { registry } = await load([
        { src: './ext/tick.js', options: { label: 'hi' } },
      ]);
      return build(input, {
        out: join(dir, 'out'),
        mode: 'deck',
        extensions: registry,
        onWarning: () => {},
        ...options,
      });
    }

    test('linked: a script per extension in extensions/, before the runtime', async () => {
      const out = await built({});
      const html = readFileSync(out, 'utf8');
      expect(html).toContain('<script src="extensions/tick.js"></script>');
      expect(html.indexOf('extensions/tick.js')).toBeLessThan(
        html.indexOf('emiljs-runtime.js'),
      );
      const file = readFileSync(
        join(dir, 'out', 'extensions', 'tick.js'),
        'utf8',
      );
      expect(file).toContain('window.__EMILJS_EXTENSIONS__');
      expect(file).toContain('"label":"hi"');
    });

    test('linked: a script left by an earlier build is removed, a current one kept', async () => {
      mkdirSync(join(dir, 'out', 'extensions'), { recursive: true });
      writeFileSync(join(dir, 'out', 'extensions', 'old.js'), '// stale');
      await built({});
      expect(existsSync(join(dir, 'out', 'extensions', 'old.js'))).toBe(false);
      expect(existsSync(join(dir, 'out', 'extensions', 'tick.js'))).toBe(true);
    });

    test('self-contained: inlined before the runtime, no extra file', async () => {
      const out = await built({ selfContained: true });
      const html = readFileSync(out, 'utf8');
      expect(html).toContain('window.__EMILJS_EXTENSIONS__');
      expect(existsSync(join(dir, 'out', 'extensions'))).toBe(false);
      expect(html.indexOf('window.__EMILJS_EXTENSIONS__')).toBeLessThan(
        html.indexOf('__EMILJS_OPTIONS__') + 100_000,
      );
    });

    test('scroll and print builds have no runtime, so no extension script', async () => {
      for (const mode of ['scroll', 'print'] as const) {
        const out = await built({ mode, out: join(dir, mode) });
        expect(readFileSync(out, 'utf8')).not.toContain(
          '__EMILJS_EXTENSIONS__',
        );
      }
    });

    test("--sanitize: a script in the deck is stripped, the extension script is the page template's own", async () => {
      put('ext/tick.js', ext());
      const input = put(
        'deck.md',
        deck.replace('name: ./ext/tick.js', 'src: ./ext/tick.js'),
      );
      const { registry } = await load([{ src: './ext/tick.js' }]);
      const out = build(input, {
        out: join(dir, 'out'),
        mode: 'deck',
        sanitize: true,
        extensions: registry,
        onWarning: () => {},
      });
      const html = readFileSync(out, 'utf8');
      expect(html).not.toContain('alert(1)');
      expect(html).toContain('<script src="extensions/tick.js"></script>');
    });

    test('a runtime.code that is not a single module fails the build, naming it', async () => {
      put(
        'ext/tick.js',
        `export default { name: 'tick', apiVersion: 1, runtime: { code: "import x from 'y'; export default () => x;" } };`,
      );
      const input = put('deck.md', frontmatter('hi'));
      const { registry } = await load([{ src: './ext/tick.js' }]);
      expect(() =>
        build(input, {
          out: join(dir, 'out'),
          mode: 'deck',
          extensions: registry,
          onWarning: () => {},
        }),
      ).toThrow(/extension "tick": runtime.code/);
    });
  },
);

describe.skipIf(!ready)('the build command', () => {
  /** Run `emiljs build` and wait for its --json result. */
  async function runBuild(args: string[]) {
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createCli().parse(['node', 'emiljs', 'build', ...args, '--json'], {
      run: true,
    });
    await vi.waitFor(() => {
      expect(out.mock.calls.length + err.mock.calls.length).toBeGreaterThan(0);
    });
    return { out, err, warn };
  }

  test('builds a deck that lists an extension', async () => {
    put('ext/shout.js', extSource('shout'));
    const input = put(
      'deck.md',
      '---\nextensions:\n  - ./ext/shout.js\n---\n\n# Hi\n\n```shout\nhello\n```\n',
    );
    const outDir = join(dir, 'out');
    const { out } = await runBuild([input, '--out', outDir]);
    expect(JSON.parse(out.mock.calls[0]![0] as string)).toMatchObject({
      ok: true,
      command: 'build',
    });
    expect(readFileSync(join(outDir, 'index.html'), 'utf8')).toContain(
      '<p data-ext-shout="1">hello</p>',
    );
  });

  test('--no-extensions leaves a third-party extension out', async () => {
    const marker = join(dir, 'marker');
    put(
      'ext/shout.js',
      `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'ran'); ${extSource('shout')}`,
    );
    const input = put(
      'deck.md',
      '---\nextensions:\n  - ./ext/shout.js\n---\n\n# Hi\n\n```shout\nhello\n```\n',
    );
    const outDir = join(dir, 'out');
    await runBuild([input, '--out', outDir, '--no-extensions']);
    expect(existsSync(marker)).toBe(false);
    expect(readFileSync(join(outDir, 'index.html'), 'utf8')).not.toContain(
      'data-ext-shout',
    );
  });

  test('--sanitize never imports a third-party extension', async () => {
    const marker = join(dir, 'marker');
    put(
      'ext/shout.js',
      `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(marker)}, 'ran'); ${extSource('shout')}`,
    );
    const input = put(
      'deck.md',
      '---\nextensions:\n  - ./ext/shout.js\n---\n\n# Hi\n\n```shout\nhello\n```\n',
    );
    const { warn } = await runBuild([
      input,
      '--out',
      join(dir, 'out'),
      '--sanitize',
    ]);
    expect(existsSync(marker)).toBe(false);
    expect(warn.mock.calls.flat().join('\n')).toMatch(
      /never run on the sanitizing path/,
    );
  });

  test('an extension that cannot load is one readable error and a non-zero exit', async () => {
    const input = put(
      'deck.md',
      '---\nextensions:\n  - ./ext/nope.js\n---\n\n# Hi\n',
    );
    const { err } = await runBuild([input, '--out', join(dir, 'out')]);
    expect(JSON.parse(err.mock.calls[0]![0] as string)).toMatchObject({
      ok: false,
      command: 'build',
      error: { code: 'EXTENSION_LOAD_FAILED' },
    });
    expect(process.exitCode).toBe(1);
  });

  test('build, dev and export all have the --no-extensions flag', () => {
    for (const name of ['build', 'dev', 'export']) {
      const cmd = createCli().commands.find((c) => c.name === name);
      expect(cmd?.options.map((o) => o.rawName)).toContain('--no-extensions');
    }
  });
});

describe.skipIf(!ready)('declarative parts: css, vocabulary, templates', () => {
  const layout = (name: string, body = '## Title') =>
    `---\nlayout-name: "${name}"\n---\n\n${body}\n`;
  const templateDeck = (...layouts: string[]) =>
    `---\n---\n\n${layouts.join('\n***\n\n')}`;

  test('a folder extension style.css is delivered in its own layer, below the theme', async () => {
    put(
      'emiljs-extensions/callouts/index.js',
      "export default { name: 'callouts', apiVersion: 1, vocabulary: { classes: ['callout'] } };",
    );
    put(
      'emiljs-extensions/callouts/style.css',
      '.callout { border-left: 4px solid; }',
    );
    const input = put(
      'deck.md',
      '---\nextensions:\n  - callouts\n---\n\n# Hi\n',
    );
    const { registry } = await load(['callouts']);
    expect(registry.vocabulary.classes).toEqual(['callout']);
    const out = build(input, {
      out: join(dir, 'out'),
      mode: 'scroll',
      extensions: registry,
      onWarning: () => {},
    });
    expect(existsSync(out)).toBe(true);
    // A linked build writes the stylesheets next to the page.
    const html = readFileSync(join(dir, 'out', 'theme.css'), 'utf8');
    expect(html).toContain('@layer emiljs-ext.callouts;');
    expect(html).toContain(
      '@layer emiljs-ext.callouts {\n.callout { border-left: 4px solid; }\n}',
    );
    // The theme stylesheet comes first and is unlayered, so it wins over the layer.
    expect(html.indexOf('--emiljs-')).toBeLessThan(
      html.indexOf('@layer emiljs-ext.callouts;'),
    );
  });

  test('layout skeletons merge as baseline, extensions in list order, then the theme', async () => {
    put(
      'ext/a.js',
      `export default { name: 'a', apiVersion: 1, vocabulary: { layouts: ['From A', 'Content'] }, templates: ${JSON.stringify(templateDeck(layout('From A'), layout('Content', '## Replaced by A')))} };`,
    );
    const { registry } = await load(['./ext/a.js']);
    const merged = resolveTemplateDeck('default', dir, registry);
    const names = [...merged.matchAll(/^layout-name: "?([^"\n]+)"?$/gm)].map(
      (m) => m[1],
    );
    // Baseline layouts keep their order and A's own is appended. The theme comes
    // last, so its own "Content" skeleton wins over the one A defined.
    expect(names).toContain('From A');
    expect(names.indexOf('Content')).toBeLessThan(names.indexOf('From A'));
    expect(merged).not.toContain('Replaced by A');
    // Without extension templates the result is the plain baseline-plus-theme deck.
    expect(resolveTemplateDeck('default', dir)).not.toContain('From A');
  });
});

describe('examples/extensions/callouts (css, vocabulary and a template, no code)', () => {
  const example = fileURLToPath(
    new URL('../../../examples/extensions/callouts', import.meta.url),
  );

  test('loads from its folder with every declarative part and no warning', async () => {
    const { registry } = await loadExtensions({
      entries: [example],
      deckDir: dir,
      frontmatter: {},
    });
    const callouts = registry.report.find((e) => e.name === 'callouts');
    expect(callouts).toMatchObject({
      name: 'callouts',
      classes: ['callout', 'callout-warning'],
      layouts: ['Callout'],
      hasTemplates: true,
      hasRuntime: false,
    });
    expect(callouts!.cssBytes).toBeGreaterThan(0);
    expect(registry.warnings).toEqual([]);
  });
});

describe('emiljs extensions list and inspect', () => {
  const settle = () => new Promise((r) => setTimeout(r, 50));

  /** A deck listing a local folder extension with every slot and a runtime half that does not declare enhancement. */
  function scaffold() {
    put(
      'ext/index.js',
      "export default { name: 'widgets', version: '1.2.3', apiVersion: 1, build: { fences: { widget: () => '<p>w</p>' } }, vocabulary: { classes: ['widget'], layouts: ['Widget'] } };",
    );
    put('ext/style.css', '.widget { color: red; }');
    put('ext/runtime.js', 'export default () => {};');
    put(
      'ext/template.md',
      '---\n---\n\n---\nlayout-name: "Widget"\n---\n\n## {placeholder="Title"}\n',
    );
    return put(
      'deck.md',
      '---\nextensions:\n  - ./ext\n  - graphviz\n---\n\n# Hi\n',
    );
  }

  test('list: the defaults, then what the deck listed, with sources', async () => {
    const report = await loadReport(scaffold());
    const names = report.extensions.map((e) => e.name);
    expect(names).toEqual(['katex', 'widgets', 'graphviz']);
    expect(report.extensions.map((e) => e.isDefault)).toEqual([
      true,
      false,
      false,
    ]);
    const lines = formatList(report).join('\n');
    expect(lines).toContain('extensions for');
    expect(lines).toMatch(/widgets 1\.2\.3 +\.\/ext +fences widget/);
    expect(lines).toMatch(/graphviz +built-in +fences dot/);
    expect(lines).toMatch(/katex +built-in, default/);
  });

  test('inspect: every slot, and a runtime half without enhancement is flagged', async () => {
    const report = await loadReport(scaffold());
    const text = formatInspect(report).join('\n');
    expect(text).toContain('widgets 1.2.3 (./ext), apiVersion 1');
    expect(text).toMatch(/classes: +widget/);
    expect(text).toMatch(/layouts: +Widget/);
    expect(text).toMatch(/css: +\d+ B/);
    expect(text).toMatch(/templates: +Widget/);
    expect(text).toMatch(/runtime: +yes, without runtime\.enhancement/);
    expect(text).toContain('does not declare `runtime.enhancement: true`');
  });

  test('inspect: a runtime half that declares enhancement is not flagged', async () => {
    put(
      'ext2/index.js',
      "export default { name: 'quiet', apiVersion: 1, runtime: { code: 'export default () => {}', enhancement: true } };",
    );
    const report = await loadReport(join(dir, 'ext2'));
    const text = formatInspect(report).join('\n');
    expect(text).toMatch(/runtime: +yes, enhancement only/);
    expect(text).not.toContain('does not declare');
  });

  test('inspect: one extension by path, and by built-in name', async () => {
    const byPath = await loadReport(join(dir, 'nowhere-yet')).catch((e) => e);
    expect(byPath).toBeInstanceOf(ExtensionLoadError);

    scaffold();
    const one = await loadReport(join(dir, 'ext'));
    expect(one.extensions.map((e) => e.name)).toEqual(['widgets']);
    expect(one.deck).toBeUndefined();

    const shiki = await loadReport('shiki');
    expect(shiki.extensions.map((e) => e.name)).toEqual(['shiki']);
    const graphviz = await loadReport('graphviz');
    expect(graphviz.extensions.map((e) => e.name)).toEqual(['graphviz']);
  });

  test('conflicts between listed extensions are reported as warnings', async () => {
    put(
      'a.js',
      "export default { name: 'a', apiVersion: 1, vocabulary: { classes: ['x'] } };",
    );
    put(
      'b.js',
      "export default { name: 'b', apiVersion: 1, vocabulary: { classes: ['x'] } };",
    );
    const deck = put(
      'deck.md',
      '---\nextensions:\n  - ./a.js\n  - ./b.js\n---\n\n# Hi\n',
    );
    const report = await loadReport(deck);
    expect(report.warnings.map((w) => w.message).join('\n')).toMatch(
      /"b" declares class "x", which "a" already declares/,
    );
    expect(formatList(report).join('\n')).toContain('warning: ');
  });

  test('--no-extensions leaves third-party extensions out and says so', async () => {
    const report = await loadReport(scaffold(), { skipThirdParty: true });
    expect(report.extensions.map((e) => e.name)).toEqual(['katex', 'graphviz']);
    expect(report.warnings.map((w) => w.code)).toContain('EXTENSION_SKIPPED');
  });

  test('--json prints one result object with the report', async () => {
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    createCli().parse(
      ['node', 'emiljs', 'extensions', 'inspect', scaffold(), '--json'],
      { run: true },
    );
    await settle();
    const written = out.mock.calls.map((c) => c[0] as string).join('');
    const payload = JSON.parse(written);
    expect(payload).toMatchObject({ ok: true, command: 'extensions inspect' });
    expect(payload.extensions.map((e: { name: string }) => e.name)).toEqual([
      'katex',
      'widgets',
      'graphviz',
    ]);
    expect(payload.extensions[1]).toMatchObject({
      name: 'widgets',
      version: '1.2.3',
      source: './ext',
      classes: ['widget'],
      hasRuntime: true,
      enhancement: false,
    });
    expect(Array.isArray(payload.warnings)).toBe(true);
  });

  test('an unknown action is a usage error', async () => {
    const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    createCli().parse(
      ['node', 'emiljs', 'extensions', 'frobnicate', 'x', '--json'],
      {
        run: true,
      },
    );
    await settle();
    expect(JSON.parse(err.mock.calls[0]![0] as string)).toMatchObject({
      ok: false,
      command: 'extensions frobnicate',
    });
    expect(process.exitCode).toBe(1);
  });
});
