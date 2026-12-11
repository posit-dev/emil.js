import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/render.js';

const render = (src: string, sanitize = false) =>
  renderMarkdown(src, sanitize, null, undefined, {});

const TABLE = '| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |\n| 4 | 5 | 6 |\n';
const wrap = (attrs: string, table = TABLE) => `::: {${attrs}}\n${table}:::\n`;

describe('table sizing (SPEC A48)', () => {
  test('col-widths becomes a colgroup and is consumed from the div', () => {
    const html = render(wrap('col-widths="49 35 16"'));
    expect(html).toContain('<colgroup>');
    expect(html).toContain('<col style="--emiljs-col-w: 49%" />');
    expect(html).toContain('<col style="--emiljs-col-w: 35%" />');
    expect(html).toContain('<col style="--emiljs-col-w: 16%" />');
    expect(html).not.toContain('col-widths');
    expect(html.indexOf('<colgroup>')).toBeLessThan(html.indexOf('<thead>'));
  });

  test('row-heights sets --emiljs-row-h on every row, header included', () => {
    const html = render(wrap('row-heights="20 40 40"'));
    expect(html).toContain('<tr style="--emiljs-row-h: 20">');
    expect(html.match(/--emiljs-row-h: 40/g)).toHaveLength(2);
    expect(html).not.toContain('row-heights');
    expect(html).not.toContain('<colgroup>');
  });

  test('commas and brackets are read too, so Quarto-style lists work', () => {
    const html = render(wrap('col-widths="[50,25,25]"'));
    expect(html).toContain('--emiljs-col-w: 50%');
    expect(html).toContain('--emiljs-col-w: 25%');
  });

  test('lists are normalized to total 100', () => {
    const html = render(wrap('col-widths="1 1 2"'));
    expect(html).toContain('--emiljs-col-w: 25%');
    expect(html).toContain('--emiljs-col-w: 50%');
  });

  test('auto and false mean no widths', () => {
    for (const v of ['auto', 'false']) {
      const html = render(wrap(`col-widths="${v}"`));
      expect(html).not.toContain('<colgroup>');
      expect(html).not.toContain('col-widths');
    }
  });

  test('composes with position attributes on the same wrapper', () => {
    const html = render(
      wrap('left=10 top=10 width=50 height=40 col-widths="50 25 25"'),
    );
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain('--emiljs-col-w: 50%');
  });

  test('survives the sanitizer', () => {
    const html = render(
      wrap('col-widths="50 25 25" row-heights="20 40 40"'),
      true,
    );
    expect(html).toContain('<col style="--emiljs-col-w:50%" />');
    expect(html).toContain('--emiljs-row-h:20');
  });

  test('rejects a count that does not match the table', () => {
    expect(() => render(wrap('col-widths="50 50"'))).toThrow(
      /has 2 values but the table has 3/,
    );
    expect(() => render(wrap('row-heights="50 50"'))).toThrow(
      /has 2 values but the table has 3/,
    );
  });

  test.each(['a b c', '0 50 50', '-5 5 90', '[]', ' '])(
    'rejects a malformed list: %s',
    (value) => {
      expect(() => render(wrap(`col-widths="${value}"`))).toThrow(/col-widths/);
    },
  );

  test('rejects a wrapper that is not just a table', () => {
    expect(() =>
      render(wrap('col-widths="50 25 25"', `Hello\n\n${TABLE}`)),
    ).toThrow(/only content is a table/);
    expect(() =>
      render(wrap('col-widths="50 25 25"', `${TABLE}\n${TABLE}`)),
    ).toThrow(/only content is a table/);
  });

  test('a table without the attributes is unchanged', () => {
    const html = render(TABLE);
    expect(html).not.toContain('colgroup');
    expect(html).not.toContain('--emiljs-row-h');
  });
});
