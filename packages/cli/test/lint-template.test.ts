import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  lintTemplate,
  lintTemplateFile,
} from '../src/commands/lint-template.js';
import { newThemePackage } from '../src/commands/new.js';

// The base layers come from the built `@emiljs/themes` and `@emiljs/core`.
function built(): boolean {
  try {
    return (
      existsSync(
        fileURLToPath(import.meta.resolve('@emiljs/themes/base/rules.css')),
      ) &&
      existsSync(fileURLToPath(import.meta.resolve('@emiljs/core/base.css')))
    );
  } catch {
    return false;
  }
}

const tmp = () => mkdtempSync(join(tmpdir(), 'emiljs-lint-template-'));
const slide = (fm: string, body = '## {placeholder="Title"}') =>
  `---\n${fm}\n---\n\n${body}\n`;
const doc = (body: string) => `---\n---\n\n${body}`;

describe.skipIf(!built())('lint-template', () => {
  test('a clean template has no findings', () => {
    const t = doc(
      `${slide('layout-name: "A"\nvariant: title')}\n***\n\n${slide('layout-name: "B"')}`,
    );
    expect(lintTemplate({ template: t })).toEqual([]);
  });

  test('duplicate layout names are an error', () => {
    const t = doc(
      `${slide('layout-name: "A"')}\n***\n\n${slide('layout-name: "A"')}`,
    );
    const f = lintTemplate({ template: t });
    expect(f.map((x) => x.rule)).toEqual(['duplicate-layout-name']);
    expect(f[0]!.severity).toBe('error');
  });

  test('no layouts and unnamed slides', () => {
    expect(
      lintTemplate({ template: 'Just text.\n' }).map((f) => f.rule),
    ).toEqual(['missing-layout-name', 'no-layouts']);
  });

  test('an undefined variant is reported unless the theme styles it', () => {
    const t = doc(slide('layout-name: "A"\nvariant: sunrise'));
    expect(lintTemplate({ template: t }).map((f) => f.rule)).toEqual([
      'unknown-variant',
    ]);
    const css = '[data-variant~="sunrise"] h1 { color: red; }';
    expect(lintTemplate({ template: t, css })).toEqual([]);
  });

  test('an unknown style token is an error', () => {
    const t = doc(slide('layout-name: "A"\nstyle:\n  bg: "#fff"\n  nope: 1'));
    const f = lintTemplate({ template: t });
    expect(f.map((x) => x.rule)).toEqual(['unknown-style-token']);
    expect(f[0]!.message).toContain('"nope"');
  });

  test('a class the loaded CSS does not define is reported', () => {
    const t = doc(slide('layout-name: "A"', ':::: {.columns .hero}\nx\n::::'));
    expect(lintTemplate({ template: t }).map((f) => f.message)).toEqual([
      expect.stringContaining('".hero"'),
    ]);
    expect(lintTemplate({ template: t, css: '.hero { color: red; }' })).toEqual(
      [],
    );
  });

  test('theme: references are checked against the assets directory', () => {
    const dir = tmp();
    mkdirSync(join(dir, 'fonts'));
    writeFileSync(join(dir, 'pear.jpg'), '');
    const t = doc(
      `${slide('layout-name: "A"', '![x](theme:pear.jpg)')}\n***\n\n${slide('layout-name: "B"', '![x](theme:gone.jpg)')}`,
    );
    const css = '@font-face { src: url(theme:fonts/missing.woff2); }';
    const f = lintTemplate({ template: t, css, assetsDir: dir });
    expect(f.map((x) => x.message)).toEqual([
      expect.stringContaining('theme:gone.jpg'),
      expect.stringContaining('theme:fonts/missing.woff2'),
    ]);
  });
});

describe('new theme-package', () => {
  test('writes the package files and refuses to overwrite', () => {
    const dir = tmp();
    const written = newThemePackage('sunrise', { dir });
    for (const f of [
      'package.json',
      'sunrise.css',
      'sunrise.template.md',
      'sunrise.assets/fonts/.gitkeep',
    ]) {
      expect(written).toContain(join(dir, 'sunrise', f));
    }
    expect(() => newThemePackage('sunrise', { dir })).toThrow(/already exists/);
    expect(() => newThemePackage('default', { dir })).toThrow(/bundled/);
  });

  test.skipIf(!built())('the scaffold lints clean', () => {
    const dir = tmp();
    newThemePackage('sunrise', { dir });
    expect(lintTemplateFile(join(dir, 'sunrise', 'sunrise.css'))).toEqual([]);
  });
});
