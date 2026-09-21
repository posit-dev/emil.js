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

describe('emit positions (SPEC A13)', () => {
  test('emits the marker + custom properties on the named anchor', () => {
    const html = render(
      `---\ndefaults:\n  positions:\n    b0:\n      x: 10\n      w: 40\n---\n\n# Title\n`,
    );
    expect(html).toContain(
      '<h1 data-emiljs-anchor="b0" data-emiljs-positioned="true" style="--emiljs-pos-x: 10%; --emiljs-pos-w: 40%">Title</h1>',
    );
  });

  test('a deck with no positions key is unaffected', () => {
    const html = render('# Title\n');
    expect(html).not.toContain('data-emiljs-positioned');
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
