import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { buildDeck } from '../src/embed.js';
import { ThemeNotFoundError, toErrorPayload } from '../src/errors.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import type { BuildWarning } from '../src/warnings.js';

// Like build.test.ts: buildDeck needs core's base.css and the runtime bundle,
// which exist only after `pnpm -r build`, so this runs post-build.
const ready = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

/** A deck folder as quarto-cli would leave it: the output goes beside the input. */
function scaffold(deck: string): { dir: string; input: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), 'emiljs-embed-'));
  writeFileSync(join(dir, 'deck.md'), deck);
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'bg.svg'), '<svg/>');
  return { dir, input: join(dir, 'deck.md'), out: join(dir, 'deck.html') };
}

const DECK = '---\ntitle: T\n---\n\n# One\n\n***\n\n![bg](assets/bg.svg)\n';

describe.skipIf(!ready)('buildDeck', () => {
  test('writes exactly outFile, beside the input, with CSS and runtime inlined', () => {
    const { dir, input, out } = scaffold(DECK);
    expect(buildDeck({ input, outFile: out })).toEqual({ outFile: out });

    const html = readFileSync(out, 'utf8');
    expect(html).toContain('class="emiljs"');
    expect(html).not.toContain('<link rel="stylesheet"');
    expect(html).not.toContain('src="emiljs-runtime.js"');
    expect(html).toContain('<style>');
    expect(html).toContain('<script>');
    // Output beside the input is not a copy-onto-itself failure, and it writes
    // nothing but the one file.
    expect(existsSync(join(dir, 'index.html'))).toBe(false);
    expect(existsSync(join(dir, 'emiljs.css'))).toBe(false);
    expect(readFileSync(join(dir, 'assets', 'bg.svg'), 'utf8')).toBe('<svg/>');
  });

  test("assets: 'external' leaves local files as references, 'inline' embeds them", () => {
    const a = scaffold(DECK);
    buildDeck({ input: a.input, outFile: a.out, assets: 'external' });
    const external = readFileSync(a.out, 'utf8');
    expect(external).toContain('assets/bg.svg');
    expect(external).not.toContain('data:image/svg+xml;base64,');

    const b = scaffold(DECK);
    buildDeck({ input: b.input, outFile: b.out, assets: 'inline' });
    const inline = readFileSync(b.out, 'utf8');
    expect(inline).toContain('data:image/svg+xml;base64,');
  });

  test('assetInlineLimit decides which assets inline', () => {
    const small = scaffold(DECK);
    buildDeck({
      input: small.input,
      outFile: small.out,
      assets: 'inline',
      assetInlineLimit: 1,
    });
    expect(readFileSync(small.out, 'utf8')).not.toContain(
      'data:image/svg+xml;base64,',
    );

    const large = scaffold(DECK);
    buildDeck({
      input: large.input,
      outFile: large.out,
      assets: 'inline',
      assetInlineLimit: 1e9,
    });
    expect(readFileSync(large.out, 'utf8')).toContain(
      'data:image/svg+xml;base64,',
    );
  });

  test('reports warnings through onWarning and never writes to the console', () => {
    const { input, out } = scaffold(
      '---\ntitle: T\n---\n\n# {placeholder="Click to add a subtitle"}\n',
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const warnings: BuildWarning[] = [];
      buildDeck({
        input,
        outFile: out,
        onWarning: (w) => warnings.push(w),
      });
      expect(warnings.map((w) => w.code)).toContain('PLACEHOLDERS_UNFILLED');
      expect(warnings[0]!.message).toContain('Click to add a subtitle');
      expect(warn).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      log.mockRestore();
    }
  });

  test('never links a social card, even when the deck asks for one', () => {
    const { input, out } = scaffold('---\nogImage: auto\n---\n\n# One\n');
    buildDeck({ input, outFile: out });
    expect(readFileSync(out, 'utf8')).not.toContain('og:image');
  });

  test('theme override picks a bundled theme', () => {
    const { input, out } = scaffold(DECK);
    buildDeck({ input, outFile: out, theme: 'dark' });
    expect(readFileSync(out, 'utf8')).toContain('--emiljs-bg');
  });

  test('errors keep their stable codes', () => {
    const missingTheme = scaffold(DECK);
    let thrown: unknown;
    try {
      buildDeck({
        input: missingTheme.input,
        outFile: missingTheme.out,
        theme: './nope.css',
      });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(ThemeNotFoundError);
    expect(toErrorPayload('build', thrown).error.code).toBe('THEME_NOT_FOUND');

    const badFrontmatter = scaffold('---\nnot-a-key: 1\n---\n\n# One\n');
    try {
      buildDeck({ input: badFrontmatter.input, outFile: badFrontmatter.out });
      throw new Error('expected buildDeck to throw');
    } catch (err) {
      expect(toErrorPayload('build', err).error.code).toBe(
        'DOCUMENT_FRONTMATTER_INVALID',
      );
    }
  });
});
