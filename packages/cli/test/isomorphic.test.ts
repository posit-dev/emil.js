/**
 * First-party extensions must run in a browser webview and in Quarto's Deno, not
 * only in Node. Each is bundled for the browser (esbuild fails on a Node
 * built-in such as `node:fs` there), and the bundle is then run: under Node
 * always, and under Deno when one is available (`deno` on the PATH, or
 * `EMILJS_DENO`, or the one in a local quarto-cli checkout).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const packages = resolve(here, '../..');
const esbuild = resolve(here, '../node_modules/.bin/esbuild');

function findDeno(): string | undefined {
  const candidates = [
    process.env.EMILJS_DENO,
    'deno',
    resolve(packages, '../../quarto-cli/package/dist/bin/tools/aarch64/deno'),
  ].filter((c): c is string => Boolean(c));
  return candidates.find(
    (c) => spawnSync(c, ['--version'], { encoding: 'utf8' }).status === 0,
  );
}
const deno = findDeno();

/** What each bundle's driver does with the extension, so a bundle that built but does not run still fails. */
const entries = [
  {
    name: '@emiljs/ext-katex',
    entry: 'ext-katex/src/index.ts',
    driver: `
      import { katexExtension } from './bundle.mjs';
      const ctx = { options: {}, mode: 'trusted', frontmatter: {}, warn() {} };
      const ext = katexExtension();
      console.log(JSON.stringify({
        name: ext.name,
        out: ext.build.renderMath('x^2', false, ctx),
      }));`,
    expect: (out: { name: string; out: string }) => {
      expect(out.name).toBe('katex');
      expect(out.out).toContain('<msup>');
    },
  },
  {
    name: '@emiljs/ext-graphviz',
    entry: 'ext-graphviz/src/index.ts',
    driver: `
      import { createGraphvizExtension } from './bundle.mjs';
      const ctx = { options: {}, mode: 'trusted', frontmatter: {}, warn() {} };
      const ext = await createGraphvizExtension();
      console.log(JSON.stringify({
        name: ext.name,
        out: ext.build.fences.dot('digraph { a -> b }', ctx),
      }));`,
    expect: (out: { name: string; out: string }) => {
      expect(out.name).toBe('graphviz');
      expect(out.out).toContain('role="img"');
      expect(out.out).toContain('<polygon');
    },
  },
  {
    name: '@emiljs/ext-shiki/embedded',
    entry: 'ext-shiki/src/embedded.ts',
    driver: `
      import { createEmbeddedHighlighter, shikiExtension } from './bundle.mjs';
      const ctx = { options: {}, mode: 'trusted', frontmatter: {}, warn() {} };
      const ext = shikiExtension(createEmbeddedHighlighter({ langs: ['js'] }));
      console.log(JSON.stringify({
        name: ext.name,
        out: ext.build.highlightCode('const x = 1;', 'js', ctx),
      }));`,
    expect: (out: { name: string; out: string }) => {
      expect(out.name).toBe('shiki');
      expect(out.out).toContain('class="shiki');
    },
  },
  {
    name: '@emiljs/ext-shiki/setting',
    entry: 'ext-shiki/src/setting.ts',
    driver: `
      import { shikiSetting } from './bundle.mjs';
      console.log(JSON.stringify(shikiSetting([{ name: 'shiki', enabled: false }])));`,
    expect: (out: { enabled: boolean }) => expect(out.enabled).toBe(false),
  },
  {
    name: '@emiljs/extension',
    entry: 'extension/src/index.ts',
    driver: `
      import { defineExtension } from './bundle.mjs';
      console.log(JSON.stringify(defineExtension({ name: 'x', apiVersion: 1 })));`,
    expect: (out: { name: string }) => expect(out.name).toBe('x'),
  },
];

describe.skipIf(!existsSync(esbuild))(
  'first-party extensions are isomorphic',
  () => {
    for (const e of entries) {
      describe(e.name, () => {
        const dir = mkdtempSync(join(tmpdir(), 'emiljs-iso-'));
        const bundle = join(dir, 'bundle.mjs');
        const driver = join(dir, 'driver.mjs');

        test('bundles for the browser (no Node built-in)', () => {
          const run = spawnSync(
            esbuild,
            [
              join(packages, e.entry),
              '--bundle',
              '--platform=browser',
              '--format=esm',
              `--outfile=${bundle}`,
              `--alias:@emiljs/extension=${join(packages, 'extension/src/index.ts')}`,
              '--log-level=error',
            ],
            { encoding: 'utf8' },
          );
          expect(run.stderr).toBe('');
          expect(run.status).toBe(0);
          writeFileSync(driver, e.driver);
        }, 60_000);

        test('runs under Node', () => {
          const run = spawnSync(process.execPath, [driver], {
            encoding: 'utf8',
          });
          expect(run.stderr).toBe('');
          e.expect(JSON.parse(run.stdout) as never);
        }, 60_000);

        // `--allow-env`: vscode-textmate reads a debug variable from `process.env`
        // (Quarto runs its Deno with every permission).
        test.skipIf(!deno)(
          'runs under Deno',
          () => {
            const run = spawnSync(
              deno!,
              ['run', '--quiet', '--allow-env', driver],
              {
                encoding: 'utf8',
              },
            );
            expect(run.stderr).toBe('');
            e.expect(JSON.parse(run.stdout) as never);
          },
          60_000,
        );
      });
    }
  },
);
