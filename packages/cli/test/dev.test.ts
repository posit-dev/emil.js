import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from '@emiljs/core';
import { afterEach, describe, expect, test } from 'vitest';
import { createDevServer, renderDevDocument } from '../src/commands/dev.js';
import { loadHighlighter } from '../src/highlight.js';
import { baseCssPath } from '../src/paths.js';

// renderDevDocument/createDevServer resolve the bundled theme from
// @emiljs/themes's dist, which exists only after `pnpm -r build` (the gates
// CI job); skip pre-build, the same guard build.test.ts/theme.test.ts use.
const ready = existsSync(baseCssPath());

function scaffoldDeck(body: string): { input: string; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'emiljs-dev-'));
  writeFileSync(join(dir, 'deck.md'), body);
  return { input: join(dir, 'deck.md'), dir };
}

describe.skipIf(!ready)(
  'renderDevDocument (issue #270: theme: refs in dev mode)',
  () => {
    test('rewrites a theme:<ref> to a /theme-assets/ dev-server route rather than leaving the raw scheme in place', () => {
      const deck = parse(
        '---\ntitle: T\ntheme: default\n---\n\n![pic](theme:placeholder-photo.jpg)\n',
      );
      const html = renderDevDocument(deck, process.cwd());
      expect(html).toContain('src="/theme-assets/placeholder-photo.jpg"');
      expect(html).not.toContain('theme:placeholder-photo.jpg');
    });

    test('leaves a deck with no theme: refs unaffected', () => {
      const deck = parse('---\ntitle: T\n---\n\n# One\n');
      const html = renderDevDocument(deck, process.cwd());
      expect(html).not.toContain('/theme-assets/');
    });

    test('issue #227: a provider font is linked in the dev head', () => {
      const deck = parse(
        '---\ntitle: T\nfonts:\n  - family: Inter\n    provider: google\n---\n\n# One\n',
      );
      expect(renderDevDocument(deck, process.cwd())).toContain(
        'href="https://fonts.googleapis.com/css2?family=Inter:wght@400&amp;display=swap"',
      );
    });

    test('issue #227: fonts: emits @font-face into the dev theme style, routing a theme: src to the dev route', () => {
      const deck = parse(
        '---\ntitle: T\nfonts:\n  - family: A\n    src: fonts/a.woff2\n  - family: B\n    src: theme:b.woff2\n---\n\n# One\n',
      );
      const html = renderDevDocument(deck, process.cwd());
      expect(html).toContain('url("fonts/a.woff2") format("woff2")');
      expect(html).toContain('url("/theme-assets/b.woff2") format("woff2")');
    });

    test('shiki: a highlighter colors fenced code and ships its stylesheet', async () => {
      const source =
        '---\ntitle: T\nextensions:\n  - name: shiki\n    enabled: true\n---\n\n```js\nconst x = 1;\n```\n';
      const deck = parse(source);
      const highlighter = await loadHighlighter(
        deck.frontmatter,
        source,
        process.cwd(),
      );
      const html = renderDevDocument(deck, process.cwd(), highlighter);
      expect(html).toContain('class="shiki');
      expect(html).toContain('pre.shiki');
      expect(renderDevDocument(deck, process.cwd())).not.toContain(
        'class="shiki',
      );
    });

    test('the shiki style option picks the theme, and the default follows a dark theme', async () => {
      const fence = '\n\n```js\nconst x = 1;\n```\n';
      const render = async (frontmatter: string) => {
        const source = `---\n${frontmatter}\n---${fence}`;
        const deck = parse(source);
        const highlighter = await loadHighlighter(
          deck.frontmatter,
          source,
          process.cwd(),
        );
        return renderDevDocument(deck, process.cwd(), highlighter);
      };
      expect(await render('title: T')).toContain('shiki github-light');
      expect(
        await render(
          'extensions:\n  - name: shiki\n    options:\n      style: github-dark',
        ),
      ).toContain('shiki github-dark');
      expect(await render('theme: dark')).toContain('shiki github-dark');
      expect(
        await render('extensions:\n  - name: shiki\n    enabled: false'),
      ).not.toContain('class="shiki');
    });
  },
);

describe.skipIf(!ready)(
  'createDevServer (issue #270: theme: asset serving)',
  () => {
    let cleanup: (() => Promise<void>) | undefined;

    afterEach(async () => {
      await cleanup?.();
      cleanup = undefined;
    });

    test('serves a resolvable theme:<ref> at /theme-assets/<ref>, and the served page already points there', async () => {
      const { input } = scaffoldDeck(
        '---\ntitle: T\ntheme: default\n---\n\n![pic](theme:placeholder-photo.jpg)\n',
      );
      const server = await createDevServer(input, { port: 0 });
      await server.listen();
      cleanup = () => server.close();
      const base = server.resolvedUrls?.local[0];
      expect(base).toBeDefined();

      const page = await fetch(base!);
      expect(page.status).toBe(200);
      const pageHtml = await page.text();
      expect(pageHtml).toContain('src="/theme-assets/placeholder-photo.jpg"');

      const asset = await fetch(
        new URL('/theme-assets/placeholder-photo.jpg', base),
      );
      expect(asset.status).toBe(200);
      expect(asset.headers.get('content-type')).toBe('image/jpeg');
      const bytes = new Uint8Array(await asset.arrayBuffer());
      expect(bytes.length).toBeGreaterThan(0);
      // JPEG magic bytes.
      expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    });

    test('a theme:<ref> the active theme has no asset for 404s instead of serving something wrong', async () => {
      const { input } = scaffoldDeck(
        '---\ntitle: T\ntheme: default\n---\n\n![pic](theme:does-not-exist.jpg)\n',
      );
      const server = await createDevServer(input, { port: 0 });
      await server.listen();
      cleanup = () => server.close();
      const base = server.resolvedUrls?.local[0];

      const asset = await fetch(
        new URL('/theme-assets/does-not-exist.jpg', base!),
      );
      expect(asset.status).toBe(404);
    });
  },
);
