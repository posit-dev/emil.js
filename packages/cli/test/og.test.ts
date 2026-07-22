import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { build } from '../src/commands/build.js';
import { generateOgImage } from '../src/commands/export.js';
import { ogMetaTags, resolveOgSlide } from '../src/export/og.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { tryPlaywrightDriver } from './helpers/playwright-driver.js';

// build() resolves the bundled theme + core/runtime from their dist, which
// exist only after `pnpm -r build` (the gates CI job); skip pre-build.
const built = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());
const ogDeck = fileURLToPath(new URL('./fixtures/og-deck.md', import.meta.url));

// Browser-free: spec resolution and meta markup.
describe('resolveOgSlide', () => {
  test('maps auto/true/slide-N/number, rejects the rest', () => {
    expect(resolveOgSlide('auto')).toBe(1);
    expect(resolveOgSlide(true)).toBe(1);
    expect(resolveOgSlide('slide-3')).toBe(3);
    expect(resolveOgSlide('slide2')).toBe(2);
    expect(resolveOgSlide(4)).toBe(4);
    expect(resolveOgSlide('4')).toBe(4);
    expect(resolveOgSlide(undefined)).toBeNull();
    expect(resolveOgSlide(false)).toBeNull();
    expect(resolveOgSlide('nope')).toBeNull();
  });
});

// build injects the card meta (the PNG render is a later step); needs the
// built workspace for the bundled theme, so it rides the same guard.
describe.skipIf(!built)('build (ogImage meta)', () => {
  test('injects og:image + twitter meta when frontmatter opts in', () => {
    const out = mkdtempSync(join(tmpdir(), 'emiljs-og-build-'));
    const file = build(ogDeck, { out, mode: 'scroll' });
    const html = readFileSync(file, 'utf8');
    expect(html).toContain(ogMetaTags('og-image.png'));
    expect(html).toContain('<meta property="og:image" content="og-image.png">');
  });

  test('no meta without an ogImage request', () => {
    const out = mkdtempSync(join(tmpdir(), 'emiljs-og-none-'));
    const plain = fileURLToPath(
      new URL('./fixtures/pptx-deck.md', import.meta.url),
    );
    const html = readFileSync(build(plain, { out, mode: 'scroll' }), 'utf8');
    expect(html).not.toContain('og:image');
  });
});

/** Read a PNG's pixel dimensions from its IHDR chunk. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

// Browser-gated: the card render itself.
describe('generateOgImage', () => {
  test('renders a 1200x630 card next to the build', async () => {
    if (!built || !existsSync(ogDeck)) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return; // Playwright/Chromium not available; skip.

    const out = mkdtempSync(join(tmpdir(), 'emiljs-og-'));
    const file = build(ogDeck, { out, mode: 'scroll' });
    const card = await generateOgImage(file, { slide: 1, driver });

    expect(card).toBe(join(dirname(file), 'og-image.png'));
    const bytes = readFileSync(card);
    expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
  }, 60_000);
});
