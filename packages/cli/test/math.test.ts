import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { build } from '../src/commands/build.js';
import { mathHook } from '../src/math.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';
import type { BuildWarning } from '../src/warnings.js';

describe('mathHook', () => {
  test('renders MathML, and a bad formula is a MATH_INVALID warning and stays text', () => {
    const warnings: BuildWarning[] = [];
    const render = mathHook((w) => warnings.push(w));
    expect(render('x^2', false)).toContain('<msup>');
    expect(render('\\frac{', false)).toBeUndefined();
    expect(warnings.map((w) => w.code)).toEqual(['MATH_INVALID']);
    expect(warnings[0]!.message).toContain('\\frac{');
  });
});

// build() copies core's base.css and the runtime from dist (post-build only).
const ready = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

describe.skipIf(!ready)('build renders $...$ and $$...$$ with no setup', () => {
  function built(source: string): { html: string; warnings: BuildWarning[] } {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-math-'));
    const input = join(dir, 'deck.md');
    writeFileSync(input, source);
    const warnings: BuildWarning[] = [];
    const out = build(input, {
      out: join(dir, 'dist'),
      onWarning: (w) => warnings.push(w),
    });
    return { html: readFileSync(out, 'utf8'), warnings };
  }

  test('inline and display math become MathML; currency is left alone', () => {
    const { html, warnings } = built(
      '# Math\n\nCosts $5 and $10.\n\nAnd $x^2$.\n\n$$\ny = 1\n$$\n',
    );
    expect(html).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
    expect(html).toContain('display="block"');
    expect(html).toContain('Costs $5 and $10.');
    expect(warnings).toEqual([]);
  });

  test('a formula that does not parse stays as text with a warning', () => {
    const { html, warnings } = built('# Math\n\nBad $\\frac{$ here.\n');
    expect(html).toContain('$\\frac{$');
    expect(warnings.map((w) => w.code)).toContain('MATH_INVALID');
  });
});
