import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { NoBrowserError, resolveBrowserPath } from '../src/export/browser.js';
import { exportDeck } from '../src/commands/export.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { tryPlaywrightDriver } from './helpers/playwright-driver.js';

// Browser-free: the discovery/error path needs no browser and always runs.
describe('resolveBrowserPath', () => {
  test('an explicit path that does not exist throws NoBrowserError', () => {
    expect(() => resolveBrowserPath('/no/such/browser')).toThrow(
      NoBrowserError,
    );
  });

  test('EMILJS_BROWSER is honored when the file exists', () => {
    const self = fileURLToPath(import.meta.url);
    const prev = process.env.EMILJS_BROWSER;
    process.env.EMILJS_BROWSER = self;
    try {
      expect(resolveBrowserPath()).toBe(self);
    } finally {
      if (prev === undefined) delete process.env.EMILJS_BROWSER;
      else process.env.EMILJS_BROWSER = prev;
    }
  });
});

// Browser-gated PNG smoke: needs a built workspace + a Playwright Chromium.
const built = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());
// deck-custom has four visually distinct slides — the fixture that catches the
// "slides past the first render blank/duplicated" scroll-container bug.
const refDeck = fileURLToPath(
  new URL('../../../examples/reference-deck/deck-custom.md', import.meta.url),
);

describe('exportDeck (png)', () => {
  test('renders every slide as a distinct, non-empty PNG (not just the first)', async () => {
    if (!built || !existsSync(refDeck)) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return; // Playwright/Chromium not available; skip.

    const out = mkdtempSync(join(tmpdir(), 'emiljs-png-'));
    const written = await exportDeck(refDeck, { format: 'png', out, driver });

    expect(written).toHaveLength(4);
    expect(written).toEqual([
      join(out, 'slide-1.png'),
      join(out, 'slide-2.png'),
      join(out, 'slide-3.png'),
      join(out, 'slide-4.png'),
    ]);

    const hashes = new Set<string>();
    for (const file of written) {
      const bytes = readFileSync(file);
      // Each is a real PNG…
      expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
      hashes.add(createHash('sha256').update(bytes).digest('hex'));
    }
    // …and each slide is distinct: no blank/duplicated captures past slide 1.
    expect(hashes.size).toBe(4);
  }, 60_000);
});
