/**
 * Content constructs the `commonmark` preset's rule allow-list otherwise
 * disables entirely (not merely off — absent from `components.*.rules`):
 * tables, strikethrough, and typographer replacements/smartquotes. Re-enabled
 * per the Quarto-parity scope decision (implementation/CONTENT-TYPES.md,
 * "needs enable" group) since Quarto's Markdown-basics docs support all three.
 */
import { describe, expect, test } from 'vitest';
import { blockAnchors, renderMarkdown } from '../src/render.js';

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

describe('task lists', () => {
  const src = '- [x] done\n- [ ] not done\n- normal\n';

  test('renders disabled checkboxes, checked only for [x]', () => {
    const html = renderMarkdown(src, false);
    expect(html).toContain('class="contains-task-list"');
    expect(html).toContain(
      '<input class="task-list-item-checkbox" checked="" disabled="" type="checkbox">',
    );
    expect(html).toContain(
      '<input class="task-list-item-checkbox" disabled="" type="checkbox">',
    );
    expect(html).toContain('<li>normal</li>');
  });

  test('checkboxes survive sanitizing, still disabled', () => {
    const html = renderMarkdown(src, true);
    expect(html).toContain('disabled');
    expect(html).toContain('type="checkbox"');
  });
});

describe('definition lists', () => {
  const src = 'Term\n: Definition one\n: Definition two\n';

  test('renders dl/dt/dd, one dt with multiple dd', () => {
    const html = renderMarkdown(src, false);
    expect(html).toContain('<dl');
    expect(html).toContain('<dt>Term</dt>');
    expect(html).toContain('<dd>Definition one</dd>');
    expect(html).toContain('<dd>Definition two</dd>');
  });

  test('survives sanitizing', () => {
    const html = renderMarkdown(src, true);
    expect(html).toContain('<dt>Term</dt>');
  });

  test('only the dl is anchored, not each dt/dd', () => {
    const blocks = blockAnchors(src);
    expect(blocks).toHaveLength(1);
  });
});

describe('superscript / subscript', () => {
  test('renders <sup> and <sub>', () => {
    const html = renderMarkdown('2^10^ and H~2~O\n', false);
    expect(html).toContain('2<sup>10</sup>');
    expect(html).toContain('H<sub>2</sub>O');
  });

  test('survive sanitizing', () => {
    const html = renderMarkdown('2^10^ and H~2~O\n', true);
    expect(html).toContain('<sup>10</sup>');
    expect(html).toContain('<sub>2</sub>');
  });
});

describe('media embeds (raw HTML, DESIGN §5.7)', () => {
  const videoSrc =
    '# Video\n\n<video src="clip.mp4" controls onclick="evil()">\n<source src="clip.webm" type="video/webm">\n</video>\n';

  test('video/source pass through untouched on the trusted path', () => {
    const html = renderMarkdown(videoSrc, false);
    expect(html).toContain('<video src="clip.mp4" controls onclick="evil()">');
    expect(html).toContain('<source src="clip.webm" type="video/webm">');
  });

  test('sanitizing drops unlisted attributes but keeps the tags/allowed attrs', () => {
    const html = renderMarkdown(videoSrc, true);
    expect(html).toContain('<video src="clip.mp4" controls>');
    expect(html).not.toContain('onclick');
    expect(html).toContain('<source src="clip.webm" type="video/webm">');
  });

  const iframeSrc = (src: string) =>
    `# Embed\n\n<iframe src="${src}" sandbox="allow-top-navigation" onload="evil()">\n</iframe>\n`;

  test('iframe passes through untouched on the trusted path, including author sandbox', () => {
    const html = renderMarkdown(iframeSrc('https://example.com'), false);
    expect(html).toContain('src="https://example.com"');
    expect(html).toContain('sandbox="allow-top-navigation"');
    expect(html).toContain('onload="evil()"');
  });

  test("sanitizing forces a fixed sandbox policy, discarding the author's own value", () => {
    const html = renderMarkdown(iframeSrc('https://example.com'), true);
    expect(html).toContain(
      'sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"',
    );
    expect(html).not.toContain('allow-top-navigation');
    expect(html).not.toContain('onload');
  });

  test('sanitizing strips a non-https iframe src (http, javascript:)', () => {
    for (const src of ['http://example.com', 'javascript:alert(1)']) {
      const html = renderMarkdown(iframeSrc(src), true);
      expect(html).not.toContain(src);
      expect(html).not.toContain('src=');
    }
  });

  test('sanitizing does not allow an arbitrary Permissions-Policy `allow=` attribute', () => {
    const html = renderMarkdown(
      '# Embed\n\n<iframe src="https://example.com" allow="camera; microphone">\n</iframe>\n',
      true,
    );
    expect(html).not.toContain('camera');
    expect(html).not.toContain('allow=');
  });
});
