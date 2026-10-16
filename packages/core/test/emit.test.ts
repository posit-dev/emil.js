import { describe, expect, test } from 'vitest';
import { emit } from '../src/emit.js';
import { parse } from '../src/parse.js';

const render = (src: string, sanitize = false) =>
  emit(parse(src), { sanitize }).html;

describe('emit trust boundary', () => {
  const xss = `# Title\n\n<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n`;

  test('trusted mode passes raw HTML through', () => {
    const html = render(xss, false);
    expect(html).toContain('<script>');
    expect(html).toContain('onerror');
  });

  test('sanitizing mode strips a known XSS payload', () => {
    const html = render(xss, true);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('onerror');
    expect(html).toContain('<h1 data-emiljs-anchor="b0">Title</h1>'); // benign content survives
  });
});

describe('emit position attributes (SPEC A13)', () => {
  test('emits the marker + custom properties on the positioned block', () => {
    const html = render('# Title {left=10 width=40}\n');
    expect(html).toContain(
      '<h1 data-emiljs-positioned="true" style="--emiljs-pos-x: 10%; --emiljs-pos-w: 40%" data-emiljs-anchor="b0">Title</h1>',
    );
  });

  test('a deck with no position attrs is unaffected', () => {
    const html = render('# Title\n');
    expect(html).not.toContain('data-emiljs-positioned');
  });
});

describe('emit background framing (SPEC A3, issue #331)', () => {
  const deck = (extra: string) =>
    `---\n---\n\n---\nbackground: url(a.png)\n${extra}---\n\n# Title\n`;

  test('emits position as unitless x/y and size verbatim, after --slide-bg', () => {
    const html = render(
      deck('background-position: 10% -5.5%\nbackground-size: 80% 60%\n'),
    );
    expect(html).toContain(
      '--slide-bg: url(a.png); --slide-bg-x: 10; --slide-bg-y: -5.5; --slide-bg-size: 80% 60%',
    );
  });

  test('a background with no framing emits only --slide-bg', () => {
    const html = render(deck(''));
    expect(html).toContain('--slide-bg: url(a.png)');
    expect(html).not.toContain('--slide-bg-x');
    expect(html).not.toContain('--slide-bg-size');
  });

  test('a layered image list is emitted verbatim in --slide-bg', () => {
    const list =
      'linear-gradient(rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0.55)), url(a.png)';
    const html = render(
      `---\n---\n\n---\nbackground: "${list}"\n---\n\n# Title\n`,
    );
    expect(html).toContain(`--slide-bg: ${list}`);
  });

  test('a malformed position is rejected by the schema', () => {
    expect(() => render(deck('background-position: center\n'))).toThrow();
  });
});

describe('emit video and iframe backgrounds (SPEC A37, issue #187)', () => {
  const slide = (fm: string, defaults = '') =>
    `---\n${defaults}---\n\n---\n${fm}---\n\n# Title\n`;

  test('a video background is a decorative muted looping video before the surface', () => {
    const html = render(slide('background-video: loop.mp4\n'));
    expect(html).toContain(
      '<div class="emiljs-bg" aria-hidden="true">\n<video src="loop.mp4" autoplay muted loop playsinline tabindex="-1"></video>\n</div>\n<div class="emiljs-surface">',
    );
    expect(html).not.toContain('controls');
  });

  test('an iframe background forces the sandbox and emits no allow attribute', () => {
    const html = render(
      slide('background-iframe: https://example.com/embed\n'),
    );
    expect(html).toContain(
      '<iframe src="https://example.com/embed" title="" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" tabindex="-1"></iframe>',
    );
    expect(html).not.toContain('allow=');
  });

  test('a non-https iframe or a script-scheme video is rejected', () => {
    expect(() =>
      render(slide('background-iframe: http://example.com\n')),
    ).toThrow();
    expect(() =>
      render(slide('background-iframe: javascript:alert(1)\n')),
    ).toThrow();
    expect(() =>
      render(slide('background-video: "javascript:alert(1)"\n')),
    ).toThrow();
  });

  test('video and iframe are mutually exclusive', () => {
    expect(() =>
      render(
        slide(
          'background-video: a.mp4\nbackground-iframe: https://example.com\n',
        ),
      ),
    ).toThrow(/mutually exclusive/);
  });

  test('cascades from defaults and a slide own kind replaces it', () => {
    const defaults = 'defaults:\n  background-video: loop.mp4\n';
    expect(render(slide('', defaults))).toContain('<video src="loop.mp4"');
    const html = render(
      slide('background-iframe: https://example.com\n', defaults),
    );
    expect(html).toContain('<iframe');
    expect(html).not.toContain('<video');
  });

  test('coexists with a CSS background', () => {
    const html = render(
      slide('background: url(a.png)\nbackground-video: loop.mp4\n'),
    );
    expect(html).toContain('--slide-bg: url(a.png)');
    expect(html).toContain('<video');
  });
});

describe('emit percent shorthand on length tokens (SPEC A11)', () => {
  const deck = (style: string) =>
    `---\n---\n\n---\nstyle:\n${style}---\n\n# Title\n`;

  test('a bare percentage is a share of the slide basis', () => {
    const html = render(deck('  font-size: 1.55%\n  gap: 0.4em\n'));
    expect(html).toContain(
      '--emiljs-font-size: calc(var(--emiljs-basis) * 0.0155); --emiljs-gap: 0.4em',
    );
  });

  test('a percentage on a non-length token passes through verbatim', () => {
    expect(render(deck('  accent: 50%\n'))).toContain('--emiljs-accent: 50%');
  });

  test('a non-percentage length value passes through verbatim', () => {
    expect(render(deck('  font-size: 24px\n'))).toContain(
      '--emiljs-font-size: 24px',
    );
  });
});

describe('emit modes', () => {
  test('the same DOM serves all three modes, differing only by data-mode', () => {
    const deck = parse('# One\n\n***\n\n# Two\n');
    const scroll = emit(deck, { mode: 'scroll' }).html;
    const deckMode = emit(deck, { mode: 'deck' }).html;
    const print = emit(deck, { mode: 'print' }).html;
    const strip = (h: string) => h.replace(/data-mode="[^"]*"/, 'data-mode');
    expect(strip(deckMode)).toBe(strip(scroll));
    expect(strip(print)).toBe(strip(scroll));
  });
});

describe('emit variant hook (the mechanism, not a vocabulary)', () => {
  const slide = (fm: string) => `# Plain\n\n***\n\n---\n${fm}\n---\n\n# Two\n`;

  test('a slide variant is emitted as a data-variant word list', () => {
    const html = render(slide('variant: [focus, wide]'));
    expect(html).toContain('data-variant="focus wide"');
  });

  test('a slide without a variant carries no data-variant attribute', () => {
    const html = render('# Plain\n');
    expect(html).not.toContain('data-variant');
  });

  test('a per-slide style override is emitted inline beside the variant hook', () => {
    const html = render(slide('variant: focus\nstyle:\n  bg: "#7c2d12"'));
    expect(html).toMatch(/data-variant="focus"[^>]*--emiljs-bg: #7c2d12/);
  });
});
