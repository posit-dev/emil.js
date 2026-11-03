/**
 * Issue #512: `pptxgenjs` pulls in jszip, which Playwright's module loader
 * rejects ("Unexpected module status 3"). A static import of it anywhere under
 * `src/` makes `import ... from '@emiljs/cli'` crash inside a Playwright
 * worker, so it must only ever be loaded with a dynamic `import()` on the pptx
 * export path.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(dir, entry.name))
      : entry.name.endsWith('.ts')
        ? [join(dir, entry.name)]
        : [],
  );
}

describe('pptxgenjs is loaded lazily (#512)', () => {
  test('no file under src/ imports it statically', () => {
    const staticImport =
      /^\s*(?:import|export)\s(?!type\b)[^;]*?\sfrom\s+['"]pptxgenjs['"]/ms;
    const offenders = sourceFiles(srcDir).filter((file) =>
      staticImport.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  test('the pptx export still loads it through a dynamic import()', () => {
    const source = readFileSync(join(srcDir, 'export', 'pptx.ts'), 'utf8');
    expect(source).toMatch(/import\(\s*['"]pptxgenjs['"]\s*\)/);
  });
});
