import { describe, expect, test } from 'vitest';
import { emit, parse } from '../src/index.js';
import { declarationValueProblem } from '../src/css-safety.js';

const slideDeck = (frontmatter: string) =>
  `---\n---\n\n---\n${frontmatter}---\n\n# Title\n`;
const docDeck = (frontmatter: string) => `---\n${frontmatter}---\n\n# Title\n`;

describe('declarationValueProblem', () => {
  test.each([
    'red',
    '#fff',
    'linear-gradient(red, blue)',
    'url(data:image/png;base64,AAAA)',
    'url("a;b.png")',
    '"Fira Sans", sans-serif',
    "'a;b'",
    '50%',
  ])('accepts %s', (value) => {
    expect(declarationValueProblem(value)).toBeNull();
  });

  test.each([
    'red; position: fixed',
    'red}',
    'red{',
    'url(a',
    'a)',
    '"open',
    "'a\nb'",
  ])('rejects %j', (value) => {
    expect(declarationValueProblem(value)).not.toBeNull();
  });
});

describe('inline style injection', () => {
  test('a style value cannot add declarations (slide)', () => {
    expect(() =>
      parse(slideDeck('style:\n  accent: "red; position: fixed"\n')),
    ).toThrow(/slide 1.*accent.*";"/);
  });

  test('a style value cannot add declarations (document)', () => {
    expect(() =>
      parse(docDeck('style:\n  accent: "red; position: fixed"\n')),
    ).toThrow(/document frontmatter.*accent/);
  });

  test('a style key must be a CSS ident', () => {
    expect(() => parse(slideDeck('style:\n  "a: b; c": 1\n'))).toThrow(
      /Invalid style key/,
    );
    expect(() => parse(slideDeck('style:\n  "1x": 1\n'))).toThrow(
      /Invalid style key/,
    );
  });

  test('background and background-size are checked', () => {
    expect(() =>
      parse(slideDeck('background: "red; position: fixed"\n')),
    ).toThrow(/background/);
    expect(() =>
      parse(slideDeck('background: red\nbackground-size: "1px; x: y"\n')),
    ).toThrow(/background-size/);
  });

  test('document defaults are checked', () => {
    expect(() =>
      parse(docDeck('defaults:\n  background: "red; position: fixed"\n')),
    ).toThrow(/background/);
  });

  test('a hand-built deck is rejected at emit time', () => {
    const deck = parse('# Title\n');
    deck.slides[0]!.config.style = { accent: 'red; position: fixed' };
    expect(() => emit(deck)).toThrow(/accent/);
  });

  test('legitimate values still emit, including a data URI with ";"', () => {
    const html = emit(
      parse(
        slideDeck(
          'background: "url(data:image/png;base64,AAAA)"\nstyle:\n  accent: "#c00"\n  heading-font-family: "\\"Fira Sans\\", sans-serif"\n',
        ),
      ),
    ).html;
    expect(html).toContain('--slide-bg: url(data:image/png;base64,AAAA)');
    expect(html).toContain('--emiljs-accent: #c00');
  });
});
