import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/render.js';

const render = (src: string, sanitize = false, defaults = {}) =>
  renderMarkdown(src, sanitize, null, undefined, defaults);

describe('callouts (SPEC A39)', () => {
  test('a callout without a title gets the type name', () => {
    const html = render('::: {.callout-tip}\nBody.\n:::\n');
    expect(html).toContain('<div class="callout-title">Tip</div>');
  });

  test('a first-child heading becomes the title and leaves the body', () => {
    const html = render('::: {.callout-note}\n## My title\nBody.\n:::\n');
    expect(html).toContain('<div class="callout-title">My title</div>');
    expect(html).not.toContain('<h2');
  });

  test('the title attribute wins and is consumed', () => {
    const html = render(
      '::: {.callout-note title="From *attr*"}\n## Heading stays\nBody.\n:::\n',
    );
    expect(html).toContain(
      '<div class="callout-title">From <em>attr</em></div>',
    );
    expect(html).toContain('<h2');
    expect(html).not.toContain('title="');
  });

  test('collapse makes a details/summary, open when "false"', () => {
    const closed = render('::: {.callout-note collapse="true"}\nB\n:::\n');
    expect(closed).toContain('<details class="callout-note"');
    expect(closed).toContain('<summary class="callout-title">Note</summary>');
    expect(closed).not.toContain(' open');
    expect(closed).toContain('</details>');
    const open = render('::: {.callout-note collapse="false"}\nB\n:::\n');
    expect(open).toMatch(/<details [^>]*open/);
  });

  test('appearance and icon are emitted only when not the default', () => {
    expect(render('::: {.callout-note}\nB\n:::\n')).not.toContain(
      'data-callout',
    );
    const html = render(
      '::: {.callout-note appearance="simple" icon=false}\nB\n:::\n',
    );
    expect(html).toContain('data-callout-appearance="simple"');
    expect(html).toContain('data-callout-icon="false"');
  });

  test('deck defaults apply and a callout attribute wins', () => {
    const defaults = { appearance: 'simple' as const, icon: false };
    const html = render('::: {.callout-note}\nB\n:::\n', false, defaults);
    expect(html).toContain('data-callout-appearance="simple"');
    expect(html).toContain('data-callout-icon="false"');
    const own = render(
      '::: {.callout-note appearance="default" icon="true"}\nB\n:::\n',
      false,
      defaults,
    );
    expect(own).not.toContain('data-callout');
  });

  test('a minimal callout has no title unless it gives one', () => {
    const bare = render('::: {.callout-note appearance="minimal"}\nB\n:::\n');
    expect(bare).not.toContain('callout-title');
    const titled = render(
      '::: {.callout-note appearance="minimal" title="T"}\nB\n:::\n',
    );
    expect(titled).toContain('<div class="callout-title">T</div>');
  });

  test('invalid values are rejected', () => {
    expect(() => render('::: {.callout-note collapse="x"}\nB\n:::\n')).toThrow(
      /collapse/,
    );
    expect(() =>
      render('::: {.callout-note appearance="fancy"}\nB\n:::\n'),
    ).toThrow(/appearance/);
    expect(() => render('::: {.callout-note icon="no"}\nB\n:::\n')).toThrow(
      /icon/,
    );
  });

  test('nested callouts each get their own title', () => {
    const html = render(
      ':::: {.callout-note}\nOuter\n\n::: {.callout-warning}\nInner\n:::\n::::\n',
    );
    expect(html).toContain('<div class="callout-title">Note</div>');
    expect(html).toContain('<div class="callout-title">Warning</div>');
  });

  test('survives the sanitizer', () => {
    const html = render(
      '::: {.callout-note collapse="false" appearance="simple" icon=false}\nB\n:::\n',
      true,
    );
    expect(html).toMatch(/<details [^>]*open/);
    expect(html).toContain('<summary class="callout-title">');
    expect(html).toContain('data-callout-appearance="simple"');
    expect(html).toContain('data-callout-icon="false"');
  });

  test('other divs are untouched', () => {
    expect(render('::: {.aside title="x"}\nB\n:::\n')).toContain('title="x"');
  });
});
