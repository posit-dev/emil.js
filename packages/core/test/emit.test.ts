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

  test('a malformed position is rejected by the schema', () => {
    expect(() => render(deck('background-position: center\n'))).toThrow();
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
