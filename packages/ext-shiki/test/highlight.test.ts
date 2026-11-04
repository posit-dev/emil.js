import { describe, expect, test } from 'vitest';
import {
  createShikiHighlighter,
  fenceLanguages,
  SHIKI_CSS,
} from '../src/index.js';

describe('fenceLanguages', () => {
  test('collects the info-string languages of fenced blocks', () => {
    const md = [
      '```js',
      'x',
      '```',
      '',
      '~~~ Python {.numbered}',
      'y',
      '~~~',
      '',
      '```',
      'no lang',
      '```',
      '',
      '```{=html}',
      '<b>',
      '```',
    ].join('\n');
    expect(fenceLanguages(md)).toEqual(['js', 'python']);
  });
});

describe('createShikiHighlighter', () => {
  test('by default renders both palettes as variables, so a block follows the slide', async () => {
    const { highlightCode } = await createShikiHighlighter({ langs: ['js'] });
    const html = highlightCode('const x = 1;', 'js');
    expect(html).toContain(
      '<pre class="shiki shiki-themes github-light github-dark"',
    );
    expect(html).toContain('--shiki-light-bg:#fff;--shiki-dark-bg:#24292e');
    expect(html).toContain('<span style="--shiki-light:#');
    // No inline `color:`, so the slide's color-scheme decides, not the markup.
    expect(html).not.toMatch(/[^-]color:#/);
    expect(html).toContain('const');
  });

  test('`themes` picks the light and dark pair, either side optional', async () => {
    const both = await createShikiHighlighter({
      themes: { light: 'vitesse-light', dark: 'vitesse-dark' },
      langs: ['js'],
    });
    expect(both.highlightCode('1', 'js')).toContain(
      'shiki-themes vitesse-light vitesse-dark',
    );
    const darkOnly = await createShikiHighlighter({
      themes: { dark: 'nord' },
      langs: ['js'],
    });
    expect(darkOnly.highlightCode('1', 'js')).toContain(
      'shiki-themes github-light nord',
    );
  });

  test('`themes` wins over a single `theme`', async () => {
    const { highlightCode } = await createShikiHighlighter({
      theme: 'github-dark',
      themes: { light: 'vitesse-light' },
      langs: ['js'],
    });
    expect(highlightCode('1', 'js')).toContain(
      'shiki-themes vitesse-light github-dark',
    );
  });

  test('a single `theme` keeps one inline theme on every slide', async () => {
    const { highlightCode } = await createShikiHighlighter({
      theme: 'github-light',
      langs: ['js'],
    });
    const html = highlightCode('const x = 1;', 'js');
    expect(html).toContain('<pre class="shiki github-light"');
    expect(html).toContain('<span style="color:');
    expect(html).not.toContain('--shiki-');
  });

  test('resolves aliases and ignores info-string extras', async () => {
    const { highlightCode } = await createShikiHighlighter({ langs: ['ts'] });
    expect(highlightCode('let a: number', 'TypeScript extra')).toContain(
      'shiki',
    );
    expect(highlightCode('let a: number', 'ts extra')).toContain('shiki');
  });

  test('unloaded, unknown or empty languages fall back (undefined)', async () => {
    const { highlightCode } = await createShikiHighlighter({
      langs: ['js', 'not-a-language'],
    });
    expect(highlightCode('x', 'python')).toBeUndefined();
    expect(highlightCode('x', 'not-a-language')).toBeUndefined();
    expect(highlightCode('x', '')).toBeUndefined();
  });

  test('honors a custom theme and rejects an unknown one', async () => {
    const { highlightCode } = await createShikiHighlighter({
      theme: 'github-dark',
      langs: ['js'],
    });
    expect(highlightCode('1', 'js')).toContain('github-dark');
    await expect(createShikiHighlighter({ theme: 'nope' })).rejects.toThrow(
      /`style`: "nope" is not a Shiki theme/,
    );
    await expect(
      createShikiHighlighter({ themes: { dark: 'nope' } }),
    ).rejects.toThrow(/`themes.dark`: "nope" is not a Shiki theme/);
  });

  test('a theme the deck brings can fill either side', async () => {
    const custom = {
      name: 'my-dark',
      type: 'dark',
      colors: {},
      tokenColors: [],
    };
    const { highlightCode } = await createShikiHighlighter({
      customThemes: { dark: custom },
      langs: ['js'],
    });
    expect(highlightCode('1', 'js')).toContain(
      'shiki-themes github-light my-dark',
    );
  });

  test('reports deck languages it cannot highlight', async () => {
    const h = await createShikiHighlighter({
      langs: ['js', 'nosuchlang', 'text'],
    });
    expect(h.unavailable).toEqual(['nosuchlang']);
  });

  test('ships its stylesheet', async () => {
    const { css } = await createShikiHighlighter();
    expect(css).toBe(SHIKI_CSS);
    // a visible box on any slide, with no second background over Shiki's own
    expect(css).toMatch(/pre\.shiki \{\s*border: 1px solid/);
    expect(css).toMatch(/pre\.shiki code \{\s*background: none/);
  });

  test('the stylesheet picks a palette by color-scheme and survives a stripped <pre> style', async () => {
    const { css } = await createShikiHighlighter();
    // light-dark() follows the element's inherited color-scheme.
    expect(css).toMatch(/light-dark\(\s*var\(--shiki-light, currentColor\)/);
    // The sanitizer strips the <pre>'s own style, so each variable falls back.
    expect(css).toContain('var(--shiki-light-bg, var(--emiljs-code-bg))');
  });
});
