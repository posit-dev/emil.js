/**
 * Block-level content anchors (contract SPEC A12). The DOM (via
 * `renderMarkdown`'s `data-emiljs-anchor`) and the parsed model (via
 * `blockAnchors`) must agree on the same positional ids, since that agreement
 * is the entire point: mapping a rendered element back to its source node.
 */
import { describe, expect, test } from 'vitest';
import {
  blockAnchors,
  nestedTextRegions,
  renderMarkdown,
} from '../src/render.js';

describe('blockAnchors', () => {
  test('anchors each top-level block in source order, scoped per call', () => {
    const src = '# Title\n\ntext one\n\n- a\n- b\n';
    const blocks = blockAnchors(src);
    expect(blocks.map((b) => b.anchor)).toEqual(['b0', 'b1', 'b2']);
    // Heading, paragraph, and the whole list (not its items) are top-level.
    expect(blocks[0]!.startLine).toBe(0);
    expect(blocks[2]!.startLine).toBe(4);
  });

  test('nested content (list items, blockquote children) is not anchored', () => {
    const blocks = blockAnchors('- one\n- two\n');
    expect(blocks).toHaveLength(1); // just the <ul>, not each <li>
  });

  test('a visible raw HTML block is anchored in a wrapper (SPEC A34)', () => {
    const blocks = blockAnchors('# Title\n\n<div>raw</div>\n');
    expect(blocks.map((b) => b.anchor)).toEqual(['b0', 'b1']);
  });

  test('an invisible raw HTML block (comment, style) is not anchored', () => {
    const blocks = blockAnchors(
      '# Title\n\n<!-- note -->\n\n<style>\n.x { color: red }\n</style>\n',
    );
    expect(blocks.map((b) => b.anchor)).toEqual(['b0']);
  });
});

describe('editor-only locked attribute (#172)', () => {
  test.each([false, true])(
    'a locked=true token never reaches the output HTML (raw=%s)',
    (raw) => {
      const html = renderMarkdown(
        '::: {left=10 top=5 width=40 height=20 locked=true}\n# Logo\n:::\n',
        raw,
      );
      expect(html).not.toContain('locked');
      expect(html).toContain('data-emiljs-positioned="true"');
    },
  );
});

describe('editor-only locked attribute on a block line (#172)', () => {
  test.each([false, true])(
    'a trailing {locked=true} on a heading or paragraph leaves no trace (raw=%s)',
    (raw) => {
      const html = renderMarkdown(
        '# Title {locked=true}\n\nbody {locked=true}\n',
        raw,
      );
      expect(html).not.toContain('locked');
      expect(html).not.toContain('{');
      expect(html).toContain('<h1');
      expect(html).toContain('>body</p>');
    },
  );
});

describe('hidden blocks (#173)', () => {
  test.each([false, true])(
    'hidden=true on a fence or a block line becomes data-emiljs-hidden (raw=%s)',
    (raw) => {
      const fenced = renderMarkdown(
        '::: {left=10 top=5 width=40 height=20 hidden=true}\n# Logo\n:::\n',
        raw,
      );
      expect(fenced).toContain('data-emiljs-hidden="true"');
      expect(fenced).toContain('data-emiljs-positioned="true"');
      expect(fenced).not.toContain(' hidden=');

      const inline = renderMarkdown('# Title {hidden=true}\n\nbody\n', raw);
      expect(inline).toMatch(/<h1[^>]*data-emiljs-hidden="true"/);
      expect(inline).not.toContain('{');
      expect(inline).not.toMatch(/<p[^>]*data-emiljs-hidden/);
    },
  );

  test('hidden=false leaves no trace', () => {
    const html = renderMarkdown('# Title {hidden=false}\n', false);
    expect(html).not.toContain('hidden');
  });
});

describe('renderMarkdown anchor attributes', () => {
  test('matches the ids blockAnchors reports for the same source', () => {
    const src = '# Title\n\ntext\n';
    const html = renderMarkdown(src, false);
    expect(html).toContain('data-emiljs-anchor="b0"');
    expect(html).toContain('data-emiljs-anchor="b1"');
    expect(blockAnchors(src).map((b) => b.anchor)).toEqual(['b0', 'b1']);
  });

  test('a visible raw HTML block renders inside an anchored wrapper', () => {
    const html = renderMarkdown('<div>raw</div>\n', false);
    expect(html).toContain('<div data-emiljs-anchor="b0">\n<div>raw</div>');
  });

  test('an invisible raw HTML block renders verbatim, with no anchor attribute', () => {
    const html = renderMarkdown('<style>.x { color: red }</style>\n', false);
    expect(html).not.toContain('data-emiljs-anchor');
  });

  test('the anchor attribute survives sanitizing mode', () => {
    const html = renderMarkdown('# Title\n', true);
    expect(html).toContain('data-emiljs-anchor="b0"');
  });
});

