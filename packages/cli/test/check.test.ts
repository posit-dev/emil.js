import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parse } from '@emiljs/core';
import { checkDeck, overflowWarning } from '../src/commands/check.js';
import type { OverflowFinding } from '../src/export/overflow.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import { tryPlaywrightDriver } from './helpers/playwright-driver.js';

// Slide 2's body (`# Too much`) starts on line 11 of this deck.
const DECK = `---
title: Check
---

# Fits

Short.

***

# Too much

First paragraph.

Second paragraph.
`;

function finding(over: Partial<OverflowFinding> = {}): OverflowFinding {
  return {
    slide: 2,
    anchor: 'b2',
    tag: 'p',
    excerpt: 'Second paragraph.',
    past: { top: 0, right: 0, bottom: 84, left: 0 },
    ...over,
  };
}

describe('overflowWarning (browser-free)', () => {
  test('no findings, no warning', () => {
    expect(overflowWarning([], parse(DECK), 'deck.md')).toBeNull();
  });

  test('names the slide, the block, the overshoot and the file line', () => {
    const warning = overflowWarning([finding()], parse(DECK), 'deck.md')!;
    expect(warning.code).toBe('SLIDE_OVERFLOW');
    // "Second paragraph." is the third block (b2) of slide 2, on line 15.
    expect(warning.message).toContain(
      'slide 2 (deck.md:15): paragraph "Second paragraph." runs 84px past the bottom',
    );
    expect(warning.message).toContain('not blocking');
  });

  test('reports every overflowing edge', () => {
    const warning = overflowWarning(
      [finding({ past: { top: 0, right: 12, bottom: 40, left: 0 } })],
      parse(DECK),
      'deck.md',
    )!;
    expect(warning.message).toContain(
      '12px past the right and 40px past the bottom',
    );
  });

  test('falls back to the bare file name when the block is unknown', () => {
    const warning = overflowWarning(
      [finding({ anchor: null })],
      parse(DECK),
      'deck.md',
    )!;
    expect(warning.message).toContain('slide 2 (deck.md):');
  });

  test('counts slides, not findings', () => {
    const warning = overflowWarning(
      [finding(), finding({ anchor: 'b1', tag: 'h1', excerpt: 'Too much' })],
      parse(DECK),
      'deck.md',
    )!;
    expect(warning.message).toMatch(/^1 slide\(s\)/);
  });
});

// Browser-gated: needs a built workspace + a Playwright Chromium.
const built = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

describe('checkDeck', () => {
  test('flags only the overflowing slide, at the right file line', async () => {
    if (!built) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return;

    const filler = Array.from(
      { length: 40 },
      (_, i) => `Paragraph number ${i + 1} of the filler text.`,
    ).join('\n\n');
    const src = `# Fits\n\nShort.\n\n***\n\n# Too much\n\n${filler}\n`;
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-check-'));
    const file = join(dir, 'deck.md');
    writeFileSync(file, src);

    const warnings = await checkDeck(file, parse(src), { driver });

    expect(warnings).toHaveLength(1);
    const message = warnings[0]!.message;
    expect(warnings[0]!.code).toBe('SLIDE_OVERFLOW');
    expect(message).not.toContain('slide 1 ');
    // The first block past the edge is somewhere in the filler (line 9 on).
    expect(message).toMatch(/slide 2 \(.*deck\.md:\d+\): paragraph "Paragraph/);
    expect(message).toMatch(/px past the bottom/);
  }, 60_000);

  test('a deck that fits produces no warning', async () => {
    if (!built) return;
    const driver = await tryPlaywrightDriver();
    if (!driver) return;

    const src = '# Fits\n\nShort.\n\n***\n\n# Also fits\n\n- one\n- two\n';
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-check-'));
    const file = join(dir, 'deck.md');
    writeFileSync(file, src);

    expect(await checkDeck(file, parse(src), { driver })).toEqual([]);
  }, 60_000);
});
