/**
 * A fenced code block is opaque to the fenced-div (`:::`) parser at any
 * nesting depth (issue #501): `:::` lines inside the fence's body never open
 * or close a div.
 */
import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/render.js';

const FENCE = '````md\n::: {.inner}\ninside text\n:::\n````\n';

describe('code fence inside a fenced div', () => {
  test('keeps the whole fence body, `:::` lines included', () => {
    const html = renderMarkdown(`::: {.outer}\n${FENCE}:::\n`, false);
    expect(html).toContain('::: {.inner}');
    expect(html).toContain('inside text');
    expect(html.match(/<pre/g)).toHaveLength(1);
  });

  test('the fence stays inside the outer div and the div closes once', () => {
    const html = renderMarkdown(`::: {.outer}\n${FENCE}:::\n\nAfter\n`, false);
    expect(html).toMatch(
      /<div class="outer"[^>]*>[\s\S]*<pre[\s\S]*<\/pre>\s*<\/div>/,
    );
    expect(html.match(/<\/div>/g)).toHaveLength(1);
    expect(html).toMatch(/<\/div>\s*<p [^>]*>After<\/p>/);
  });

  test('a quoted attribute in the fenced `:::` line is not parsed as a div', () => {
    const src = `::: {.column}\n\`\`\`md\n::: {.column width="50%"}\ntext\n:::\n\`\`\`\n:::\n`;
    expect(() => renderMarkdown(src, false)).not.toThrow();
    expect(renderMarkdown(src, false)).toContain('width=&quot;50%&quot;');
  });

  test('works at two levels of nesting', () => {
    const html = renderMarkdown(
      `:::: {.columns}\n::: {.column}\n${FENCE}:::\n::: {.column}\nRight\n:::\n::::\n`,
      false,
    );
    expect(html).toContain('inside text');
    expect(html).toContain('Right');
    expect(html.match(/<pre/g)).toHaveLength(1);
  });

  test('an unclosed code fence does not swallow the div that was written around it', () => {
    const html = renderMarkdown(
      '::: {.outer}\n```\ncode\n:::\n\nAfter\n',
      false,
    );
    expect(html).toMatch(
      /<div class="outer"[\s\S]*<\/div>\s*<p [^>]*>After<\/p>/,
    );
  });

  test('a shorter or different-character line does not close a fence', () => {
    const html = renderMarkdown(
      '::: {.outer}\n````\n```\n:::\n~~~\n````\n:::\n',
      false,
    );
    expect(html.match(/<pre/g)).toHaveLength(1);
    expect(html.match(/<\/div>/g)).toHaveLength(1);
  });

  test('a tilde fence is opaque too', () => {
    const html = renderMarkdown('::: {.outer}\n~~~\n:::\nx\n~~~\n:::\n', false);
    expect(html.match(/<pre/g)).toHaveLength(1);
    expect(html).toContain('x');
  });
});