describe('renderMarkdown position attributes (contract SPEC A13)', () => {
  test('left/top/width attrs get the marker + custom properties', () => {
    const html = renderMarkdown(
      '# Title {left=10 top=5 width=40}\n\ntext\n',
      false,
    );
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain(
      'style="--emiljs-pos-x: 10%; --emiljs-pos-y: 5%; --emiljs-pos-w: 40%"',
    );
    // The paragraph has no position attrs, so it's unaffected.
    const [, paragraphHtml] = html.split('</h1>');
    expect(paragraphHtml).not.toContain('data-emiljs-positioned');
  });

  test('omits axes the author did not set', () => {
    const html = renderMarkdown('# Title {height=20}\n\ntext\n', false);
    expect(html).toContain('style="--emiljs-pos-h: 20%"');
    expect(html).not.toContain('--emiljs-pos-x');
  });

  test('no position attrs leaves blocks unaffected', () => {
    const html = renderMarkdown('# Title\n\ntext\n', false);
    expect(html).not.toContain('data-emiljs-positioned');
    expect(html).not.toContain('--emiljs-pos-');
  });

  test('the position attrs themselves do not pass through as literal attributes', () => {
    const html = renderMarkdown('# Title {left=10}\n', false);
    expect(html).not.toContain('left=');
  });

  test('the position style survives sanitizing mode', () => {
    const html = renderMarkdown('# Title {left=10}\n', true);
    expect(html).toContain('data-emiljs-positioned="true"');
    // sanitize-html re-serializes the style attribute without the space after ':'.
    expect(html).toContain('--emiljs-pos-x:10%');
  });

  test('a non-numeric value throws at build time', () => {
    expect(() => renderMarkdown('# Title {left=abc}\n', false)).toThrow(
      /left must be a number/,
    );
  });

  test('an out-of-range size throws at build time', () => {
    expect(() => renderMarkdown('# Title {width=150}\n', false)).toThrow(
      /width must be a number \(0-100\)/,
    );
  });

  test('a negative size throws at build time', () => {
    expect(() => renderMarkdown('# Title {height=-5}\n', false)).toThrow(
      /height must be a number \(0-100\)/,
    );
  });

  test('left/top past 100 still throw', () => {
    expect(() => renderMarkdown('# Title {left=150}\n', false)).toThrow(
      /left must be a number/,
    );
  });

  test('a negative left/top bleeds off the top/left edge (issue #327) rather than throwing', () => {
    const html = renderMarkdown('# Title {left=-20 top=-10}\n', false);
    expect(html).toContain('--emiljs-pos-x: -20%');
    expect(html).toContain('--emiljs-pos-y: -10%');
  });
});

describe('renderMarkdown opacity attribute (contract SPEC A13, issue #208)', () => {
  test('an opacity attribute emits a --emiljs-pos-o declaration and the positioned marker', () => {
    const html = renderMarkdown('# Title {opacity=0.5}\n', false);
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain('--emiljs-pos-o: 0.5');
  });

  test('the opacity attr itself does not pass through as a literal attribute', () => {
    const html = renderMarkdown('# Title {opacity=0.5}\n', false);
    expect(html).not.toContain('opacity=');
  });

  test('the opacity style survives sanitizing mode', () => {
    const html = renderMarkdown('# Title {opacity=0.5}\n', true);
    expect(html).toContain('--emiljs-pos-o:0.5');
  });

  test('a non-numeric value throws at build time', () => {
    expect(() => renderMarkdown('# Title {opacity=abc}\n', false)).toThrow(
      /opacity must be a number/,
    );
  });

  test('an out-of-range opacity throws at build time', () => {
    expect(() => renderMarkdown('# Title {opacity=1.5}\n', false)).toThrow(
      /opacity must be a number \(0-1\)/,
    );
  });

  test('a negative opacity throws at build time', () => {
    expect(() => renderMarkdown('# Title {opacity=-0.1}\n', false)).toThrow(
      /opacity must be a number \(0-1\)/,
    );
  });

  test('opacity combines with other position axes', () => {
    const html = renderMarkdown('# Title {left=10 opacity=0.2}\n', false);
    expect(html).toContain('--emiljs-pos-x: 10%');
    expect(html).toContain('--emiljs-pos-o: 0.2');
  });
});

describe('renderMarkdown flip attribute (contract SPEC A13, issue #210)', () => {
  test('flip=horizontal emits only --emiljs-pos-flip-x', () => {
    const html = renderMarkdown('# Title {flip=horizontal}\n', false);
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain('--emiljs-pos-flip-x: -1');
    expect(html).not.toContain('--emiljs-pos-flip-y');
  });

  test('flip=vertical emits only --emiljs-pos-flip-y', () => {
    const html = renderMarkdown('# Title {flip=vertical}\n', false);
    expect(html).toContain('--emiljs-pos-flip-y: -1');
    expect(html).not.toContain('--emiljs-pos-flip-x');
  });

  test('flip=both emits both flip declarations', () => {
    const html = renderMarkdown('# Title {flip=both}\n', false);
    expect(html).toContain('--emiljs-pos-flip-x: -1');
    expect(html).toContain('--emiljs-pos-flip-y: -1');
  });

  test('the flip attr itself does not pass through as a literal attribute', () => {
    const html = renderMarkdown('# Title {flip=horizontal}\n', false);
    expect(html).not.toContain('flip=');
  });

  test('the flip style survives sanitizing mode', () => {
    const html = renderMarkdown('# Title {flip=both}\n', true);
    expect(html).toContain('--emiljs-pos-flip-x:-1');
    expect(html).toContain('--emiljs-pos-flip-y:-1');
  });

  test('an invalid flip value throws at build time', () => {
    expect(() => renderMarkdown('# Title {flip=diagonal}\n', false)).toThrow(
      /flip must be "horizontal", "vertical", or "both"/,
    );
  });

  test('flip combines with other position axes', () => {
    const html = renderMarkdown('# Title {left=10 flip=horizontal}\n', false);
    expect(html).toContain('--emiljs-pos-x: 10%');
    expect(html).toContain('--emiljs-pos-flip-x: -1');
  });
});

