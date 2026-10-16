import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { exportDeck } from '../src/commands/export.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { tryPlaywrightDriver } from './helpers/playwright-driver.js';

// Browser-gated PNG coverage (issue #36): needs a built workspace + Chromium.
const built = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

/** Read width/height from a PNG's IHDR chunk. */
function pngSize(file: string): { width: number; height: number } {
  const b = readFileSync(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function sha(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function deck(slides: number, frontmatter = ''): string {
  const body = Array.from(
    { length: slides },
    (_v, i) => `# Slide ${i + 1}\n\nBody text for slide ${i + 1}.`,
  ).join('\n\n***\n\n');
  return `---\ntitle: T\n${frontmatter}---\n\n${body}\n`;
}

function write(name: string, source: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'emiljs-png-src-'));
  const file = join(dir, name);
  writeFileSync(file, source);
  return file;
}

function outDir(): string {
  return mkdtempSync(join(tmpdir(), 'emiljs-png-out-'));
}

describe.skipIf(!built)('exportDeck png (browser)', () => {
  test.each([
    ['16:9 default', '', 1280, 720],
    ['4:3', 'aspect: 1.3333333333\n', 1280, 960],
    ['portrait 3:4', 'aspect: 0.75\n', 1280, 1707],
  ])(
    'dimensions follow aspect: %s',
    async (_n, fm, w, h) => {
      const driver = await tryPlaywrightDriver();
      if (!driver) return;
      const out = outDir();
      const written = await exportDeck(write('d.md', deck(2, fm)), {
        format: 'png',
        out,
        driver,
      });
      expect(written).toHaveLength(2);
      for (const f of written)
        expect(pngSize(f)).toEqual({ width: w, height: h });
    },
    60_000,
  );

  test('scale 2 yields exactly 2x the scale 1 dimensions', async () => {
    const driver = await tryPlaywrightDriver();
    if (!driver) return;
    const src = write('d.md', deck(2));
    const one = await exportDeck(src, { format: 'png', out: outDir(), driver });
    const two = await exportDeck(src, {
      format: 'png',
      out: outDir(),
      driver,
      scale: 2,
    });
    for (let i = 0; i < 2; i++) {
      const a = pngSize(one[i]!);
      const b = pngSize(two[i]!);
      expect(b).toEqual({ width: a.width * 2, height: a.height * 2 });
    }
  }, 60_000);

  test.each([
    ['1', ['slide-1.png']],
    ['1-3', ['slide-1.png', 'slide-2.png', 'slide-3.png']],
    ['2,4', ['slide-2.png', 'slide-4.png']],
    ['4,2', ['slide-2.png', 'slide-4.png']],
    ['3-9', ['slide-3.png', 'slide-4.png', 'slide-5.png']],
    ['9', []],
  ])(
    '--range %s writes exactly the expected files',
    async (range, files) => {
      const driver = await tryPlaywrightDriver();
      if (!driver) return;
      const out = outDir();
      await exportDeck(write('d.md', deck(5)), {
        format: 'png',
        out,
        driver,
        range,
      });
      expect(readdirSync(out).sort()).toEqual(files);
    },
    60_000,
  );

  test('a single-slide deck exports one PNG', async () => {
    const driver = await tryPlaywrightDriver();
    if (!driver) return;
    const out = outDir();
    await exportDeck(write('d.md', deck(1)), { format: 'png', out, driver });
    expect(readdirSync(out)).toEqual(['slide-1.png']);
    expect(pngSize(join(out, 'slide-1.png'))).toEqual({
      width: 1280,
      height: 720,
    });
  }, 60_000);

  test('a large deck keeps every slide distinct and correctly sized', async () => {
    const driver = await tryPlaywrightDriver();
    if (!driver) return;
    // Well past the old `count × slideHeight` viewport's limit (~2000+ slides
    // crashed the browser), but still quick: only three slides are captured.
    const n = 3000;
    const out = outDir();
    const written = await exportDeck(write('d.md', deck(n)), {
      format: 'png',
      out,
      driver,
      range: `1,${Math.floor(n / 2)},${n}`,
    });
    expect(written).toHaveLength(3);
    expect(new Set(written.map(sha)).size).toBe(3);
    for (const f of written)
      expect(pngSize(f)).toEqual({ width: 1280, height: 720 });
  }, 120_000);

  test('a per-slide background paints', async () => {
    const driver = await tryPlaywrightDriver();
    if (!driver) return;
    const plain = write('p.md', deck(2));
    const styled = write(
      's.md',
      `---\ntitle: T\n---\n\n# Slide 1\n\nBody text for slide 1.\n\n***\n\n---\nbackground: linear-gradient(red, blue)\n---\n\n# Slide 2\n\nBody text for slide 2.\n`,
    );
    const opts = { format: 'png' as const, range: '2', driver };
    const a = await exportDeck(plain, { ...opts, out: outDir() });
    const b = await exportDeck(styled, { ...opts, out: outDir() });
    expect(sha(a[0]!)).not.toBe(sha(b[0]!));
  }, 60_000);
});
