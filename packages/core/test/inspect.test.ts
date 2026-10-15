import { describe, expect, test } from 'vitest';
import { inspectSlide } from '../src/render.js';

describe('inspectSlide', () => {
  test('finds images with their alt, src and paragraph lines', () => {
    const src = '# T\n\n![A chart](a.png) and ![](b.png)\n\n![Third](c.png)';
    expect(inspectSlide(src).images).toEqual([
      { alt: 'A chart', src: 'a.png', startLine: 2, endLine: 3, index: 0 },
      { alt: '', src: 'b.png', startLine: 2, endLine: 3, index: 1 },
      { alt: 'Third', src: 'c.png', startLine: 4, endLine: 5, index: 0 },
    ]);
  });

  test('ignores images inside code fences, code spans and raw fences', () => {
    const src = [
      '```md',
      '![in fence](x.png)',
      '```',
      '',
      'Inline `![in span](y.png)` code.',
      '',
      '````',
      '```{=html}',
      '<img src="z.png">',
      '```',
      '````',
    ].join('\n');
    expect(inspectSlide(src).images).toEqual([]);
  });

  test('finds images inside fenced divs, lists and captioned figures', () => {
    const src = [
      '::: {.column}',
      '![In a div](a.png)',
      ':::',
      '',
      '- ![In a list](b.png)',
      '',
      '![Figure](c.png)',
      '',
      'A caption {.caption}',
    ].join('\n');
    expect(inspectSlide(src).images.map((i) => i.alt)).toEqual([
      'In a div',
      'In a list',
      'Figure',
    ]);
  });

  test('reports an unfilled picture placeholder with an empty src', () => {
    const src =
      '![Click to add a picture](){placeholder="Click to add a picture"}';
    expect(inspectSlide(src).images).toEqual([
      {
        alt: 'Click to add a picture',
        src: '',
        startLine: 0,
        endLine: 1,
        index: 0,
      },
    ]);
  });

  test('finds ATX and setext headings with levels and lines', () => {
    const src = '# One\n\nText\n\n### Three {.x}\n\nTwo\n---';
    expect(inspectSlide(src).headings).toEqual([
      { level: 1, text: 'One', startLine: 0, endLine: 1, setext: false },
      { level: 3, text: 'Three', startLine: 4, endLine: 5, setext: false },
      { level: 2, text: 'Two', startLine: 6, endLine: 8, setext: true },
    ]);
  });

  test('ignores headings inside code fences', () => {
    expect(inspectSlide('```\n# not a heading\n```').headings).toEqual([]);
  });

  test('reads the authored position of top-level blocks', () => {
    const src = [
      'In flow.',
      '',
      '::: {left=5 top=15 width=40 height=30}',
      'Positioned.',
      ':::',
      '',
      '## Half {left=50 top=-2}',
    ].join('\n');
    expect(inspectSlide(src).positions).toEqual([
      { anchor: 'b1', x: 5, y: 15, w: 40, h: 30 },
      { anchor: 'b2', x: 50, y: -2 },
    ]);
  });

  test('lists every run of inline text with the lines to find it in', () => {
    const src = [
      '## Title {.x}',
      '',
      'A paragraph',
      'over two lines.',
      '',
      '- item one',
      '- item two',
      '',
      '> quoted',
      '',
      '| A | B |',
      '| - | - |',
      '| c | d |',
      '',
      '```',
      'not text',
      '```',
    ].join('\n');
    expect(inspectSlide(src).texts).toEqual([
      { content: 'Title {.x}', startLine: 0, endLine: 1 },
      { content: 'A paragraph\nover two lines.', startLine: 2, endLine: 4 },
      { content: 'item one', startLine: 5, endLine: 6 },
      { content: 'item two', startLine: 6, endLine: 7 },
      { content: 'quoted', startLine: 8, endLine: 9 },
      { content: 'A', startLine: 10, endLine: 11 },
      { content: 'B', startLine: 10, endLine: 11 },
      { content: 'c', startLine: 12, endLine: 13 },
      { content: 'd', startLine: 12, endLine: 13 },
    ]);
  });

  test('keeps math and attribute spans in the run, for the caller to protect', () => {
    const src = 'Energy is $E = mc^2$ here. {.fragment}';
    expect(inspectSlide(src).texts.map((t) => t.content)).toEqual([src]);
  });

  test('lists the direct items of top-level lists, with nested content inside them', () => {
    const src = [
      '# T',
      '',
      '- one',
      '  - nested a',
      '  - nested b',
      '- two',
      '',
      'Paragraph.',
      '',
      '3. three',
      '4. four',
      '',
      '> - in a quote',
    ].join('\n');
    expect(inspectSlide(src).listItems).toEqual([
      { anchor: 'b1', startLine: 2, endLine: 5 },
      { anchor: 'b1', startLine: 5, endLine: 7 },
      { anchor: 'b3', startLine: 9, endLine: 10 },
      { anchor: 'b3', startLine: 10, endLine: 12 },
    ]);
  });

  test('names the kind of every top-level block, with heading levels and classes', () => {
    const src = [
      '## Title',
      '',
      'Prose.',
      '',
      '![A](a.png) ![B](b.png)',
      '',
      '![Fig](c.png)',
      '',
      'A caption {.caption}',
      '',
      '> quote',
      '',
      '- item',
      '',
      '```js',
      'x',
      '```',
      '',
      '| A |',
      '| - |',
      '| b |',
      '',
      ':::: {.columns}',
      '::: {.column}',
      'Left',
      ':::',
      '::::',
    ].join('\n');
    expect(
      inspectSlide(src).blocks.map((b) => [b.kind, b.level, b.classes]),
    ).toEqual([
      ['heading', 2, []],
      ['paragraph', undefined, []],
      ['image', undefined, []],
      ['figure', undefined, []],
      ['blockquote', undefined, []],
      ['list', undefined, []],
      ['code', undefined, []],
      ['table', undefined, []],
      ['div', undefined, ['columns']],
    ]);
  });

  test('block anchors agree with blockAnchors', async () => {
    const { blockAnchors } = await import('../src/render.js');
    const src = 'a\n\n```{=html}\n<b>x</b>\n```\n\n::: {left=1 top=2}\nb\n:::';
    const anchors = blockAnchors(src).map((b) => b.anchor);
    expect(anchors).toEqual(['b0', 'b1', 'b2']);
    expect(inspectSlide(src).positions.map((p) => p.anchor)).toEqual(['b2']);
  });
});