describe('renderMarkdown crop attribute (contract SPEC A13, issue #209)', () => {
  test('a symmetric crop emits a matching scale and a centered origin', () => {
    const html = renderMarkdown(
      '::: {crop=25,0,25,0}\n![alt](a.png)\n:::\n',
      false,
    );
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain('--emiljs-pos-crop-sx: 2');
    expect(html).toContain('--emiljs-pos-crop-sy: 1');
    expect(html).toContain('--emiljs-pos-crop-ox: 50%');
    expect(html).toContain('--emiljs-pos-crop-oy: 50%');
  });

  test('an asymmetric crop emits a non-centered origin', () => {
    const html = renderMarkdown(
      '::: {crop=0,0,50,0}\n![alt](a.png)\n:::\n',
      false,
    );
    expect(html).toContain('--emiljs-pos-crop-sx: 2');
    expect(html).toContain('--emiljs-pos-crop-ox: 0%');
  });

  test('the crop attr itself does not pass through as a literal attribute', () => {
    const html = renderMarkdown(
      '::: {crop=10,10,10,10}\n![alt](a.png)\n:::\n',
      false,
    );
    expect(html).not.toContain('crop=');
  });

  test('the crop style survives sanitizing mode', () => {
    const html = renderMarkdown(
      '::: {crop=10,10,10,10}\n![alt](a.png)\n:::\n',
      true,
    );
    expect(html).toContain('--emiljs-pos-crop-sx:1.25');
    expect(html).toContain('--emiljs-pos-crop-ox:50%');
  });

  test('a malformed crop throws at build time', () => {
    expect(() =>
      renderMarkdown('::: {crop=10,10,10}\n![alt](a.png)\n:::\n', false),
    ).toThrow(/crop must be four comma-separated numbers/);
  });

  test('an out-of-range crop component throws at build time', () => {
    expect(() =>
      renderMarkdown('::: {crop=10,10,10,150}\n![alt](a.png)\n:::\n', false),
    ).toThrow(/crop must be four comma-separated numbers \(0-100\)/);
  });

  test('a crop that leaves nothing visible throws at build time', () => {
    expect(() =>
      renderMarkdown('::: {crop=50,0,50,0}\n![alt](a.png)\n:::\n', false),
    ).toThrow(/crop insets must leave part of the image visible/);
  });

  test('crop combines with other position axes', () => {
    const html = renderMarkdown(
      '::: {left=10 crop=10,0,10,0}\n![alt](a.png)\n:::\n',
      false,
    );
    expect(html).toContain('--emiljs-pos-x: 10%');
    expect(html).toContain('--emiljs-pos-crop-sx: 1.25');
  });
});

describe('renderMarkdown placeholder attribute (contract SPEC A25)', () => {
  test('an empty block with the attribute gets the marker + prompt text', () => {
    const html = renderMarkdown(
      '# {placeholder="Click to add title"}\n',
      false,
    );
    expect(html).toContain('data-emiljs-placeholder="true"');
    expect(html).toContain('data-emiljs-placeholder-text="Click to add title"');
  });

  test('the placeholder attr itself does not pass through as a literal attribute', () => {
    const html = renderMarkdown(
      '# {placeholder="Click to add title"}\n',
      false,
    );
    expect(html).not.toMatch(/(?<!data-emiljs-)placeholder=/);
  });

  test('a block with literal content ignores the attribute entirely', () => {
    const html = renderMarkdown(
      '# Real title {placeholder="Click to add title"}\n',
      false,
    );
    expect(html).not.toContain('data-emiljs-placeholder');
    expect(html).toContain('Real title');
  });

  test('no placeholder attr leaves blocks unaffected', () => {
    const html = renderMarkdown('# Title\n', false);
    expect(html).not.toContain('data-emiljs-placeholder');
  });

  test('the placeholder attribute survives sanitizing mode', () => {
    const html = renderMarkdown('# {placeholder="Click to add title"}\n', true);
    expect(html).toContain('data-emiljs-placeholder="true"');
    expect(html).toContain('data-emiljs-placeholder-text="Click to add title"');
  });
});

