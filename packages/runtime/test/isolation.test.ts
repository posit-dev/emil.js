import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const pkgDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(pkgDir, 'src');
const distDir = join(pkgDir, 'dist');

function readAll(dir: string, ext: string): string {
  return readdirSync(dir)
    .filter((f) => f.endsWith(ext))
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n');
}

// Gate H3 (grep): keyboard handling uses KeyboardEvent.key only.
describe('keyboard uses event.key, never keyCode', () => {
  test('no .keyCode/.which/.charCode access in runtime source', () => {
    // Match property access (the deprecated APIs), not the words in comments.
    const src = readAll(srcDir, '.ts');
    expect(src).not.toMatch(/\.keyCode\b/);
    expect(src).not.toMatch(/\.which\b/);
    expect(src).not.toMatch(/\.charCode\b/);
  });
});

// Gate H5: the built runtime bundle carries no @emiljs/core runtime code, and
// core/contract are external (imported, not inlined). Runs after a build.
const built = existsSync(distDir);
describe.skipIf(!built)('bundle isolation', () => {
  test('runtime dist contains no @emiljs/core runtime code', () => {
    const js = readAll(distDir, '.js');
    expect(js).not.toMatch(/markdown-it/);
    expect(js).not.toMatch(/sanitize-html/);
    // core is a build-time type-only edge; it must not be imported at runtime.
    expect(js).not.toMatch(/from\s*["']@emiljs\/core["']/);
  });

  test('the auto IIFE is a standalone bundle (no bare imports)', () => {
    const iife = readFileSync(join(distDir, 'auto.global.js'), 'utf8');
    expect(iife).not.toMatch(/\bimport\s/);
    expect(iife).not.toMatch(/\brequire\(/);
  });
});
