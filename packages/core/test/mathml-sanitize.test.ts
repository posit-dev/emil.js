import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/index.js';

const MATH =
  '<math display="block" xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><msup><mi>x</mi><mn>2</mn></msup><mo stretchy="false" form="prefix">(</mo></mrow><annotation encoding="application/x-tex">x^2</annotation></semantics></math>';

describe('MathML on the sanitizing path (issue #190)', () => {
  test('inline MathML survives with its structure and presentation attributes', () => {
    const out = renderMarkdown(`Before ${MATH} after\n`, true);
    expect(out).toContain('<math display="block">');
    expect(out).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
    expect(out).toContain('<mo stretchy="false" form="prefix">(</mo>');
    expect(out).toContain('x^2</annotation>');
  });

  test('a {=html} fence of MathML survives', () => {
    const out = renderMarkdown('```{=html}\n' + MATH + '\n```\n', true);
    expect(out).toContain('<msup><mi>x</mi><mn>2</mn></msup>');
  });

  test('scripting vectors inside MathML are stripped', () => {
    const out = renderMarkdown(
      '<math><maction actiontype="statusline" onclick="alert(1)"><mi href="javascript:alert(1)" style="position:fixed">x</mi></maction><annotation-xml encoding="text/html"><script>alert(1)</script></annotation-xml></math>\n',
      true,
    );
    expect(out).not.toMatch(/maction|annotation-xml|onclick|href|script|style/);
    expect(out).toContain('<mi>x</mi>');
  });

  test('the trusted path leaves MathML untouched', () => {
    expect(renderMarkdown(`${MATH}\n`, false)).toContain(MATH);
  });
});