describe('renderMarkdown image placeholder attribute (contract SPEC A26)', () => {
  test('an empty-src image with the attribute gets the marker + prompt text', () => {
    const html = renderMarkdown(
      '![Click to add a picture](){placeholder="Click to add a picture"}\n',
      false,
    );
    expect(html).toContain('data-emiljs-placeholder="true"');
    expect(html).toContain(
      'data-emiljs-placeholder-text="Click to add a picture"',
    );
    expect(html).toContain('<img src=""');
  });

  test("the image's alt text is unaffected by placeholder status", () => {
    const html = renderMarkdown(
      '![Click to add a picture](){placeholder="Click to add a picture"}\n',
      false,
    );
    expect(html).toContain('alt="Click to add a picture"');
  });

  test('the placeholder attr itself does not pass through as a literal attribute', () => {
    const html = renderMarkdown(
      '![Click to add a picture](){placeholder="Click to add a picture"}\n',
      false,
    );
    expect(html).not.toMatch(/(?<!data-emiljs-)placeholder=/);
  });

  test('an image with a real src ignores the attribute entirely', () => {
    const html = renderMarkdown(
      '![Click to add a picture](real.jpg){placeholder="Click to add a picture"}\n',
      false,
    );
    expect(html).not.toContain('data-emiljs-placeholder');
    expect(html).toContain('src="real.jpg"');
  });

  test('no placeholder attr leaves images unaffected', () => {
    const html = renderMarkdown('![alt](real.jpg)\n', false);
    expect(html).not.toContain('data-emiljs-placeholder');
  });

  test('the image placeholder attribute survives sanitizing mode', () => {
    const html = renderMarkdown(
      '![Click to add a picture](){placeholder="Click to add a picture"}\n',
      true,
    );
    expect(html).toContain('data-emiljs-placeholder="true"');
    expect(html).toContain(
      'data-emiljs-placeholder-text="Click to add a picture"',
    );
  });
});

describe('image captions (contract SPEC A29, issue #85)', () => {
  const src = '![A view of the bay](bay.jpg)\n\nThe bay at sunset {.caption}\n';

  test('an image paragraph followed by a {.caption} paragraph merges into one figure/figcaption', () => {
    const html = renderMarkdown(src, false);
    expect(html).toContain('<figure');
    expect(html).toContain('<img src="bay.jpg" alt="A view of the bay"');
    expect(html).toContain('<figcaption>The bay at sunset</figcaption>');
    expect(html).toContain('</figure>');
  });

  test('the figure carries the one block anchor; the figcaption is not separately anchored', () => {
    const html = renderMarkdown(src, false);
    expect(html).toContain('<figure data-emiljs-anchor="b0">');
    expect(html).not.toMatch(/data-emiljs-anchor="b1"/);
  });

  test('.caption is consumed, not passed through as a literal class', () => {
    const html = renderMarkdown(src, false);
    expect(html).not.toContain('class="caption"');
  });

  test('other classes alongside .caption survive on the figcaption', () => {
    const html = renderMarkdown(
      '![alt](bay.jpg)\n\nCaption text {.caption .note}\n',
      false,
    );
    expect(html).toContain(
      '<figcaption class="note">Caption text</figcaption>',
    );
  });

  test('alt text is unaffected by the figure wrapping', () => {
    const html = renderMarkdown(src, false);
    expect(html).toContain('alt="A view of the bay"');
  });

  test('a two-paragraph image-then-text sequence with no .caption class is unaffected', () => {
    const html = renderMarkdown(
      '![alt](bay.jpg)\n\nJust a paragraph.\n',
      false,
    );
    expect(html).not.toContain('<figure');
    expect(html).toContain('<p data-emiljs-anchor="b0">');
    expect(html).toContain('<p data-emiljs-anchor="b1">Just a paragraph.</p>');
  });

  test('a {.caption}-marked paragraph with no preceding image paragraph is unaffected', () => {
    const html = renderMarkdown('Just text {.caption}\n', false);
    expect(html).not.toContain('<figure');
    expect(html).toContain('<p class="caption"');
  });

  test('survives sanitizing mode', () => {
    const html = renderMarkdown(src, true);
    expect(html).toContain('<figure');
    expect(html).toContain('<figcaption>The bay at sunset</figcaption>');
    expect(html).toContain('</figure>');
  });

  test('blockAnchors agrees with renderMarkdown on the single merged anchor', () => {
    const blocks = blockAnchors(src);
    expect(blocks.map((b) => b.anchor)).toEqual(['b0']);
  });
});

