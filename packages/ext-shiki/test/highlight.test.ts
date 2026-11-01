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
  test('highlights a loaded language into a sync <pre class="shiki">', async () => {
    const { highlightCode } = await createShikiHighlighter({ langs: ['js'] });
    const html = highlightCode('const x = 1;', 'js');
    expect(html).toContain('<pre class="shiki github-light"');
    expect(html).toContain('<span style="color:');
    expect(html).toContain('const');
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
      /not a Shiki theme/,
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
});
