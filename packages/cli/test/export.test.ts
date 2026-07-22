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
const refDeck = fileURLToPath(
  new URL('../../../examples/reference-deck/deck.md', import.meta.url),
);

describe('exportDeck (png)', () => {
  test('renders the requested slides to PNG via the Playwright driver', async () => {
    if (!built || !existsSync(refDeck)) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return; // Playwright/Chromium not available; skip.

    const out = mkdtempSync(join(tmpdir(), 'emiljs-png-'));
    const written = await exportDeck(refDeck, {
      format: 'png',
      range: '1',
      out,
      driver,
    });

    expect(written).toHaveLength(1);
    expect(written[0]).toBe(join(out, 'slide-1.png'));
    // PNG magic number.
    const bytes = readFileSync(written[0]!);
    expect([...bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  }, 60_000);
});
