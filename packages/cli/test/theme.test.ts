import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  aspectPrintCss,
  normalizeTheme,
  resolveThemeCss,
} from '../src/theme.js';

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

  test('resolves a bundled name to its compiled CSS', () => {
    const css = resolveThemeCss('default', cwd);
    expect(css).toContain('--emiljs-bg');
    expect(css).toContain('.emiljs');
  });

  test('a list layers sources in written order (last wins)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
    writeFileSync(join(dir, 'over.css'), '.emiljs{--emiljs-bg:#000}');
    const css = resolveThemeCss(['default', './over.css'], dir);
    expect(css.indexOf('--emiljs-accent')).toBeLessThan(
      css.indexOf('--emiljs-bg:#000'),
    );
  });

  test('compiles a local .scss source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
    writeFileSync(join(dir, 'brand.scss'), '$c: red;\n.emiljs{color:$c}');
    const css = resolveThemeCss('./brand.scss', dir);
    expect(css).toContain('color: red');
  });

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
