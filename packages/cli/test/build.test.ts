import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { build } from '../src/commands/build.js';
import type { ExportPage } from '../src/export/browser.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { tryPlaywrightDriver } from './helpers/playwright-driver.js';

// build() copies core's base.css and the runtime bundle from their dist. Those
// exist only after `pnpm -r build`, so this integration test runs when the
// workspace is built (locally, and the Phase H CI job) and is skipped in the
// pre-build unit stage.
const ready = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

function scaffoldDeck(): { input: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
  writeFileSync(
    join(dir, 'deck.md'),
    '---\ntitle: T\n---\n\n# One\n\n***\n\n---\nbackground: url(assets/bg.svg)\n---\n\n# Two\n',
  );
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'bg.svg'), '<svg/>');
  return { input: join(dir, 'deck.md'), out: join(dir, 'dist') };
}

describe.skipIf(!ready)('build', () => {
  test('writes a deck-enabled multi-file build (default mode)', () => {
    const { input, out } = scaffoldDeck();
    const outFile = build(input, { out });
    expect(outFile).toBe(join(out, 'index.html'));

    const html = readFileSync(outFile, 'utf8');
    expect(html).toContain('class="emiljs"');
    expect(html).toContain('data-mode="scroll"'); // static baseline
    expect(html).toContain('<link rel="stylesheet" href="emiljs.css">');
    expect(html).toContain('<script src="emiljs-runtime.js"></script>');

    expect(existsSync(join(out, 'emiljs.css'))).toBe(true);
    expect(existsSync(join(out, 'emiljs-runtime.js'))).toBe(true);
    expect(existsSync(join(out, 'assets', 'bg.svg'))).toBe(true);
  });

  describe('runtime options from frontmatter', () => {
    const optionsOf = (frontmatter: string): Record<string, unknown> => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-options-'));
      writeFileSync(
        join(dir, 'deck.md'),
        `${frontmatter}# One\n\n***\n\n# Two\n`,
      );
      const html = readFileSync(
        build(join(dir, 'deck.md'), { out: join(dir, 'dist') }),
        'utf8',
      );
      const match = /window\.__EMILJS_OPTIONS__ = (\{.*?\})<\/script>/.exec(
        html,
      );
      return JSON.parse(match![1]!) as Record<string, unknown>;
    };

    test('autoplay is in seconds and loop turns on wrapping', () => {
      expect(optionsOf('---\nautoplay: 4\nloop: true\n---\n\n')).toEqual({
        autoplay: 4000,
        loop: true,
      });
    });

    test('loop is off unless asked for', () => {
      expect(optionsOf('---\ntitle: T\n---\n\n')).toEqual({});
      expect(optionsOf('---\nloop: false\n---\n\n')).toEqual({});
    });
  });

  describe('speaker notes (SPEC A42)', () => {
    const notesDeck = (frontmatter = ''): { input: string; out: string } => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-notes-'));
      writeFileSync(
        join(dir, 'deck.md'),
        `${frontmatter}# One\n\n::: notes\nPrivate remark.\n:::\n`,
      );
      return { input: join(dir, 'deck.md'), out: join(dir, 'dist') };
    };

    test('notes ship hidden by default', () => {
      const { input, out } = notesDeck();
      const html = readFileSync(build(input, { out }), 'utf8');
      expect(html).toContain('<aside class="emiljs-notes" hidden="hidden"');
      expect(html).toContain('Private remark.');
    });

    test('notes: false in the frontmatter and notes: false as an option both strip them', () => {
      const fm = notesDeck('---\nnotes: false\n---\n\n');
      expect(
        readFileSync(build(fm.input, { out: fm.out }), 'utf8'),
      ).not.toContain('Private remark.');
      const flag = notesDeck();
      expect(
        readFileSync(
          build(flag.input, { out: flag.out, notes: false }),
          'utf8',
        ),
      ).not.toContain('Private remark.');
    });

    test('show-notes shows them on the slide', () => {
      const { input, out } = notesDeck('---\nshow-notes: true\n---\n\n');
      const html = readFileSync(build(input, { out }), 'utf8');
      expect(html).toContain('<aside class="emiljs-notes"');
      expect(html).not.toContain('hidden="hidden"');
    });
  });

  test('--mode scroll omits the runtime; --mode print emits print', () => {
    const a = scaffoldDeck();
    const scrollHtml = readFileSync(
      build(a.input, { out: a.out, mode: 'scroll' }),
      'utf8',
    );
    expect(scrollHtml).toContain('data-mode="scroll"');
    expect(scrollHtml).not.toContain('emiljs-runtime.js');
    expect(existsSync(join(a.out, 'emiljs-runtime.js'))).toBe(false);

    const b = scaffoldDeck();
    const printHtml = readFileSync(
      build(b.input, { out: b.out, mode: 'print' }),
      'utf8',
    );
    expect(printHtml).toContain('data-mode="print"');
    expect(printHtml).not.toContain('emiljs-runtime.js');
  });

  test('--self-contained inlines CSS, runtime, and assets into one file', () => {
    const { input, out } = scaffoldDeck();
    const outFile = build(input, { out, selfContained: true });
    const html = readFileSync(outFile, 'utf8');

    // No external references remain: CSS inlined as <style>, runtime as inline
    // <script>, the small bg.svg asset as a data URI.
    expect(html).not.toContain('<link rel="stylesheet"');
    expect(html).not.toContain('src="emiljs-runtime.js"');
    expect(html).toContain('data:image/svg+xml;base64,');
    expect(html).toContain('<style>'); // base + theme inlined
    expect(html).toContain('window.__EMILJS_OPTIONS__'); // deck-mode runtime kept

    // The build directory is a single file when everything inlined.
    expect(existsSync(join(out, 'emiljs.css'))).toBe(false);
    expect(existsSync(join(out, 'emiljs-runtime.js'))).toBe(false);
    expect(existsSync(join(out, 'assets'))).toBe(false);
  });

  test('`vocabulary: false` frontmatter opts a build out of the bundled class vocabulary (issue #74)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
    writeFileSync(
      join(dir, 'deck.md'),
      '---\ntitle: T\nvocabulary: false\n---\n\n# One\n',
    );
    const out = join(dir, 'dist');
    build(join(dir, 'deck.md'), { out });

    const themeCss = readFileSync(join(out, 'theme.css'), 'utf8');
    expect(themeCss).not.toContain('.emiljs .slide.top-left');
    expect(themeCss).not.toContain('.emiljs .slide img.fit-cover');
    // The shared rules + default token layer are never optional.
    expect(themeCss).toContain('--emiljs-font-family');
  });

  test('--self-contained leaves over-limit assets external and keeps them on disk', () => {
    const { input, out } = scaffoldDeck();
    build(input, { out, selfContained: true, assetInlineLimit: 1 });
    // bg.svg exceeds the 1-byte limit, so it stays a file reference on disk.
    expect(existsSync(join(out, 'assets', 'bg.svg'))).toBe(true);
  });

  test('contract SPEC A25: a deck with an unfilled placeholder warns at build time but still ships', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
    writeFileSync(
      join(dir, 'deck.md'),
      '---\ntitle: T\n---\n\n# {placeholder="Click to add a title"}\n',
    );
    const out = join(dir, 'dist');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const outFile = build(join(dir, 'deck.md'), { out });
      expect(existsSync(outFile)).toBe(true);
      const html = readFileSync(outFile, 'utf8');
      expect(html).toContain('data-emiljs-placeholder="true"');
      expect(
        warn.mock.calls.some(([msg]) =>
          String(msg).includes('1 unfilled placeholder(s)'),
        ),
      ).toBe(true);
      expect(
        warn.mock.calls.some(([msg]) =>
          String(msg).includes('Click to add a title'),
        ),
      ).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  test('a deck with no placeholders warns about nothing', () => {
    const { input, out } = scaffoldDeck();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      build(input, { out });
      expect(
        warn.mock.calls.some(([msg]) =>
          String(msg).includes('unfilled placeholder'),
        ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  describe('issue #227: fonts: frontmatter (SPEC A31)', () => {
    function scaffoldFontDeck(fonts: string): { input: string; out: string } {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
      writeFileSync(
        join(dir, 'deck.md'),
        `---\ntitle: T\nfonts:\n${fonts}\n---\n\n# One\n`,
      );
      mkdirSync(join(dir, 'fonts'));
      writeFileSync(join(dir, 'fonts', 'a.woff2'), 'woff2-bytes');
      return { input: join(dir, 'deck.md'), out: join(dir, 'dist') };
    }
    const decl = '  - family: Acme\n    src: fonts/a.woff2';

    test('linked: emits @font-face into theme.css and copies the font file', () => {
      const { input, out } = scaffoldFontDeck(decl);
      build(input, { out });
      const css = readFileSync(join(out, 'theme.css'), 'utf8');
      expect(css).toContain('@font-face');
      expect(css).toContain('font-family: "Acme";');
      expect(css).toContain('url("fonts/a.woff2") format("woff2")');
      expect(existsSync(join(out, 'fonts', 'a.woff2'))).toBe(true);
    });

    test('--self-contained inlines the font as a data URI and ships no font file', () => {
      const { input, out } = scaffoldFontDeck(decl);
      const html = readFileSync(
        build(input, { out, selfContained: true }),
        'utf8',
      );
      expect(html).toContain('url("data:font/woff2;base64,');
      expect(existsSync(join(out, 'fonts'))).toBe(false);
    });

    test('--self-contained keeps an over-limit font on disk, external', () => {
      const { input, out } = scaffoldFontDeck(decl);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const html = readFileSync(
          build(input, { out, selfContained: true, assetInlineLimit: 1 }),
          'utf8',
        );
        expect(html).toContain('url("fonts/a.woff2")');
        expect(existsSync(join(out, 'fonts', 'a.woff2'))).toBe(true);
      } finally {
        warn.mockRestore();
      }
    });

    test('a theme:<ref> font src is copied (linked) and inlined (self-contained)', () => {
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
      writeFileSync(
        join(dir, 'deck.md'),
        '---\ntitle: T\ntheme: default\nfonts:\n  - family: T\n    src: theme:placeholder-photo.woff2\n---\n\n# One\n',
      );
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        // The default theme ships no such font, so it is reported, not fatal.
        const out = join(dir, 'dist');
        build(join(dir, 'deck.md'), { out });
        expect(readFileSync(join(out, 'theme.css'), 'utf8')).toContain(
          'theme:placeholder-photo.woff2',
        );
        expect(
          warn.mock.calls.some(([msg]) =>
            String(msg).includes('theme: asset reference'),
          ),
        ).toBe(true);
      } finally {
        warn.mockRestore();
      }
    });

    test('warns, without failing, about a non-woff2 font and a missing file', () => {
      const { input, out } = scaffoldFontDeck(
        `${decl}\n  - family: Bad\n    src: fonts/b.ttf\n  - family: Gone\n    src: fonts/gone.woff2`,
      );
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        build(input, { out });
        const msgs = warn.mock.calls.map(([m]) => String(m));
        expect(msgs.some((m) => m.includes('"Bad"'))).toBe(true);
        expect(msgs.some((m) => m.includes('fonts/gone.woff2 not found'))).toBe(
          true,
        );
        const css = readFileSync(join(out, 'theme.css'), 'utf8');
        expect(css).not.toContain('"Bad"');
      } finally {
        warn.mockRestore();
      }
    });

    describe('issue #269: a theme bundles its own fonts', () => {
      function scaffoldThemeFontDeck(theme: string): {
        input: string;
        out: string;
      } {
        const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
        writeFileSync(
          join(dir, 'brand.css'),
          '@font-face { font-family: "Brand"; src: url(theme:fonts/brand.woff2) format("woff2"); }\n' +
            ".emiljs { --emiljs-header-font-family: 'Brand', serif; }",
        );
        mkdirSync(join(dir, 'brand.assets', 'fonts'), { recursive: true });
        writeFileSync(
          join(dir, 'brand.assets', 'fonts', 'brand.woff2'),
          'woff2-bytes',
        );
        writeFileSync(join(dir, 'over.css'), '.emiljs { color: red; }');
        writeFileSync(
          join(dir, 'deck.md'),
          `---\ntitle: T\ntheme: ${theme}\n---\n\n# One\n`,
        );
        return { input: join(dir, 'deck.md'), out: join(dir, 'dist') };
      }

      test('linked: copies the theme font into theme-assets/ and points @font-face at it', () => {
        const { input, out } = scaffoldThemeFontDeck('./brand.css');
        build(input, { out });
        const css = readFileSync(join(out, 'theme.css'), 'utf8');
        expect(css).toContain('url(theme-assets/fonts/brand.woff2)');
        expect(css).not.toContain('theme:fonts');
        expect(
          existsSync(join(out, 'theme-assets', 'fonts', 'brand.woff2')),
        ).toBe(true);
      });

      test('--self-contained inlines the theme font as a data URI', () => {
        const { input, out } = scaffoldThemeFontDeck('./brand.css');
        const html = readFileSync(
          build(input, { out, selfContained: true }),
          'utf8',
        );
        expect(html).toContain('url(data:font/woff2;base64,');
        expect(html).not.toContain('theme:fonts');
      });

      test('a font from an earlier layered theme still resolves under a later one', () => {
        const { input, out } = scaffoldThemeFontDeck(
          '[./brand.css, ./over.css]',
        );
        build(input, { out });
        expect(
          existsSync(join(out, 'theme-assets', 'fonts', 'brand.woff2')),
        ).toBe(true);
      });
    });

    test('a deck with no fonts: emits no @font-face', () => {
      const { input, out } = scaffoldDeck();
      build(input, { out });
      expect(readFileSync(join(out, 'theme.css'), 'utf8')).not.toContain(
        '@font-face',
      );
    });
  });

  test('issue #270: a theme:<ref> in a deck resolves against the active (bundled default) theme’s own assets, copied into theme-assets/', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
    writeFileSync(
      join(dir, 'deck.md'),
      '---\ntitle: T\ntheme: default\n---\n\n![a default picture](theme:placeholder-photo.jpg)\n',
    );
    const out = join(dir, 'dist');
    const outFile = build(join(dir, 'deck.md'), { out });
    const html = readFileSync(outFile, 'utf8');
    expect(html).toContain('src="theme-assets/placeholder-photo.jpg"');
    expect(existsSync(join(out, 'theme-assets', 'placeholder-photo.jpg'))).toBe(
      true,
    );
  });

  test('issue #270: --self-contained inlines a theme:<ref> as a data URI too', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
    writeFileSync(
      join(dir, 'deck.md'),
      '---\ntitle: T\ntheme: default\n---\n\n![a default picture](theme:placeholder-photo.jpg)\n',
    );
    const out = join(dir, 'dist');
    const outFile = build(join(dir, 'deck.md'), { out, selfContained: true });
    const html = readFileSync(outFile, 'utf8');
    expect(html).toContain('src="data:image/jpeg;base64,');
    expect(html).not.toContain('theme:placeholder-photo.jpg');
  });

  test('issue #270: a theme:<ref> the active theme has no asset for warns but still ships', () => {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
    writeFileSync(
      join(dir, 'deck.md'),
      '---\ntitle: T\ntheme: default\n---\n\n![missing](theme:does-not-exist.jpg)\n',
    );
    const out = join(dir, 'dist');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const outFile = build(join(dir, 'deck.md'), { out });
      expect(existsSync(outFile)).toBe(true);
      expect(
        warn.mock.calls.some(([msg]) =>
          String(msg).includes('theme:does-not-exist.jpg'),
        ),
      ).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });
});