describe('attribute syntax (issue #82)', () => {
  test('a heading gets a trailing {.class} on itself', () => {
    const html = renderMarkdown('# Header {.style-me}\n', false);
    expect(html).toContain(
      '<h1 class="style-me" data-emiljs-anchor="b0">Header</h1>',
    );
  });

  test('a bare paragraph with no preceding inline markup gets the class on the whole paragraph', () => {
    const html = renderMarkdown('Some text {.caption}\n', false);
    expect(html).toContain(
      '<p class="caption" data-emiljs-anchor="b0">Some text</p>',
    );
  });

  test('inline markup right before the brace gets the class instead of the paragraph', () => {
    const html = renderMarkdown(
      'paragraph *style me*{.red} more text\n',
      false,
    );
    expect(html).toContain('<em class="red">style me</em>');
    expect(html).not.toContain('<p class="red">');
  });

  test('an image gets attribute syntax attached directly', () => {
    const html = renderMarkdown('![alt](img.png){.fit-cover}\n', false);
    expect(html).toContain('<img src="img.png" alt="alt" class="fit-cover" />');
  });

  test('inline code in alt text is kept as plain text, not dropped', () => {
    // markdown-it's own `renderInlineAsText` (which the default `image` rule
    // uses to compute `alt`) has no `code_inline` case, so this would
    // otherwise silently lose the word entirely rather than just losing the
    // backtick formatting.
    const html = renderMarkdown(
      '![see the `rotate` attribute](img.png)\n',
      false,
    );
    expect(html).toContain('alt="see the rotate attribute"');
  });

  test('#id follows the same attachment rule and combines with .class', () => {
    const html = renderMarkdown('## Heading {.style-me #toc-1}\n', false);
    expect(html).toContain(
      '<h2 class="style-me" id="toc-1" data-emiljs-anchor="b0">Heading</h2>',
    );
  });

  test('markdown-it-attrs is unrestricted: an out-of-allowlist attribute passes through on the trusted path', () => {
    const html = renderMarkdown(`paragraph {onclick="alert('hi')"}\n`, false);
    expect(html).toContain('onclick="alert');
  });

  test('and is stripped under --sanitize, same as the equivalent raw HTML would be', () => {
    const html = renderMarkdown(`paragraph {onclick="alert('hi')"}\n`, true);
    expect(html).not.toContain('onclick');
  });

  test('id survives sanitizing mode, same as class', () => {
    const html = renderMarkdown('paragraph {#custom-id}\n', true);
    expect(html).toContain('id="custom-id"');
  });

  test('a paragraph/heading/blockquote text-align style survives sanitizing (contextual toolbar alignment)', () => {
    expect(
      renderMarkdown('paragraph {style="text-align: center"}\n', true),
    ).toContain('style="text-align:center"');
    expect(
      renderMarkdown('# Heading {style="text-align: right"}\n', true),
    ).toContain('style="text-align:right"');
    expect(
      renderMarkdown('> Quote {style="text-align: left"}\n', true),
    ).toContain('style="text-align:left"');
  });

  test('a paragraph font-size in em survives sanitizing, alongside text-align; absolute units are stripped', () => {
    expect(
      renderMarkdown(
        'big {style="text-align: center; font-size: 1.4em"}\n',
        true,
      ),
    ).toContain('style="text-align:center;font-size:1.4em"');
    expect(
      renderMarkdown('huge {style="font-size: 400px"}\n', true),
    ).not.toContain('font-size');
  });

  test('a text-align style on a tag not in the alignment allow-list is stripped under --sanitize', () => {
    const html = renderMarkdown('- item {style="text-align: center"}\n', true);
    expect(html).not.toContain('text-align');
  });

  test('any other style property on an alignable tag is stripped under --sanitize', () => {
    const html = renderMarkdown(
      'paragraph {style="text-align: center; color: red"}\n',
      true,
    );
    expect(html).toContain('text-align:center');
    expect(html).not.toContain('color');
  });
});

describe('.step authoring sugar (SPEC A8)', () => {
  test('{.step} translates to data-step, not a literal class', () => {
    const html = renderMarkdown('- First {.step}\n', false);
    expect(html).toContain('<li data-step="">First</li>');
    expect(html).not.toContain('class="step"');
  });

  test('other classes alongside .step survive as real classes', () => {
    const html = renderMarkdown('- First {.step .foo}\n', false);
    expect(html).toContain('class="foo"');
    expect(html).toContain('data-step=""');
  });

  test('at=N becomes data-step-at alongside the shorthand', () => {
    const html = renderMarkdown('- First {.step at=2}\n', false);
    expect(html).toContain('<li data-step="" data-step-at="2">First</li>');
    expect(html).not.toContain(' at=');
  });

  test('a non-integer at throws at build time', () => {
    expect(() => renderMarkdown('- First {.step at=abc}\n', false)).toThrow(
      /non-negative integer/,
    );
  });

  test('a negative at throws at build time', () => {
    expect(() => renderMarkdown('- First {.step at=-1}\n', false)).toThrow(
      /non-negative integer/,
    );
  });

  test('a bare at on an element that is not a step is left alone', () => {
    const html = renderMarkdown('- First {at=2}\n', false);
    expect(html).not.toContain('data-step');
  });

  test('data-step and data-step-at survive sanitizing mode, same as class/id', () => {
    const html = renderMarkdown('- First {.step at=3}\n', true);
    expect(html).toContain('<li data-step data-step-at="3">First</li>');
  });

  test('.step combines with #id, leaving no empty class attribute behind', () => {
    const html = renderMarkdown('- First {.step #s1}\n', false);
    expect(html).toContain('data-step=""');
    expect(html).toContain('id="s1"');
    expect(html).not.toContain('class=');
  });

  test('.step in the middle of a class list preserves the order of the rest', () => {
    const html = renderMarkdown('- First {.foo .step .bar}\n', false);
    expect(html).toContain('class="foo bar"');
    expect(html).toContain('data-step=""');
  });

  test('a class merely containing "step" as a substring is left alone (exact-token match only)', () => {
    const html = renderMarkdown('- First {.stepper}\n', false);
    expect(html).toContain('class="stepper"');
    expect(html).not.toContain('data-step');
  });
});

