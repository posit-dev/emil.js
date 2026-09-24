/**
 * Content constructs the `commonmark` preset's rule allow-list otherwise
 * disables entirely (not merely off — absent from `components.*.rules`):
 * tables, strikethrough, and typographer replacements/smartquotes. Re-enabled
 * per the Quarto-parity scope decision (implementation/CONTENT-TYPES.md,
 * "needs enable" group) since Quarto's Markdown-basics docs support all three.
 */
import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/render.js';

describe('tables', () => {
  const src = '| a | b | c |\n| :--- | :---: | ---: |\n| 1 | 2 | 3 |\n';

  test('renders a table with per-column alignment', () => {
    const html = renderMarkdown(src, false);
    expect(html).toContain('<table');
    expect(html).toContain('<th style="text-align:left">a</th>');
    expect(html).toContain('<th style="text-align:center">b</th>');
    expect(html).toContain('<th style="text-align:right">c</th>');
  });

  test('alignment styles survive sanitizing (untrusted path)', () => {
    const html = renderMarkdown(src, true);
    expect(html).toContain('<td style="text-align:right">3</td>');
  });

  test('sanitizing does not open up arbitrary style properties on cells', () => {
    // Sanity check on the allowlist shape: only text-align, only these three
    // values, is intentional (SANITIZE_OPTIONS.allowedStyles), not "any style
    // on th/td".
    const html = renderMarkdown(
      '<table><tr><td style="color:red">x</td></tr></table>\n',
      true,
    );
    expect(html).not.toContain('color');
  });
});

describe('strikethrough', () => {
  test("renders as <del>, not markdown-it's default <s>", () => {
    const html = renderMarkdown('~~gone~~\n', false);
    expect(html).toContain('<del>gone</del>');
    expect(html).not.toContain('<s>');
  });

  test('<del> survives sanitizing (it is already an allowed tag)', () => {
    const html = renderMarkdown('~~gone~~\n', true);
    expect(html).toContain('<del>gone</del>');
  });
});

describe('typographer replacements', () => {
  test('smartquotes and dash/symbol replacements are applied', () => {
    const html = renderMarkdown('"quoted" -- en-dash --- em-dash (c)\n', false);
    expect(html).toContain('“quoted”');
    expect(html).toContain('–'); // en dash
    expect(html).toContain('—'); // em dash
    expect(html).toContain('©'); // (c) -> ©
  });
});
