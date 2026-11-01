import { describe, expect, test } from 'vitest';
import { createEmbeddedHighlighter } from '../src/embedded.js';
import { SHIKI_CSS, shikiExtension } from '../src/index.js';
import { shikiSetting } from '../src/setting.js';

describe('shikiExtension', () => {
  test('is an apiVersion 1 extension named shiki, carrying the stylesheet', () => {
    const ext = shikiExtension(createEmbeddedHighlighter({ langs: ['js'] }));
    expect(ext.name).toBe('shiki');
    expect(ext.apiVersion).toBe(1);
    expect(ext.css).toBe(SHIKI_CSS);
    expect(ext.optionsSchema).toMatchObject({ type: 'object' });
  });

  test('its highlightCode hook is the highlighter, and an unknown language is undefined', () => {
    const shiki = createEmbeddedHighlighter({ langs: ['js'] });
    const ext = shikiExtension(shiki);
    const ctx = {
      options: {},
      mode: 'trusted' as const,
      frontmatter: {},
      warn: () => {},
    };
    const html = ext.build?.highlightCode?.('const x = 1;', 'js', ctx);
    expect(html).toBe(shiki.highlightCode('const x = 1;', 'js'));
    expect(html).toContain('class="shiki');
    expect(ext.build?.highlightCode?.('x', 'nosuchlang', ctx)).toBeUndefined();
  });
});

describe('shikiSetting', () => {
  test('no entry is the defaults', () => {
    expect(shikiSetting(undefined)).toEqual({ options: {} });
    expect(shikiSetting(['graphviz'])).toEqual({ options: {} });
  });

  test('a bare name configures nothing; an object carries enabled and options', () => {
    expect(shikiSetting(['shiki'])).toEqual({ options: {} });
    expect(
      shikiSetting([
        { name: 'shiki', enabled: true, options: { style: 'github-dark' } },
      ]),
    ).toEqual({ enabled: true, options: { style: 'github-dark' } });
    expect(shikiSetting([{ name: 'shiki', enabled: false }])).toEqual({
      enabled: false,
      options: {},
    });
  });

  test('the last shiki entry wins', () => {
    expect(
      shikiSetting([
        { name: 'shiki', enabled: false },
        { name: 'shiki', options: { style: 'github-dark' } },
      ]),
    ).toEqual({ enabled: undefined, options: { style: 'github-dark' } });
  });
});