describe('.incremental authoring sugar (issue #185)', () => {
  const count = (html: string) => (html.match(/data-step=""/g) ?? []).length;

  test('a fenced div around a list steps each item', () => {
    const html = renderMarkdown(
      '::: incremental\n- hello\n- new\n- world\n:::\n',
      false,
    );
    expect(count(html)).toBe(3);
    expect(html).toContain('<li data-step="">hello</li>');
    expect(html).not.toMatch(/<ul[^>]*data-step/);
  });

  test('a fenced div around paragraphs steps each paragraph', () => {
    const html = renderMarkdown(
      '::: incremental\nhello\n\nnew\n\nworld\n:::\n',
      false,
    );
    expect(count(html)).toBe(3);
    expect(html).toContain('<p data-step="">hello</p>');
    expect(html).not.toMatch(/<div[^>]*data-step/);
  });

  test('a list with the class steps its items', () => {
    const html = renderMarkdown('- a\n- b\n{.incremental}\n', false);
    expect(count(html)).toBe(2);
  });

  test('nested sublist items are not stepped', () => {
    const html = renderMarkdown(
      '::: incremental\n- a\n  - inner\n- b\n:::\n',
      false,
    );
    expect(count(html)).toBe(2);
  });

  test('an explicit .step on an item keeps its own attributes', () => {
    const html = renderMarkdown(
      '::: incremental\n- a {.step at=3}\n- b\n:::\n',
      false,
    );
    expect(count(html)).toBe(2);
    expect(html).toContain('data-step-at="3"');
  });

  test('a div without the class is untouched', () => {
    const html = renderMarkdown('::: foo\n- a\n- b\n:::\n', false);
    expect(html).not.toContain('data-step');
  });
});

describe('step constructs (SPEC A45)', () => {
  test('count=N becomes data-step-count', () => {
    const html = renderMarkdown('- Code {.step count=3}\n', false);
    expect(html).toContain('<li data-step="" data-step-count="3">Code</li>');
  });

  test.each(['0', '-1', 'abc', '1.5'])(
    'count=%s throws at build time',
    (value) => {
      expect(() =>
        renderMarkdown(`- Code {.step count=${value}}\n`, false),
      ).toThrow(/count must be a positive integer/);
    },
  );

  test('for="#chart" becomes data-step-for', () => {
    const html = renderMarkdown('::: {.step for="#chart"}\n:::\n', false);
    expect(html).toContain('data-step-for="#chart"');
  });

  test.each(['', '[data-x', 'a)', '(x'])(
    'a malformed for selector (%j) throws at build time',
    (value) => {
      expect(() =>
        renderMarkdown(`::: {.step for="${value}"}\n:::\n`, false),
      ).toThrow(/for must be a CSS selector/);
    },
  );

  test('reveal=none becomes data-step-reveal, any other value throws', () => {
    expect(renderMarkdown('- Kept {.step reveal=none}\n', false)).toContain(
      'data-step-reveal="none"',
    );
    expect(() => renderMarkdown('- Kept {.step reveal=fade}\n', false)).toThrow(
      /reveal must be "none"/,
    );
  });

  test('an empty fenced div with .step is a gate: it carries the markers and no content', () => {
    const html = renderMarkdown('::: {.step for=".spot"}\n:::\n', false);
    expect(html).toMatch(
      /<div data-step="" data-step-for="\.spot"[^>]*><\/div>/,
    );
  });

  test('the keys are only consumed on a step, so a plain block keeps them', () => {
    const html = renderMarkdown('- Plain {count=3 reveal=none for=x}\n', false);
    expect(html).not.toContain('data-step');
    expect(html).toContain('count="3"');
  });

  test('the constructs combine with at', () => {
    const html = renderMarkdown(
      '- Code {.step at=2 count=3 reveal=none}\n',
      false,
    );
    expect(html).toContain('data-step-at="2"');
    expect(html).toContain('data-step-count="3"');
    expect(html).toContain('data-step-reveal="none"');
  });

  test('every known key and free-form data-step-* payload survive sanitizing mode', () => {
    const html = renderMarkdown(
      '::: {.step at=2 count=3 for="#x" reveal=none data-step-turn=4}\n:::\n',
      true,
    );
    for (const name of ['at', 'count', 'for', 'reveal', 'turn']) {
      expect(html).toContain(`data-step-${name}=`);
    }
  });

  test('a raw data-step-count is validated like the bare key', () => {
    expect(() =>
      renderMarkdown('- Plain {data-step-count=0}\n', false),
    ).toThrow(/count must be a positive integer/);
  });
});

