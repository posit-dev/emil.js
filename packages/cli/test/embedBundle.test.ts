import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { readFileSync as read } from 'node:fs';
import { build } from '../src/commands/build.js';
import { loadEmbeddedHighlighter } from '../src/embedded/highlight.js';
import { parse } from '@emiljs/core';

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
    expect(denoHtml).toMatch(/<pre [^>]*class="shiki github-light"/);
    expect(denoHtml).toBe(readFileSync(nodeOut, 'utf8'));
  });
});
