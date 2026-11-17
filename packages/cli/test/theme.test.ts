import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  aspectPrintCss,
  normalizeTheme,
  resolveTemplateDeck,
  resolveThemeAssetPath,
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

describe('resolveTemplateDeck (SPEC A27, issue #271)', () => {
  const cwd = process.cwd();
  // Frontmatter keeps its original text (issue #350), so a value may or may not be quoted.
  const layoutName = (name: string, flags = 'm') =>
    new RegExp(`layout-name: "?${name}"?$`, flags);

  test.skipIf(!bundledReady)(
    'resolves a bundled theme name to its own layout-skeleton deck, baseline included',
    () => {
      const md = resolveTemplateDeck('default', cwd);
      expect(md).toMatch(layoutName('Title'));
      expect(md).toMatch(layoutName('Quote'));
    },
  );

  test.skipIf(!bundledReady)(
    'a local theme with no sibling .template.md falls back to shared.template.md as-is',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      writeFileSync(join(dir, 'brand.css'), '.emiljs{color:red}');
      const md = resolveTemplateDeck('./brand.css', dir);
      expect(md).toContain('layout-name: "Title"');
    },
  );

  test.skipIf(!bundledReady)(
    "a local theme's own sibling .template.md is layered on top of the shared baseline (issue #279): its own skeletons win, but the baseline still fills in everything it doesn't define",
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      writeFileSync(join(dir, 'brand.css'), '.emiljs{color:red}');
      writeFileSync(
        join(dir, 'brand.template.md'),
        '---\n---\n\n---\nlayout-name: "Custom"\n---\n\n# Custom\n',
      );
      const md = resolveTemplateDeck('./brand.css', dir);
      expect(md).toMatch(layoutName('Custom'));
      expect(md).toMatch(layoutName('Title'));
    },
  );

  test.skipIf(!bundledReady)(
    "a local theme's own skeleton with the same name as a baseline one replaces it instead of duplicating it",
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      writeFileSync(join(dir, 'brand.css'), '.emiljs{color:red}');
      writeFileSync(
        join(dir, 'brand.template.md'),
        '---\n---\n\n---\nlayout-name: "Title"\n---\n\n# Branded title\n',
      );
      const md = resolveTemplateDeck('./brand.css', dir);
      expect(md.match(layoutName('Title', 'gm'))).toHaveLength(1);
      expect(md).toContain('# Branded title');
      expect(md).not.toContain('Click to add subtitle'); // only the baseline Title skeleton has this line
    },
  );

  test.skipIf(!bundledReady)(
    "a deck-local <deck>.template.md replaces the theme's and the baseline's layouts entirely",
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      const local =
        '---\n---\n\n---\nlayout-name: "Only"\n---\n\n# Only layout\n';
      writeFileSync(join(dir, 'talk.template.md'), local);
      const md = resolveTemplateDeck('default', dir, undefined, 'talk.md');
      expect(md).toBe(local);
      expect(md).not.toContain('layout-name: Title');
    },
  );

  test.skipIf(!bundledReady)(
    'a deck-local template with no named layout, or for another deck, is ignored',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      writeFileSync(join(dir, 'talk.template.md'), '# Not a layout\n');
      writeFileSync(
        join(dir, 'other.template.md'),
        '---\nlayout-name: "Only"\n---\n\n# Only\n',
      );
      const md = resolveTemplateDeck('default', dir, undefined, 'talk.md');
      expect(md).toMatch(layoutName('Title'));
      expect(md).not.toMatch(layoutName('Only'));
    },
  );

  test.skipIf(!bundledReady)(
    'a layered theme list resolves the last (cascade-active) source, still merged with the baseline',
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-'));
      writeFileSync(join(dir, 'over.css'), '.emiljs{color:red}');
      writeFileSync(
        join(dir, 'over.template.md'),
        '---\n---\n\n---\nlayout-name: "Override"\n---\n\n# Override\n',
      );
      const md = resolveTemplateDeck(['default', './over.css'], dir);
      expect(md).toMatch(layoutName('Override'));
      expect(md).toMatch(layoutName('Title'));
    },
  );
});

describe('resolveThemeAssetPath (issue #270)', () => {
  const cwd = process.cwd();

  test.skipIf(!bundledReady)(
    "resolves a theme:<ref> against the bundled default theme's own assets/ directory",
    () => {
      const abs = resolveThemeAssetPath(
        'default',
        cwd,
        'placeholder-photo.jpg',
      );
      expect(abs).toBeDefined();
      expect(existsSync(abs!)).toBe(true);
      expect(abs).toContain('default.assets');
    },
  );

  test.skipIf(!bundledReady)(
    'returns undefined for a ref the active theme has no matching asset for',
    () => {
      expect(
        resolveThemeAssetPath('default', cwd, 'does-not-exist.jpg'),
      ).toBeUndefined();
    },
  );

  test('returns undefined for a bundled theme with no assets/ directory at all', () => {
    expect(
      resolveThemeAssetPath('dark', cwd, 'placeholder-photo.jpg'),
    ).toBeUndefined();
  });

  test('resolves against a local theme source’s sibling <name>.assets/ directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-assets-'));
    writeFileSync(join(dir, 'brand.css'), '.emiljs{color:red}');
    mkdirSync(join(dir, 'brand.assets'));
    writeFileSync(join(dir, 'brand.assets', 'logo.png'), 'fake-png');
    expect(resolveThemeAssetPath('./brand.css', dir, 'logo.png')).toBe(
      join(dir, 'brand.assets', 'logo.png'),
    );
  });

  test('a layered theme list falls back to an earlier source when the active one lacks the ref (issue #269)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-assets-'));
    writeFileSync(join(dir, 'base.css'), '.emiljs{color:red}');
    mkdirSync(join(dir, 'base.assets'));
    writeFileSync(join(dir, 'base.assets', 'font.woff2'), 'fake');
    writeFileSync(join(dir, 'over.css'), '.emiljs{color:blue}');
    expect(
      resolveThemeAssetPath(['./base.css', './over.css'], dir, 'font.woff2'),
    ).toBe(join(dir, 'base.assets', 'font.woff2'));
  });

  test('a layered theme list prefers the last (active) source when both have the ref', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-theme-assets-'));
    writeFileSync(join(dir, 'over.css'), '.emiljs{color:red}');
    mkdirSync(join(dir, 'over.assets'));
    writeFileSync(join(dir, 'over.assets', 'logo.png'), 'fake-png');
    expect(
      resolveThemeAssetPath(['default', './over.css'], dir, 'logo.png'),
    ).toBe(join(dir, 'over.assets', 'logo.png'));
  });

  test('returns undefined when no theme source resolves at all', () => {
    expect(resolveThemeAssetPath('drak', cwd, 'logo.png')).toBeUndefined();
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
