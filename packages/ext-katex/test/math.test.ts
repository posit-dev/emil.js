import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '@emiljs/core';
import { createMathRenderer } from '../src/index.js';

describe('createMathRenderer', () => {
  test('writes MathML only: no styled spans, no stylesheet needed', () => {
    const html = createMathRenderer()('x^2', false)!;
    expect(html).toContain('<math');
    expect(html).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
    expect(html).not.toContain('style=');
    expect(html).not.toContain('katex-html');
  });

  test('display mode sets display="block"', () => {
    const render = createMathRenderer();
    expect(render('x', true)).toContain('display="block"');
    // inline is MathML's default, so KaTeX writes no attribute
    expect(render('x', false)).not.toContain('display=');
  });

  test('keeps the TeX source in an annotation', () => {
    expect(createMathRenderer()('\\frac{a}{b}', false)).toContain(
      '<annotation encoding="application/x-tex">\\frac{a}{b}</annotation>',
    );
  });

  test('a formula that does not parse returns undefined and is reported', () => {
    const errors: string[] = [];
    const render = createMathRenderer({
      onError: (message, tex) => errors.push(`${tex}: ${message}`),
    });
    expect(render('\\frac{', false)).toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('\\frac{');
  });

  test('macros apply, and a definition inside one formula does not leak into the next', () => {
    const render = createMathRenderer({ macros: { '\\R': '\\mathbb{R}' } });
    expect(render('\\R', false)).toContain('double-struck');
    render('\\gdef\\leak{z}', false);
    expect(render('\\leak', false)).toBeUndefined();
  });

  test('\\href is not trusted: no link is written, the command shows as error-colored text', () => {
    const html = createMathRenderer()('\\href{https://x.test}{t}', false)!;
    expect(html).not.toContain('href=');
    expect(html).not.toContain('<a ');
    expect(html).toContain('<mtext>\\href</mtext>');
  });
});

describe('with @emiljs/core', () => {
  const renderMath = createMathRenderer();

  test('$...$ and $$...$$ render through the hook', () => {
    const out = renderMarkdown('A $x^2$.\n\n$$\ny = 1\n$$\n', false, null, {
      renderMath,
    });
    expect(out).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
    expect(out).toContain('display="block"');
  });

  test('the output survives the untrusted path', () => {
    const out = renderMarkdown(
      'A $\\frac{a}{b}$.\n\n$$\n\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}\n$$\n',
      true,
      null,
      { renderMath },
    );
    expect(out).toContain('<mfrac><mi>a</mi><mi>b</mi></mfrac>');
    expect(out).toContain('<mtable');
    expect(out).toContain('columnalign="center center"');
    expect(out).not.toContain('<mtable>');
  });

  test('color survives the untrusted path as an attribute, not a style', () => {
    const out = renderMarkdown('$\\color{red}{y}$\n', true, null, {
      renderMath,
    });
    expect(out).toContain('mathcolor="red"');
  });
});
