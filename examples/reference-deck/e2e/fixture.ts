import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  'test-results',
  'fixtures',
);

const packageDir = join(fixturesDir, '..', '..');

/** The built packages a fixture's output depends on. */
const builtPackages = ['cli', 'core', 'themes', 'runtime'];

function walk(dir: string, into: string[]): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).sort()) {
    if (name === 'embed-release') continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, into);
    else into.push(`${path}:${stat.size}:${stat.mtimeMs}`);
  }
}

/** Fingerprint of the built `dist/` of every package that shapes the output. */
function toolchainStamp(): string {
  const entries: string[] = [];
  for (const pkg of builtPackages) {
    walk(join(packageDir, '..', '..', 'packages', pkg, 'dist'), entries);
  }
  return entries.join('\n');
}

/**
 * Run the CLI's `build()` API in a child Node process. Importing `@emiljs/cli`
 * into a spec would load its whole dependency graph through Playwright's own
 * module loader, which crashes on some CommonJS deps (`jszip`).
 */
function runBuild(input: string, out: string): void {
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { build } from '@emiljs/cli'; build(process.argv[1], { out: process.argv[2] });`,
      input,
      out,
    ],
    { cwd: packageDir, stdio: 'pipe' },
  );
}

export interface FixtureOptions {
  /** The deck's Markdown, frontmatter included. */
  deck: string;
  /**
   * Extra files written beside the deck (path relative to the deck, e.g.
   * `themes/brand.css`), so a relative `theme:` resolves as in real use.
   */
  files?: Record<string, string>;
}

/**
 * Build a deck declared inline by a spec and return the `file://` URL of the
 * built `index.html`. Builds go through the CLI's `build()` API (no bin on
 * PATH needed) into a content-hash-keyed folder under `test-results/`, so
 * parallel workers never share an output dir and a repeated call is a no-op.
 * The key also fingerprints the built CLI, core, themes and runtime, so
 * rebuilding any of them invalidates the cache.
 */
export function buildFixture({ deck, files = {} }: FixtureOptions): string {
  const key = createHash('sha256')
    .update(
      JSON.stringify([deck, Object.entries(files).sort(), toolchainStamp()]),
    )
    .digest('hex')
    .slice(0, 16);
  const root = join(fixturesDir, key);
  const out = join(root, 'dist');
  const index = join(out, 'index.html');

  if (!existsSync(index)) {
    // Build into a worker-private folder, then publish with a rename, so a
    // parallel worker never reads a half-written fixture.
    const tmp = `${root}.${process.pid}`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp, { recursive: true });
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(tmp, path)), { recursive: true });
      writeFileSync(join(tmp, path), content);
    }
    writeFileSync(join(tmp, 'deck.md'), deck);
    runBuild(join(tmp, 'deck.md'), join(tmp, 'dist'));
    // A `root` without `dist/index.html` is a leftover of a killed run: clear it
    // so the fresh build is published instead of discarded.
    if (!existsSync(index)) rmSync(root, { recursive: true, force: true });
    try {
      renameSync(tmp, root);
    } catch {
      // Another worker published the same key first: theirs is identical.
    }
    rmSync(tmp, { recursive: true, force: true });
  }
  return pathToFileURL(index).href;
}
