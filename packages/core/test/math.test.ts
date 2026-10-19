/**
 * `$...$` and `$$...$$` (SPEC A36): Pandoc's `tex_math_dollars` detection,
 * with the formula rendering behind the `renderMath` hook.
 */
import { describe, expect, test } from 'vitest';
import { blockAnchors, renderMarkdown } from '../src/render.js';
import type { RenderMath } from '../src/render.js';

/** A stand-in renderer: the formula and its mode, easy to assert on. */
const fake: RenderMath = (tex, display) =>
  `<math display="${display ? 'block' : 'inline'}"><mi>${tex}</mi></math>`;

const render = (src: string): string =>
  renderMarkdown(src, false, null, { renderMath: fake });

describe('inline math', () => {
  test('$...$ goes to the hook as inline math', () => {
    expect(render('A $x^2$ b\n')).toContain(
      '<p data-emiljs-anchor="b0">A <math display="inline"><mi>x^2</mi></math> b</p>',
    );
  });

  test('$$...$$ inside a paragraph goes to the hook as display math', () => {
    expect(render('A $$x$$ b\n')).toContain(
      'A <math display="block"><mi>x</mi></math> b',
    );
  });

  test('currency is not math: no space rule and no digit after the closer', () => {
    for (const src of [
      'It costs $5 and $10.\n',
      'Pay $ 5 $ now.\n',
      'A lone $ sign.\n',
      'Two $a $ and $b$5.\n',
    ]) {
      expect(render(src)).not.toContain('<math');
    }
  });

  test('a closer followed by a digit is skipped, a later one is used', () => {
    expect(render('$a$5 and $b$\n')).toContain('<mi>a$5 and $b</mi>');
  });

  test('\\$ is a literal dollar and does not open or close', () => {
    expect(render('Costs \\$5 and \\$6.\n')).not.toContain('<math');
    expect(render('$a\\$b$\n')).toContain('<mi>a\\$b</mi>');
  });

  test('formulas may span a line break inside a paragraph', () => {
    expect(render('A $a +\nb$ c\n')).toContain('<mi>a +\nb</mi>');
  });

  test('code spans and fences are left alone', () => {
    expect(render('`$x$` and\n\n```\n$$\ny\n$$\n```\n')).not.toContain('<math');
  });

  test('typographer replacements do not reach the formula', () => {
    expect(render('A $a -- b$ and "q"\n')).toContain('<mi>a -- b</mi>');
  });

  test('the hook declining leaves the source as text', () => {
    const out = renderMarkdown('A $x$ b\n', false, null, {
      renderMath: () => undefined,
    });
    expect(out).toContain('A $x$ b');
  });
});

describe('display math blocks', () => {
  test('$$ on lines of its own is an anchored block', () => {
    const out = render('Before\n\n$$\n\\int x\n$$\n\nAfter\n');
    expect(out).toContain(
      '<div data-emiljs-anchor="b1">\n<math display="block"><mi>\\int x</mi></math>\n</div>',
    );
    expect(out).toContain('<p data-emiljs-anchor="b2">After</p>');
  });

  test('a one-line $$...$$ paragraph is a block too', () => {
    expect(render('$$x$$\n')).toContain(
      '<div data-emiljs-anchor="b0">\n<math display="block"><mi>x</mi></math>\n</div>',
    );
  });

  test('the block takes its source line range, so the editor can move it', () => {
    const anchors = blockAnchors('# T\n\n$$\nx\n$$\n\nText\n');
    expect(anchors[1]).toEqual({ anchor: 'b1', startLine: 2, endLine: 5 });
  });

  test('text after the closing $$ makes it an ordinary paragraph', () => {
    const out = render('$$x$$ is cool\n');
    expect(out).toContain('<p data-emiljs-anchor="b0">');
    expect(out).toContain('<math display="block"><mi>x</mi></math> is cool');
  });

  test('an unclosed $$ is plain text', () => {
    expect(render('$$\nx\n')).not.toContain('<math');
  });

  test('inside a fenced div the block is not anchored, like any nested block', () => {
    const out = render('::: {.box}\n$$\nx\n$$\n:::\n');
    expect(out).toContain('<math display="block">');
    expect(out.match(/data-emiljs-anchor/g)).toHaveLength(1);
  });
});

describe('labelled equations', () => {
  test('{#id} after the closing $$ is an anchored block carrying the id', () => {
    expect(render('$$\nE = mc^2\n$$ {#eq-energy}\n')).toContain(
      '<div id="eq-energy" data-emiljs-anchor="b0">\n<math display="block"><mi>E = mc^2</mi></math>\n</div>',
    );
  });

  test('number= renders the equation number inside the block', () => {
    expect(render('$$x$$ {#eq-x number=2}\n')).toContain(
      '<div id="eq-x" data-emiljs-anchor="b0" class="emiljs-equation">\n<math display="block"><mi>x</mi></math>\n<span class="emiljs-equation-number">(2)</span>\n</div>',
    );
  });

  test('a quoted number may be any string, and is escaped', () => {
    expect(render('$$x$$ {#eq-x number="2.1<"}\n')).toContain(
      '(2.1&lt;)</span>',
    );
  });

  test('the labelled block keeps its source line range', () => {
    const anchors = blockAnchors('# T\n\n$$\nx\n$$ {#eq-x}\n');
    expect(anchors[1]).toEqual({ anchor: 'b1', startLine: 2, endLine: 5 });
  });

  test('other attributes are not a label: the $$ stays in its paragraph', () => {
    const out = render('$$x$$ {left=10}\n');
    expect(out).not.toContain('<div');
    expect(out).toContain('<p data-emiljs-positioned="true"');
  });

  test('without a hook the source and number read as a paragraph with the id', () => {
    expect(renderMarkdown('$$\nx\n$$ {#eq-x number=1}\n', false)).toContain(
      '<p id="eq-x" data-emiljs-anchor="b0">$$\nx\n$$ (1)</p>',
    );
  });
});

describe('without a renderMath hook', () => {
  test('inline formulas read as their source text', () => {
    expect(renderMarkdown('A $x^2$ and $$y$$ b\n', false)).toContain(
      'A $x^2$ and $$y$$ b',
    );
  });

  test('a display block reads as its source, in a paragraph', () => {
    const out = renderMarkdown('$$\nx < y\n$$\n', false);
    expect(out).toContain('<p data-emiljs-anchor="b0">$$\nx &lt; y\n$$</p>');
  });

  test('a per-call hook leaves nothing behind for the next render', () => {
    render('$x$\n');
    expect(renderMarkdown('$x$\n', false)).not.toContain('<math');
  });
});

describe('sanitizing', () => {
  test('MathML from the hook survives the untrusted path (SPEC A35)', () => {
    const out = renderMarkdown('A $x$ b\n\n$$\ny\n$$\n', true, null, {
      renderMath: fake,
    });
    expect(out).toContain('<math display="inline"><mi>x</mi></math>');
    expect(out).toContain('<math display="block"><mi>y</mi></math>');
  });
});