describe('removed fragment spellings (SPEC A8)', () => {
  test.each([
    ['{.fragment}'],
    ['{.fragment .foo}'],
    ['{data-fragment}'],
    ['{data-fragment=true}'],
    ['{data-fragment-index=2}'],
    ['{.step fragment-index=2}'],
  ])('%s throws a migration error naming .step and at', (attrs) => {
    expect(() => renderMarkdown(`- First ${attrs}\n`, false)).toThrow(
      /renamed to \`\.step\`/,
    );
  });

  test('a raw-HTML data-fragment is dropped by the sanitizer, not turned into a step', () => {
    const html = renderMarkdown('<p data-fragment>old</p>\n', true);
    expect(html).not.toContain('data-fragment');
    expect(html).not.toContain('data-step');
  });
});

describe('content-role emission (Grammar of Slides, phase 1)', () => {
  test('a heading gets no title role outside a title/section variant', () => {
    const html = renderMarkdown('# Nord\n', false, null);
    expect(html).not.toContain('data-role');
  });

  test('a heading on a title-variant slide is the title role', () => {
    const html = renderMarkdown('# Nord\n', false, 'title');
    expect(html).toContain('<h1 data-emiljs-anchor="b0" data-role="title">');
  });

  test('a heading on a section-variant slide is the title role', () => {
    const html = renderMarkdown('# Nord\n', false, 'section');
    expect(html).toContain('data-role="title"');
  });

  test('a heading on any other variant is not the title role', () => {
    const html = renderMarkdown('# Nord\n', false, 'focus wide');
    expect(html).not.toContain('data-role');
  });

  test('the paragraph right after a title-variant heading is the subtitle role', () => {
    const html = renderMarkdown(
      '# Nord\n\nFour palettes, one arctic mood\n',
      false,
      'title',
    );
    expect(html).toContain('data-role="title"');
    expect(html).toContain('data-role="subtitle"');
  });

  test('only the first heading is tagged title; a later heading is untouched', () => {
    const html = renderMarkdown('# Nord\n\n## Details\n', false, 'title');
    expect(html).toContain('<h1 data-emiljs-anchor="b0" data-role="title">');
    expect(html).toContain('<h2 data-emiljs-anchor="b1">Details</h2>');
  });

  test('a blockquote is the quote role', () => {
    const html = renderMarkdown('> Ship it anyway.\n', false);
    expect(html).toContain('data-role="quote"');
  });

  test('a single-paragraph blockquote has no attribution role', () => {
    const html = renderMarkdown('> Ship it anyway.\n', false);
    expect(html).not.toContain('data-role="attribution"');
  });

  test("a blockquote's last of several paragraphs is the attribution role", () => {
    const html = renderMarkdown(
      '> Ship it anyway.\n>\n> The pager goes off at 3am.\n>\n> — Emil\n',
      false,
    );
    expect(html).toContain('data-role="quote"');
    expect(html).toContain('data-role="attribution"');
    // Only the last paragraph carries it.
    expect(html.match(/data-role="attribution"/g)).toHaveLength(1);
  });
});

describe('fenced divs (issue #117)', () => {
  test('a bare fence wraps its content in a plain div', () => {
    const html = renderMarkdown(':::\ntext\n:::\n', false);
    expect(html).toContain('<div data-emiljs-anchor="b0">');
    expect(html).toContain('<p>text</p>');
    expect(html).toContain('</div>');
  });

  test('a braced {.class} attribute sets the class', () => {
    const html = renderMarkdown('::: {.panes}\nLeft\n\nRight\n:::\n', false);
    expect(html).toContain('<div class="panes" data-emiljs-anchor="b0">');
    expect(html).toContain('<p>Left</p>');
    expect(html).toContain('<p>Right</p>');
  });

  test('#id follows the same attachment rule and combines with .class', () => {
    const html = renderMarkdown('::: {.panes #main}\ntext\n:::\n', false);
    expect(html).toContain(
      '<div class="panes" id="main" data-emiljs-anchor="b0">',
    );
  });

  test('markdown-it-attrs is unrestricted here too: an out-of-allowlist attribute passes through on the trusted path', () => {
    const html = renderMarkdown('::: {onclick="alert(1)"}\ntext\n:::\n', false);
    expect(html).toContain('onclick="alert(1)"');
  });

  test('and is stripped under --sanitize, same as the equivalent raw HTML would be', () => {
    const html = renderMarkdown('::: {onclick="alert(1)"}\ntext\n:::\n', true);
    expect(html).not.toContain('onclick');
  });

  test('nested fences match by colon count, Pandoc-style', () => {
    const html = renderMarkdown(
      ':::::  {.outer}\nBefore\n\n::: {.inner}\nInside\n:::\n\nAfter\n:::::\n',
      false,
    );
    expect(html).toContain('<div class="outer" data-emiljs-anchor="b0">');
    expect(html).toContain('<div class="inner">');
    expect(html).toContain('<p>Before</p>');
    expect(html).toContain('<p>Inside</p>');
    expect(html).toContain('<p>After</p>');
    // The inner div closes before the outer one.
    expect(html.indexOf('</div>')).toBeLessThan(html.lastIndexOf('</div>'));
  });

  test('an unterminated fence auto-closes at the end of the enclosing block, rather than failing', () => {
    const html = renderMarkdown('::: {.panes}\ntext\n', false);
    expect(html).toContain('<div class="panes" data-emiljs-anchor="b0">');
    expect(html).toContain('<p>text</p>');
    expect(html).toContain('</div>');
  });

  test('inner content is not itself anchored (nested content, like list items, is not anchored)', () => {
    const blocks = blockAnchors('::: {.panes}\nOne\n\nTwo\n:::\n');
    expect(blocks.map((b) => b.anchor)).toEqual(['b0']);
  });

  test('the wrapper survives sanitizing mode', () => {
    const html = renderMarkdown('::: {.panes}\ntext\n:::\n', true);
    expect(html).toContain('<div class="panes"');
    expect(html).toContain('</div>');
  });

  test('a positioned fenced div gets the same data-emiljs-positioned + style treatment as any other block', () => {
    const html = renderMarkdown(
      '::: {.panes left=10 top=5}\ntext\n:::\n',
      false,
    );
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain('style="--emiljs-pos-x: 10%; --emiljs-pos-y: 5%"');
  });
});

describe('nestedTextRegions (issue #302)', () => {
  test('gives each direct child of a fenced-div wrapper its own line range', () => {
    const src = '::: {.panes}\nOne\n\nTwo\n:::\n';
    const block = blockAnchors(src)[0]!;
    const regions = nestedTextRegions(src, block);
    const lines = src.split('\n');
    expect(
      regions.map((r) => lines.slice(r.startLine, r.endLine).join('\n')),
    ).toEqual(['One', 'Two']);
  });

  test('a .columns wrapper reports each .column div as its own (still-fenced) region', () => {
    const src =
      ':::: {.columns}\n::: {.column}\nLeft\n:::\n\n::: {.column}\nRight\n:::\n::::\n';
    const block = blockAnchors(src)[0]!;
    const regions = nestedTextRegions(src, block);
    const lines = src.split('\n');
    expect(
      regions.map((r) => lines.slice(r.startLine, r.endLine).join('\n')),
    ).toEqual(['::: {.column}\nLeft', '::: {.column}\nRight']);
  });

  test("line ranges are absolute (offset by the wrapper block's own startLine), not relative to the wrapper", () => {
    const src = '# Title\n\n::: {.panes}\nOne\n\nTwo\n:::\n';
    const block = blockAnchors(src)[1]!;
    expect(block.startLine).toBe(2);
    const regions = nestedTextRegions(src, block);
    expect(regions[0]!.startLine).toBe(3);
  });
});

describe('bundled columns/rows split primitive (issue #79)', () => {
  test('.columns/.column is just two nested fenced divs, outer fence with more colons', () => {
    const html = renderMarkdown(
      ':::: {.columns}\n::: {.column}\nLeft\n:::\n\n::: {.column}\nRight\n:::\n::::\n',
      false,
    );
    expect(html).toContain('<div class="columns" data-emiljs-anchor="b0">');
    expect(html).toContain('<div class="column">\n<p>Left</p>\n</div>');
    expect(html).toContain('<div class="column">\n<p>Right</p>\n</div>');
  });

  test('a ratio is authored via the existing width attribute (A13), same as any other block', () => {
    const html = renderMarkdown(
      ':::: {.rows}\n::: {.row width=60}\nTop\n:::\n\n::: {.row}\nBottom\n:::\n::::\n',
      false,
    );
    expect(html).toContain('data-emiljs-positioned="true"');
    expect(html).toContain('style="--emiljs-pos-w: 60%"');
  });

  test('.columns and .rows classes survive sanitizing mode, same as any other class', () => {
    const html = renderMarkdown(
      ':::::: {.rows}\n::::: {.row}\n:::: {.columns}\n::: {.column}\ntext\n:::\n::::\n:::::\n::::::\n',
      true,
    );
    expect(html).toContain('class="rows"');
    expect(html).toContain('class="row"');
    expect(html).toContain('class="columns"');
    expect(html).toContain('class="column"');
  });
});

describe('structural raw HTML survives --sanitize (issue #83)', () => {
  test('a div + figure/figcaption wrapper builds identically with and without --sanitize', () => {
    const src =
      '<div class="panes">\n<figure><img src="a.png" alt=""><figcaption>caption</figcaption></figure>\n<p>text</p>\n</div>\n';
    const plain = renderMarkdown(src, false);
    const sanitized = renderMarkdown(src, true);
    // sanitize-html re-serializes `<img>` as self-closing; normalize that one
    // difference before comparing, since everything else should match exactly.
    expect(sanitized.replace(' />', '>')).toBe(plain);
    expect(sanitized).toContain('<div class="panes">');
    expect(sanitized).toContain('<figure>');
    expect(sanitized).toContain('<figcaption>caption</figcaption>');
    expect(sanitized).toContain('</figure>');
    expect(sanitized).toContain('</div>');
  });

  test("a bare section is stripped under --sanitize (it would collide with the emitter's own slide-per-section contract)", () => {
    const html = renderMarkdown('<section>text</section>\n', true);
    expect(html).not.toContain('<section');
    expect(html).not.toContain('</section>');
    expect(html).toContain('text');
  });
});

describe('style via attribute syntax takes priority over position attrs (issue #82, decision 5)', () => {
  test('an author-set style on a positioned block wins on overlapping properties', () => {
    const src = 'text {left=10 top=5 style="--emiljs-pos-x: 99%"}\n';
    const html = renderMarkdown(src, false);
    // Author's --emiljs-pos-x (99%) comes after (and so overrides) the
    // position-derived one (10%); --emiljs-pos-y (not overridden) still applies.
    expect(html).toMatch(
      /style="--emiljs-pos-x: 10%; --emiljs-pos-y: 5%; --emiljs-pos-x: 99%"/,
    );
  });

  test('a positioned block with no author-set style is unaffected by the merge change', () => {
    const html = renderMarkdown('text {left=10}\n', false);
    expect(html).toContain('style="--emiljs-pos-x: 10%"');
  });

  test('a non--emiljs-pos-* author style is stripped under --sanitize, same as any other style value', () => {
    const html = renderMarkdown('text {style="color:red"}\n', true);
    expect(html).not.toContain('color');
  });

  test('an author-set style with no position attrs at all passes through untouched', () => {
    const html = renderMarkdown('text {style="color:red"}\n', false);
    expect(html).toContain('style="color:red"');
    expect(html).not.toContain('--emiljs-pos-');
  });

  test('an author-set style survives on a block with no position attrs of its own', () => {
    const src = 'text {style="color:red"}\n\nother {left=5}\n';
    const html = renderMarkdown(src, false);
    expect(html).toContain('style="color:red"');
  });
});
