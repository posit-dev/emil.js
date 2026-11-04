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
import { describe, expect, test } from 'vitest';
import { readFileSync as read } from 'node:fs';
import { build } from '../src/commands/build.js';
import { loadEmbeddedHighlighter } from '../src/embedded/highlight.js';
import { parse } from '@emiljs/core';
import { loadExtensionFolder } from '@emiljs/extension';
import { normalizeEntries } from '../src/extension-entries.js';
import { loadExtensions } from '../src/extensions.js';

// The embeddable bundle (`dist/emiljs-build.mjs`, what quarto-cli vendors) is a
// post-build artifact, and the parity check needs Deno, so this runs in the CI
// `gates` job (and locally with `DENO=/path/to/deno`) and skips otherwise.
const here = dirname(fileURLToPath(import.meta.url));
const bundle = resolve(here, '../dist/emiljs-build.mjs');
const showcase = resolve(here, '../../../examples/showcase-deck/deck.md');
const deno = process.env.DENO ?? 'deno';
const hasDeno = spawnSync(deno, ['--version']).status === 0;

describe.skipIf(!existsSync(bundle) || !hasDeno)('emiljs-build.mjs', () => {
  test('is one self-contained file: only node: imports, no relative or dynamic ones', () => {
    const source = readFileSync(bundle, 'utf8');
    // Every module specifier: a top-level `import`/`export ... from` statement
    // (single or multi-line, esbuild keeps them at the start of a line), and
    // any `import()`. Text inside strings and comments is not a statement.
    const specifiers = [
      ...source.matchAll(
        /^(?:import|export)\b[^;'"]*?\bfrom\s*["']([^"']+)["']/gm,
      ),
      ...source.matchAll(/^import\s*["']([^"']+)["']/gm),
      ...source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']/g),
    ].map((m) => m[1]!);
    // A split chunk (`./chunk-*.mjs`) or a bare package would break the file
    // once it is copied alone into quarto-cli.
    expect(specifiers.filter((spec) => !spec.startsWith('node:'))).toEqual([]);
  });

  test('builds the showcase deck under Deno, byte-identical to the Node build', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-embed-gate-'));
    const script = join(dir, 'run.mjs');
    writeFileSync(
      script,
      [
        'const [bundle, input, outFile] = Deno.args;',
        'const { buildDeck, VERSION } = await import(new URL(`file://${bundle}`).href);',
        'const warnings = [];',
        "buildDeck({ input, outFile, assets: 'inline', onWarning: (w) => warnings.push(w) });",
        'console.log(JSON.stringify({ VERSION, codes: warnings.map((w) => w.code) }));',
      ].join('\n'),
    );

    // Run from a folder with no node_modules and no package.json: the bundle
    // must carry everything it needs (CSS, runtime, themes, the theme asset).
    const denoOut = join(dir, 'deno.html');
    const run = spawnSync(
      deno,
      ['run', '-A', script, bundle, showcase, denoOut],
      {
        cwd: dir,
        encoding: 'utf8',
      },
    );
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    const reported = JSON.parse(run.stdout) as {
      VERSION: string;
      codes: string[];
    };
    expect(reported.VERSION).toMatch(/^\d+\.\d+\.\d+/);
    expect(reported.codes).toContain('PLACEHOLDERS_UNFILLED');
    // The showcase deck relies on the default highlighting and has one fence
    // language the curated set lacks: it stays a plain block without a
    // warning, since the deck never asked for highlighting (explicit
    // `shiki: true` is what raises HIGHLIGHT_LANG_UNAVAILABLE).
    expect(reported.codes).not.toContain('HIGHLIGHT_LANG_UNAVAILABLE');

    const nodeOut = join(dir, 'node.html');
    // The Node side uses the same curated highlighter the bundle carries, so
    // the highlighted code must come out byte for byte the same under Deno.
    const source = read(showcase, 'utf8');
    build(showcase, {
      outFile: nodeOut,
      selfContained: true,
      ogImage: false,
      onWarning: () => {},
      highlighter: loadEmbeddedHighlighter(
        parse(source).frontmatter,
        source,
        dirname(showcase),
      ),
    });
    const denoHtml = readFileSync(denoOut, 'utf8');
    // Both palettes come out under Deno too (the default light and dark pair).
    expect(denoHtml).toMatch(
      /<pre [^>]*class="shiki shiki-themes github-light github-dark"/,
    );
    expect(denoHtml).toContain('--shiki-light:#');
    expect(denoHtml).toBe(readFileSync(nodeOut, 'utf8'));
  });

  test('loads an extension folder under Deno into the same object as under Node', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-embed-ext-'));
    const ext = join(dir, 'ext');
    mkdirSync(ext);
    writeFileSync(
      join(ext, 'index.js'),
      "export default { name: 'widgets', version: '1.0.0', apiVersion: 1, vocabulary: { classes: ['widget'], layouts: ['Widget'] }, runtime: { enhancement: true } };\n",
    );
    writeFileSync(join(ext, 'style.css'), '.widget { color: red; }\n');
    writeFileSync(join(ext, 'runtime.js'), 'export default () => {};\n');
    writeFileSync(
      join(ext, 'template.md'),
      '---\n---\n\n---\nlayout-name: "Widget"\n---\n\n## Title\n',
    );
    const entries = [
      './ext',
      { name: 'charts', options: { palette: 'muted' } },
    ];

    const script = join(dir, 'run.mjs');
    writeFileSync(
      script,
      [
        'const [bundle, folder, entries] = Deno.args;',
        'const { loadExtensionFolder, normalizeEntries } = await import(new URL(`file://${bundle}`).href);',
        'const reader = {',
        '  readText(path) {',
        '    try { return Deno.readTextFileSync(path); }',
        '    catch (e) { if (e instanceof Deno.errors.NotFound) return undefined; throw e; }',
        '  },',
        '  importModule: (path) => import(new URL(`file://${path}`).href),',
        '};',
        'const extension = await loadExtensionFolder(folder, reader);',
        'console.log(JSON.stringify({ extension, entries: normalizeEntries(JSON.parse(entries)) }));',
      ].join('\n'),
    );
    const run = spawnSync(
      deno,
      ['run', '-A', script, bundle, ext, JSON.stringify(entries)],
      { cwd: dir, encoding: 'utf8' },
    );
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    const underDeno = JSON.parse(run.stdout) as {
      extension: Record<string, unknown>;
      entries: unknown;
    };

    // The same folder through Node, with the reader the CLI's loader uses.
    const underNode = await loadExtensionFolder(ext, {
      readText(path) {
        return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
      },
      importModule: (path) => import(pathToFileURL(path).href),
    });
    expect(underDeno.extension).toEqual(JSON.parse(JSON.stringify(underNode)));
    expect(underNode).toMatchObject({
      name: 'widgets',
      css: '.widget { color: red; }\n',
      runtime: { code: 'export default () => {};\n', enhancement: true },
    });
    expect(underNode.templates).toContain('layout-name: "Widget"');

    // The entries are read the way the CLI reads them.
    expect(underDeno.entries).toEqual(normalizeEntries(entries as never));

    // And the CLI's own loader composes the same parts into its registry.
    const { registry } = await loadExtensions({
      entries: ['./ext'],
      deckDir: dir,
      frontmatter: {},
    });
    expect(registry.css).toEqual([{ name: 'widgets', css: underNode.css }]);
    expect(registry.templates).toEqual([
      { name: 'widgets', text: underNode.templates },
    ]);
    expect(registry.runtimes[0]).toMatchObject({
      name: 'widgets',
      code: underNode.runtime?.code,
    });
    expect(registry.vocabulary.classes).toEqual(['widget']);
  });
});
