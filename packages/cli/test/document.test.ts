import { describe, expect, test } from 'vitest';
import { renderDocument } from '../src/document.js';

describe('renderDocument', () => {
  const fragment = '<div class="emiljs" data-mode="scroll"></div>';

  test('links a stylesheet and includes the runtime script', () => {
    const html = renderDocument({
      fragment,
      lang: 'en',
      title: 'My deck',
      css: { href: 'emiljs.css' },
      runtimeSrc: 'emiljs-runtime.js',
    });
    expect(html).toContain('<link rel="stylesheet" href="emiljs.css">');
    expect(html).toContain('<script src="emiljs-runtime.js"></script>');
    expect(html).toContain('class="emiljs"');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<title>My deck</title>');
  });

  test('inlines CSS and omits the runtime when not requested', () => {
    const html = renderDocument({
      fragment,
      lang: 'en',
      title: 't',
      css: { inline: '.slide{color:red}' },
    });
    expect(html).toContain('<style>\n.slide{color:red}\n</style>');
    expect(html).not.toContain('<script src=');
  });

  test('renders multiple stylesheets in cascade order', () => {
    const html = renderDocument({
      fragment,
      lang: 'en',
      title: 't',
      css: [{ href: 'emiljs.css' }, { inline: '.emiljs{--x:1}' }],
    });
    const base = html.indexOf('emiljs.css');
    const theme = html.indexOf('--x:1');
    expect(base).toBeGreaterThan(-1);
    expect(theme).toBeGreaterThan(base);
  });

  test('escapes the title', () => {
    const html = renderDocument({
      fragment,
      lang: 'en',
      title: '<x>',
      css: { inline: '' },
    });
    expect(html).toContain('<title>&lt;x&gt;</title>');
  });
});