// Browser-gated: confirms a theme:<ref> image actually *loads* on a real
// rendered page (img.complete + a real decoded width), not just that the
// right path/data URI string landed in the output HTML — the string-level
// assertions above can't tell a correctly-formed data URI from one with
// truncated/garbled bytes, or a copied-in relative path that happens to
// 404 from the served root.
describe.skipIf(!ready)(
  'theme: asset rendering (issue #270, browser-gated)',
  () => {
    test('a resolvable theme:<ref> renders as a real, loaded image (linked build)', async () => {
      const driver = await tryPlaywrightDriver();
      if (!driver) return; // Playwright/Chromium not available; skip.
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
      writeFileSync(
        join(dir, 'deck.md'),
        '---\ntitle: T\ntheme: default\n---\n\n![pic](theme:placeholder-photo.jpg)\n',
      );
      const outFile = build(join(dir, 'deck.md'), { out: join(dir, 'dist') });

      const loaded = await driver.withPage(
        pathToFileURL(outFile).href,
        (page) =>
          page.evaluate(() => {
            const img = document.querySelector('img');
            return {
              found: img != null,
              complete: img?.complete ?? false,
              naturalWidth: img?.naturalWidth ?? 0,
            };
          }),
      );
      expect(loaded).toEqual({
        found: true,
        complete: true,
        naturalWidth: 800,
      });
    }, 30_000);

    test('a resolvable theme:<ref> renders as a real, loaded image (--self-contained)', async () => {
      const driver = await tryPlaywrightDriver();
      if (!driver) return;
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
      writeFileSync(
        join(dir, 'deck.md'),
        '---\ntitle: T\ntheme: default\n---\n\n![pic](theme:placeholder-photo.jpg)\n',
      );
      const outFile = build(join(dir, 'deck.md'), {
        out: join(dir, 'dist'),
        selfContained: true,
      });

      const loaded = await driver.withPage(
        pathToFileURL(outFile).href,
        (page) =>
          page.evaluate(() => {
            const img = document.querySelector('img');
            return {
              complete: img?.complete ?? false,
              naturalWidth: img?.naturalWidth ?? 0,
            };
          }),
      );
      expect(loaded).toEqual({ complete: true, naturalWidth: 800 });
    }, 30_000);

    // A real OFL font (test/fixtures/fonts/, Press Start 2P) so the browser
    // actually decodes it: fake bytes would register the face but never load.
    describe('a theme-bundled font (issue #269) really loads', () => {
      const fontFile = fileURLToPath(
        new URL('./fixtures/fonts/press-start-2p.woff2', import.meta.url),
      );

      function scaffold(): string {
        const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
        writeFileSync(
          join(dir, 'brand.css'),
          '@font-face { font-family: "PS2P"; src: url(theme:fonts/ps2p.woff2) format("woff2"); }',
        );
        mkdirSync(join(dir, 'brand.assets', 'fonts'), { recursive: true });
        copyFileSync(
          fontFile,
          join(dir, 'brand.assets', 'fonts', 'ps2p.woff2'),
        );
        writeFileSync(
          join(dir, 'deck.md'),
          '---\ntitle: T\ntheme: ./brand.css\n---\n\n# Hi\n',
        );
        return dir;
      }

      const check = (page: ExportPage) =>
        page.evaluate(async () => {
          const font = '16px "PS2P"';
          await document.fonts.load(font);
          return document.fonts.check(font);
        });

      test('linked build', async () => {
        const driver = await tryPlaywrightDriver();
        if (!driver) return;
        const dir = scaffold();
        const outFile = build(join(dir, 'deck.md'), { out: join(dir, 'dist') });
        expect(await driver.withPage(pathToFileURL(outFile).href, check)).toBe(
          true,
        );
      }, 30_000);

      test('--self-contained build', async () => {
        const driver = await tryPlaywrightDriver();
        if (!driver) return;
        const dir = scaffold();
        const outFile = build(join(dir, 'deck.md'), {
          out: join(dir, 'dist'),
          selfContained: true,
        });
        expect(await driver.withPage(pathToFileURL(outFile).href, check)).toBe(
          true,
        );
      }, 30_000);
    });

    test('a theme:<ref> the active theme has no asset for renders as a broken image, not silently something else', async () => {
      const driver = await tryPlaywrightDriver();
      if (!driver) return;
      const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
      writeFileSync(
        join(dir, 'deck.md'),
        '---\ntitle: T\ntheme: default\n---\n\n![pic](theme:does-not-exist.jpg)\n',
      );
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      let outFile: string;
      try {
        outFile = build(join(dir, 'deck.md'), { out: join(dir, 'dist') });
      } finally {
        warn.mockRestore();
      }

      const loaded = await driver.withPage(
        pathToFileURL(outFile!).href,
        (page) =>
          page.evaluate(() => {
            const img = document.querySelector('img');
            return {
              src: img?.getAttribute('src'),
              naturalWidth: img?.naturalWidth ?? 0,
            };
          }),
      );
      expect(loaded.src).toBe('theme:does-not-exist.jpg');
      expect(loaded.naturalWidth).toBe(0);
    }, 30_000);
  },
);
