import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/index.js';

/** Raw HTML through the untrusted path, via an `{=html}` fence. */
const clean = (html: string): string =>
  renderMarkdown('```{=html}\n' + html + '\n```\n', true);

const DIAGRAM =
  '<figure class="ext-graphviz-figure" role="img" aria-label="A graph">' +
  '<svg width="62pt" height="44pt" viewBox="0.00 0.00 62.00 44.00" xmlns="http://www.w3.org/2000/svg" xml:space="preserve">' +
  '<g class="graph" transform="scale(1 1) rotate(0) translate(4 40)"><title>G</title>' +
  '<g class="node"><title>a</title><polygon fill="none" stroke="currentColor" points="0,0 54,0 54,-36 0,-36 0,0"/>' +
  '<text text-anchor="middle" x="27" y="-14" font-family="Times,serif" font-size="14.00">a</text></g>' +
  '<g class="edge"><path fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5,2" d="M0 0L1 1"/></g>' +
  '</g></svg></figure>';

describe('the SVG subset that survives --sanitize', () => {
  test('a diagram of inert shapes and text is kept, with its text alternative', () => {
    const out = clean(DIAGRAM);
    expect(out).toContain('<figure class="ext-graphviz-figure"');
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="A graph"');
    for (const tag of ['svg', 'g', 'title', 'polygon', 'path', 'text']) {
      expect(out).toContain(`<${tag}`);
    }
    expect(out).toContain('viewbox="0.00 0.00 62.00 44.00"');
    expect(out).toContain('xml:space="preserve"');
    expect(out).toContain('stroke="currentColor"');
    expect(out).toContain('font-size="14.00"');
  });

  test.each([
    ['an event handler', '<svg onload="alert(1)"><g/></svg>', /onload|alert/],
    [
      'a script element',
      '<svg><script>alert(1)</script></svg>',
      /<script|alert/,
    ],
    [
      'a javascript: link',
      '<svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg>',
      /javascript|href/,
    ],
    [
      // The sandboxed https iframe is already allowed in HTML (a pre-existing, deliberate policy); foreignObject itself is not.
      'a foreignObject',
      '<svg><foreignObject><iframe src="https://evil"></iframe></foreignObject></svg>',
      /foreignobject/i,
    ],
    [
      'a use of a data: URL',
      '<svg><use href="data:image/svg+xml;base64,AAAA#x"/></svg>',
      /<use|data:/,
    ],
    [
      'an external image',
      '<svg><image href="https://evil/x.png"/></svg>',
      /<image|evil/,
    ],
    [
      'a style element',
      '<svg><style>@import url(https://evil)</style></svg>',
      /<style|evil/,
    ],
    [
      'an animate that targets href',
      '<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>',
      /<animate|javascript/,
    ],
    [
      'a set that targets a handler',
      '<svg><set attributeName="onmouseover" to="alert(1)"/></svg>',
      /<set\b|alert/,
    ],
    [
      'a handler and a fetching style on a path',
      '<svg><path d="M0 0" onmouseover="alert(1)" style="fill:url(https://evil)"/></svg>',
      /onmouseover|evil|style=/,
    ],
    [
      'a url() paint on an allowed attribute',
      '<svg><text fill="url(https://evil#x)">t</text></svg>',
      /url\(|evil/,
    ],
    [
      'a data: value on an allowed attribute',
      '<svg><rect fill="data:text/html,x"/></svg>',
      /data:/,
    ],
  ])('drops %s', (_name, html, forbidden) => {
    expect(clean(html)).not.toMatch(forbidden);
  });

  test('a url() value is dropped but the element and its other attributes stay', () => {
    const out = clean(
      '<svg><text fill="url(https://evil#x)" x="3">t</text></svg>',
    );
    expect(out).toContain('<text x="3">t</text>');
  });
});
