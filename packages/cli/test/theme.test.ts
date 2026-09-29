import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  aspectPrintCss,
  normalizeTheme,
  resolveThemeCss,
} from '../src/theme.js';

// Bundled-name resolution reads `@emiljs/themes/dist/themes/*.css`, which exists
// only after `pnpm -r build`. Like build.test.ts, gate those cases so they run
// post-build (locally + the CI gates job) and skip in the pre-build unit stage.
let bundledReady = false;
try {
  bundledReady = existsSync(
    fileURLToPath(import.meta.resolve('@emiljs/themes/themes/default.css')),
  );
} catch {
  bundledReady = false;
}

describe('normalizeTheme', () => {
  test('defaults to the light default theme when unset', () => {
    expect(normalizeTheme(undefined)).toEqual(['default']);
    expect(normalizeTheme([])).toEqual(['default']);
  });

  test('normalizes a scalar to a one-element list; a list is literal', () => {
    expect(normalizeTheme('dark')).toEqual(['dark']);
    expect(normalizeTheme(['dark', './x.css'])).toEqual(['dark', './x.css']);
  });
});

describe('resolveThemeCss', () => {
  const cwd = process.cwd();

  test.skipIf(!bundledReady)(
    'resolves a bundled name to its compiled CSS',
    () => {
      const css = resolveThemeCss('default', cwd);
      expect(css).toContain('--emiljs-bg');
      expect(css).toContain('.emiljs');
    },
  );

  test.skipIf(!bundledReady)(
    'a list layers sources in written order (last wins)',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      writeFileSync(join(dir, 'over.css'), '.emiljs{--emiljs-bg:#000}');
      const css = resolveThemeCss(['default', './over.css'], dir);
      expect(css.indexOf('--emiljs-accent')).toBeLessThan(
        css.indexOf('--emiljs-bg:#000'),
      );
    },
  );

  test.skipIf(!bundledReady)('reads a local plain-CSS theme source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
    writeFileSync(join(dir, 'brand.css'), '.emiljs{color:red}');
    const css = resolveThemeCss('./brand.css', dir);
    expect(css).toContain('color:red');
  });

  test.skipIf(!bundledReady)(
    'the bundled class vocabulary is injected by default (issue #74)',
    () => {
      const css = resolveThemeCss('default', cwd);
      expect(css).toContain('.emiljs .slide.top-left');
      expect(css).toContain('.emiljs .slide img.fit-cover');
    },
  );

  test.skipIf(!bundledReady)(
    'the bundled class vocabulary is skipped when opted out (issue #74)',
    () => {
      const css = resolveThemeCss('default', cwd, false);
      expect(css).not.toContain('.emiljs .slide.top-left');
      expect(css).not.toContain('.emiljs .slide img.fit-cover');
      // The shared rules + default token layer are never optional.
      expect(css).toContain('--emiljs-font-family');
      expect(css).toContain('.emiljs .slide');
    },
  );

  test.skipIf(!bundledReady)(
    'a non-default theme still gets the shared rules + default token fallbacks',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      // An override-only theme, like the bundled dark/editorial themes: it sets
      // only its palette, relying on the always-loaded rules + default layer for
      // everything else (typography, spacing, ...).
      writeFileSync(join(dir, 'palette-only.css'), '.emiljs{--emiljs-bg:#000}');
      const css = resolveThemeCss('./palette-only.css', dir);
      expect(css).toContain('--emiljs-font-family'); // from the always-loaded default layer
      expect(css).toContain('.emiljs .slide'); // from the always-loaded shared rules
      expect(css).toContain('--emiljs-bg:#000'); // the requested override itself
    },
  );

  test('throws a clear error for an unresolvable bare word (typo)', () => {
    expect(() => resolveThemeCss('drak', cwd)).toThrow(/Cannot resolve theme/);
  });
});

describe('aspectPrintCss', () => {
  test('is empty when aspect is unset', () => {
    expect(aspectPrintCss(undefined)).toBe('');
  });

  test('emits a print @page size tracking the ratio', () => {
    expect(aspectPrintCss(16 / 9)).toContain('@page');
    expect(aspectPrintCss(16 / 9)).toContain('13.333in 7.5');
  });
});
