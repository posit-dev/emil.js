import { describe, expect, test } from 'vitest';
import { defineExtension, EXTENSION_API_VERSION } from '../src/index.js';

describe('defineExtension', () => {
  test('returns the very object it was given', () => {
    const extension = { name: 'x', apiVersion: EXTENSION_API_VERSION };
    expect(defineExtension(extension)).toBe(extension);
  });

  test('types the options a hook receives', () => {
    const extension = defineExtension<{ palette: string }>({
      name: 'charts',
      apiVersion: 1,
      build: {
        fences: { chart: (_code, ctx) => `<p>${ctx.options.palette}</p>` },
      },
    });
    const html = extension.build?.fences?.chart?.('', {
      options: { palette: 'muted' },
      mode: 'trusted',
      frontmatter: {},
      warn: () => {},
    });
    expect(html).toBe('<p>muted</p>');
  });

  test('this is API version 1', () => {
    expect(EXTENSION_API_VERSION).toBe(1);
  });
});
