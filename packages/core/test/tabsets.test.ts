import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/render.js';

const render = (src: string, sanitize = false) =>
  renderMarkdown(src, sanitize, null);

describe('tabsets (SPEC A40)', () => {
  test('each heading starts a panel that holds it and its content', () => {
    const html = render(
      '::: {.panel-tabset}\n## One\nFirst.\n## Two\nSecond.\n:::\n',
    );
    expect(html).toBe(
      [
        '<div class="panel-tabset" data-emiljs-anchor="b0">',
        '<div class="emiljs-tabpanel">',
        '<h2>One</h2>',
        '<p>First.</p>',
        '</div>',
        '<div class="emiljs-tabpanel">',
        '<h2>Two</h2>',
        '<p>Second.</p>',
        '</div>',
        '</div>',
        '',
      ].join('\n'),
    );
  });

  test('content before the first heading stays outside the panels', () => {
    const html = render('::: {.panel-tabset}\nIntro.\n## One\nBody.\n:::\n');
    expect(html).toMatch(
      /<p>Intro\.<\/p>\n<div class="emiljs-tabpanel">\n<h2>One<\/h2>/,
    );
  });

  test('only the first heading level splits; deeper headings are content', () => {
    const html = render(
      '::: {.panel-tabset}\n### A\n#### Sub\nx\n### B\ny\n:::\n',
    );
    expect(html.match(/emiljs-tabpanel/g)).toHaveLength(2);
    expect(html).toContain('<h4>Sub</h4>');
  });

  test('a tabset with no heading is an ordinary div', () => {
    const html = render('::: {.panel-tabset}\nJust text.\n:::\n');
    expect(html).not.toContain('emiljs-tabpanel');
    expect(html).toContain('class="panel-tabset"');
  });

  test('nested tabsets split independently', () => {
    const html = render(
      [
        ':::: {.panel-tabset}',
        '## Outer',
        '::: {.panel-tabset}',
        '### Inner A',
        'a',
        '### Inner B',
        'b',
        ':::',
        '## Other',
        'c',
        '::::',
        '',
      ].join('\n'),
    );
    expect(html.match(/<div class="emiljs-tabpanel">/g)).toHaveLength(4);
    expect(html.match(/<div class="panel-tabset"/g)).toHaveLength(2);
    expect(html.match(/<\/div>/g)).toHaveLength(6);
  });

  test('survives sanitizing', () => {
    const html = render('::: {.panel-tabset}\n## One\nBody.\n:::\n', true);
    expect(html).toContain('<div class="emiljs-tabpanel">');
  });
});
