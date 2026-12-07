import { describe, expect, test } from 'vitest';

// The docs site links code samples to the generated references after Quarto
// renders (docs/scripts/lib/link-code-references.mjs). These fixtures are
// Quarto's real highlighter markup, so an upgrade that changes it fails here.

const { linkCodeReferences } = (await import(
  new URL('../../../docs/scripts/lib/link-code-references.mjs', import.meta.url)
    .href
)) as {
  linkCodeReferences: (html: string, refs: unknown) => string;
};

const refs = {
  cliIds: new Set([
    'build-out',
    'build-check',
    'dev-open',
    'global-json',
    'export-format',
  ]),
  choices: new Map([['export-format', new Set(['pdf', 'png', 'pptx'])]]),
  commands: new Set(['build', 'dev', 'export']),
  keys: {
    document: new Set(['title', 'lang', 'defaults']),
    slide: new Set(['variant', 'lang', 'footer']),
  },
  root: '../',
};
const link = (html: string): string => linkCodeReferences(html, refs);

const shell = (line: string): string =>
  `<div class="sourceCode" id="cb1"><pre class="sourceCode sh code-with-copy"><code class="sourceCode bash"><span id="cb1-1"><a href="#cb1-1" aria-hidden="true" tabindex="-1"></a>${line}</span></code></pre></div>`;

describe('commands and flags', () => {
  test('links the command and its flags in a highlighted shell block', () => {
    const html = shell(
      '<span class="ex">emiljs</span> build deck.md <span class="at">--out</span> public <span class="at">--json</span>',
    );
    const out = link(html);
    expect(out).toContain(
      '<a class="cmdlink" href="../reference/cli.html#build" title="emiljs build: CLI reference">build</a>',
    );
    expect(out).toContain(
      '<a class="flaglink" href="../reference/cli.html#build-out" title="--out: CLI reference">--out</a>',
    );
    // A flag that is global links to the global row.
    expect(out).toContain('href="../reference/cli.html#global-json"');
  });

  test('pairs a flag with the fixed value it takes, so hovering one lights the other', () => {
    const out = link(
      `<body>${shell(
        '<span class="ex">emiljs</span> export deck.md <span class="at">--format</span> <span class="dt">pdf</span> <span class="at">--out</span> pdf',
      )}</body>`,
    );
    expect(out).toContain('class="flaglink" data-pair="1"');
    expect(out).toContain('<span class="flagval" data-pair="1">pdf</span>');
    // Only the value right after the flag, and only one that is a listed choice.
    expect(out.match(/class="flagval"/g)).toHaveLength(1);
    expect(out).toContain('<script>');
    expect(
      link('<code>emiljs export deck.md --format html</code>'),
    ).not.toContain('flagval');
    expect(link('<code>emiljs build deck.md --out pdf</code>')).not.toContain(
      'flagval',
    );
  });

  test('links inline code', () => {
    const out = link('<p>Run <code>emiljs dev deck.md --open</code>.</p>');
    expect(out).toContain('#dev"');
    expect(out).toContain('#dev-open"');
  });

  test('does not link a flag the command does not have, or one with no row', () => {
    const out = link('<code>emiljs dev deck.md --out x --nope</code>');
    expect(out).toContain('#dev"');
    expect(out).not.toContain('flaglink');
  });

  test('does not link an unknown command or a flag before any command', () => {
    expect(link('<code>emiljs frobnicate --out x</code>')).not.toContain('<a ');
    expect(link('<code>--out build</code>')).not.toContain('<a ');
  });

  test('the command line ends at a newline', () => {
    const out = link('<pre>emiljs build deck.md\n--out public</pre>');
    expect(out).toContain('cmdlink');
    expect(out).not.toContain('flaglink');
  });

  test('leaves prose, existing links, scripts and data-no-link alone', () => {
    expect(link('<p>emiljs build --out x</p>')).not.toContain('<a ');
    expect(link('<a href="x"><code>emiljs build</code></a>')).toBe(
      '<a href="x"><code>emiljs build</code></a>',
    );
    expect(
      link('<script>var s = "<code>"; emiljs build</script>'),
    ).not.toContain('cmdlink');
    const optOut = '<code data-no-link>emiljs build --out x</code>';
    expect(link(optOut)).toBe(optOut);
    const inner =
      '<div data-no-link><pre><code>emiljs build</code></pre></div>';
    expect(link(inner)).toBe(inner);
  });

  test('uses the root prefix of the page', () => {
    const out = linkCodeReferences('<code>emiljs build</code>', {
      ...refs,
      root: '',
    });
    expect(out).toContain('href="reference/cli.html#build"');
  });
});

const yaml = (lines: string[]): string =>
  `<div class="sourceCode" id="cb2"><pre class="sourceCode yaml code-with-copy"><code class="sourceCode yaml">${lines
    .map(
      (l, i) =>
        `<span id="cb2-${i + 1}"><a href="#cb2-${i + 1}" aria-hidden="true" tabindex="-1"></a>${l}</span>`,
    )
    .join('\n')}</code></pre></div>`;
const key = (k: string, rest = ''): string =>
  `<span class="fu">${k}</span><span class="kw">:</span><span class="at"> ${rest}</span>`;

describe('frontmatter keys', () => {
  test('links a key in a YAML block to its row', () => {
    const out = link(
      yaml([
        '<span class="pp">---</span>',
        key('title', 'My deck'),
        key('nope', 'x'),
      ]),
    );
    expect(out).toContain(
      '<span class="fu"><a class="keylink" href="../reference/frontmatter.html#document-title" title="title: frontmatter reference">title</a></span>',
    );
    expect(out).not.toContain('#document-nope');
    expect(out).not.toContain('>nope</a>');
  });

  test('a key at both levels follows the sample: document before ***, slide after', () => {
    const out = link(
      yaml([
        key('lang', 'en'),
        '<span class="at">***</span>',
        key('lang', 'da'),
      ]),
    );
    expect(out).toContain('#document-lang"');
    expect(out).toContain('#slide-lang"');
  });

  test('a key that only exists on a slide links to the slide row', () => {
    expect(link(yaml([key('variant', 'title')]))).toContain('#slide-variant"');
  });

  test('links the c-k spans of a hand-written sample', () => {
    const out = link(
      '<pre><span class="c-k">title</span>: x\n<span class="c-m">***</span>\n<span class="c-k">variant</span>: y</pre>',
    );
    expect(out).toContain('#document-title"');
    expect(out).toContain('#slide-variant"');
  });

  test('does not treat a span in a non-YAML block as a key', () => {
    const html =
      '<pre class="sourceCode sh"><code class="sourceCode bash"><span class="fu">title</span></code></pre>';
    expect(link(html)).toBe(html);
  });
});
