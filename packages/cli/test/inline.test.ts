import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { inlineAssets, inlineCss } from '../src/export/inline.js';

/** A scratch dir with an assets/ folder holding a small svg and a big file. */
function scaffold(): { baseDir: string } {
  const baseDir = mkdtempSync(join(tmpdir(), 'emiljs-inline-'));
  mkdirSync(join(baseDir, 'assets'));
  writeFileSync(join(baseDir, 'assets', 'bg.svg'), '<svg/>');
  writeFileSync(join(baseDir, 'assets', 'big.svg'), '<svg>'.padEnd(2000, ' '));
  return { baseDir };
}

describe('inlineAssets', () => {
  test('rewrites a relative src to a data URI', () => {
    const { baseDir } = scaffold();
    const { html, skipped } = inlineAssets('<img src="assets/bg.svg">', {
      baseDir,
    });
    expect(html).toContain('src="data:image/svg+xml;base64,');
    expect(skipped).toHaveLength(0);
  });

  test('leaves absolute and remote refs external', () => {
    const { baseDir } = scaffold();
    const input =
      '<img src="https://x/y.png"><img src="/root.png"><img src="data:image/png;base64,AA">';
    const { html } = inlineAssets(input, { baseDir });
    expect(html).toBe(input);
  });

  test('leaves an over-limit asset external and reports it', () => {
    const { baseDir } = scaffold();
    const { html, skipped } = inlineAssets('<img src="assets/big.svg">', {
      baseDir,
      limit: 100,
    });
    expect(html).toContain('src="assets/big.svg"');
    expect(skipped).toEqual([
      expect.objectContaining({ ref: 'assets/big.svg', reason: 'over-limit' }),
    ]);
  });

  test('respects a per-element data-inline="false" opt-out', () => {
    const { baseDir } = scaffold();
    const { html, skipped } = inlineAssets(
      '<img src="assets/bg.svg" data-inline="false">',
      { baseDir },
    );
    expect(html).toContain('src="assets/bg.svg"');
    expect(skipped[0]).toMatchObject({ reason: 'opt-out' });
  });

  test('respects a noInline path list', () => {
    const { baseDir } = scaffold();
    const { skipped } = inlineAssets('<img src="assets/bg.svg">', {
      baseDir,
      noInline: ['assets/bg.svg'],
    });
    expect(skipped[0]).toMatchObject({ reason: 'opt-out' });
  });

  test('rewrites each candidate in a srcset', () => {
    const { baseDir } = scaffold();
    const { html } = inlineAssets(
      '<img srcset="assets/bg.svg 1x, https://x/y.png 2x">',
      { baseDir },
    );
    expect(html).toContain('data:image/svg+xml;base64,');
    expect(html).toContain('https://x/y.png 2x');
  });

  test('does not touch anchor hrefs', () => {
    const { baseDir } = scaffold();
    const input = '<a href="assets/bg.svg">link</a>';
    expect(inlineAssets(input, { baseDir }).html).toBe(input);
  });
});

describe('inlineCss', () => {
  test('rewrites url() references to data URIs', () => {
    const { baseDir } = scaffold();
    const { css } = inlineCss('.a{background:url("assets/bg.svg")}', {
      baseDir,
    });
    expect(css).toContain('url("data:image/svg+xml;base64,');
  });

  test('leaves remote url() references alone', () => {
    const { baseDir } = scaffold();
    const input = '.a{background:url(https://x/y.png)}';
    expect(inlineCss(input, { baseDir }).css).toBe(input);
  });
});
