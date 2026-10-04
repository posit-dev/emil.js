import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  copyThemeRefs,
  extractThemeRefs,
  inlineThemeRefs,
  themeAssetOutPath,
} from '../src/export/themeAssets.js';

describe('extractThemeRefs', () => {
  test('finds a theme: ref in an <img src>', () => {
    expect(extractThemeRefs('<img src="theme:pear.jpg" alt="">')).toEqual([
      'pear.jpg',
    ]);
  });

  test('finds a theme: ref inside a CSS url(...)', () => {
    expect(
      extractThemeRefs('<section style="--slide-bg: url(theme:bg.jpg)">'),
    ).toEqual(['bg.jpg']);
  });

  test('dedupes and sorts repeated refs', () => {
    expect(
      extractThemeRefs(
        '<img src="theme:b.jpg"><img src="theme:a.jpg"><img src="theme:b.jpg">',
      ),
    ).toEqual(['a.jpg', 'b.jpg']);
  });

  test('is empty when there are no theme: refs', () => {
    expect(extractThemeRefs('<img src="assets/pear.jpg">')).toEqual([]);
  });
});

describe('inlineThemeRefs', () => {
  test('replaces a resolvable ref with a data: URI', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-assets-'));
    const abs = join(dir, 'pear.jpg');
    writeFileSync(abs, 'fake-jpg-bytes');
    const { html, missing } = inlineThemeRefs(
      '<img src="theme:pear.jpg">',
      (ref) => (ref === 'pear.jpg' ? abs : undefined),
    );
    expect(html).toContain('src="data:image/jpeg;base64,');
    expect(missing).toEqual([]);
  });

  test('leaves an unresolvable ref untouched and reports it', () => {
    const { html, missing } = inlineThemeRefs(
      '<img src="theme:missing.jpg">',
      () => undefined,
    );
    expect(html).toBe('<img src="theme:missing.jpg">');
    expect(missing).toEqual([{ ref: 'missing.jpg' }]);
  });
});

describe('copyThemeRefs', () => {
  test('rewrites a resolvable ref via copyInto and copies nothing itself', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-assets-'));
    const abs = join(dir, 'pear.jpg');
    writeFileSync(abs, 'fake-jpg-bytes');
    const copied: string[] = [];
    const { html, missing } = copyThemeRefs(
      '<img src="theme:pear.jpg">',
      (ref) => (ref === 'pear.jpg' ? abs : undefined),
      (from, ref) => {
        copied.push(`${from}->${ref}`);
        return `theme-assets/${ref}`;
      },
    );
    expect(html).toBe('<img src="theme-assets/pear.jpg">');
    expect(copied).toEqual([`${abs}->pear.jpg`]);
    expect(missing).toEqual([]);
  });

  test('leaves an unresolvable ref untouched and reports it', () => {
    const { html, missing } = copyThemeRefs(
      '<img src="theme:missing.jpg">',
      () => undefined,
      () => 'unused',
    );
    expect(html).toBe('<img src="theme:missing.jpg">');
    expect(missing).toEqual([{ ref: 'missing.jpg' }]);
  });
});

describe('themeAssetOutPath', () => {
  test('flattens a ref under <outDir>/theme-assets/', () => {
    expect(themeAssetOutPath('/out', 'sub/pear.jpg')).toBe(
      join('/out', 'theme-assets', 'sub/pear.jpg'),
    );
  });
});
