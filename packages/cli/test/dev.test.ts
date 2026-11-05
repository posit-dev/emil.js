import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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

    test('the shiki style option pins one theme, and the default renders both palettes', async () => {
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
      const both = 'shiki shiki-themes github-light github-dark';
      expect(await render('title: T')).toContain(both);
      expect(
        await render(
          'extensions:\n  - name: shiki\n    options:\n      style: github-dark',
        ),
      ).toContain('class="shiki github-dark"');
      // A dark deck theme no longer changes the markup; its color-scheme does.
      expect(await render('theme: dark')).toContain(both);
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

// Issue #553: the theme-writing loop is edit the theme file, see the deck change.
// A `theme:` file is not in Vite's module graph, so nothing used to tell the page.
describe.skipIf(!ready)('createDevServer: editing a theme file', () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  type Sent = {
    type: string;
    event?: string;
    data?: { themeCss?: string; fragment?: string };
  };

  /** Start the server and record every message it pushes to the page. */
  async function start(input: string) {
    const server = await createDevServer(input, { port: 0 });
    const sent: Sent[] = [];
    const send = server.ws.send.bind(server.ws) as (p: unknown) => void;
    (server.ws as { send: unknown }).send = (payload: Sent) => {
      sent.push(payload);
      send(payload);
    };
    await server.listen();
    cleanup = () => server.close();
    return { base: server.resolvedUrls!.local[0]!, sent };
  }

  async function until(check: () => boolean, ms = 8000): Promise<void> {
    const end = Date.now() + ms;
    while (!check()) {
      if (Date.now() > end) throw new Error('timed out waiting for the update');
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  // A theme-only update carries the new CSS and no slide fragment, so the page
  // keeps the deck (and where it is) as it is. A change to the deck file itself
  // sends a fragment too, which is a different update.
  const themeUpdates = (sent: Sent[]) =>
    sent.filter(
      (m) =>
        m.type === 'custom' &&
        m.event === 'emiljs:update' &&
        m.data?.fragment === undefined,
    );

  test('an edit to a local theme file pushes the new theme CSS to the page', async () => {
    const { input, dir } = scaffoldDeck(
      '---\ntitle: T\ntheme: ./brand.css\n---\n\n# One\n',
    );
    writeFileSync(
      join(dir, 'brand.css'),
      '.emiljs { --emiljs-accent: red; }\n',
    );
    const { base, sent } = await start(input);
    expect(await (await fetch(base)).text()).toContain('--emiljs-accent: red;');

    writeFileSync(
      join(dir, 'brand.css'),
      '.emiljs { --emiljs-accent: blue; }\n',
    );
    await until(() =>
      themeUpdates(sent).some((m) =>
        m.data?.themeCss?.includes('--emiljs-accent: blue;'),
      ),
    );
    // The next page load serves the new CSS too.
    expect(await (await fetch(base)).text()).toContain(
      '--emiljs-accent: blue;',
    );
  }, 20000);

  test('a theme file outside the deck folder is watched too', async () => {
    // A shared theme in a folder of its own, so it is not under the deck's folder
    // (Vite's watched root) and has to be watched on purpose.
    const shared = join(
      mkdtempSync(join(tmpdir(), 'emiljs-shared-theme-')),
      'shared.css',
    );
    writeFileSync(shared, '.emiljs { --emiljs-accent: red; }\n');
    const { input } = scaffoldDeck(
      `---\ntitle: T\ntheme: ${shared}\n---\n\n# One\n`,
    );
    const { sent } = await start(input);

    writeFileSync(shared, '.emiljs { --emiljs-accent: green; }\n');
    await until(() =>
      themeUpdates(sent).some((m) =>
        m.data?.themeCss?.includes('--emiljs-accent: green;'),
      ),
    );
  }, 20000);

  test('an edit to a bundled theme or an unrelated file pushes nothing', async () => {
    const { input, dir } = scaffoldDeck(
      '---\ntitle: T\ntheme: dark\n---\n\n# One\n',
    );
    const { sent } = await start(input);
    writeFileSync(join(dir, 'notes.css'), '.x { color: red; }\n');
    await new Promise((r) => setTimeout(r, 1000));
    expect(themeUpdates(sent)).toEqual([]);
  }, 20000);
});

describe.skipIf(!ready)('createDevServer: editing an extension', () => {
  let cleanup: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await cleanup?.();
    cleanup = undefined;
  });

  /** A deck whose `shout` fence is rendered by a folder extension that imports a helper. */
  function scaffoldExtension() {
    const { input, dir } = scaffoldDeck(
      '---\ntitle: T\nextensions:\n  - ./ext\n---\n\n```shout\nhi\n```\n',
    );
    mkdirSync(join(dir, 'ext'));
    writeFileSync(join(dir, 'ext', 'word.js'), "export const word = 'one';\n");
    writeFileSync(
      join(dir, 'ext', 'index.js'),
      "import { word } from './word.js';\nexport default { name: 'shout', apiVersion: 1, build: { fences: { shout: () => `<p data-ext-shout>${word}</p>` } } };\n",
    );
    writeFileSync(join(dir, 'ext', 'style.css'), '.shout { color: red; }\n');
    return { input, dir };
  }

  /** Start the server and record every message it pushes to the page. */
  async function start(input: string) {
    const server = await createDevServer(input, { port: 0 });
    const sent: Array<{ type: string }> = [];
    const send = server.ws.send.bind(server.ws) as (p: unknown) => void;
    (server.ws as { send: unknown }).send = (payload: { type: string }) => {
      sent.push(payload);
      send(payload);
    };
    await server.listen();
    cleanup = () => server.close();
    return { base: server.resolvedUrls!.local[0]!, sent };
  }

  async function until(check: () => boolean, ms = 8000): Promise<void> {
    const end = Date.now() + ms;
    while (!check()) {
      if (Date.now() > end) throw new Error('timed out waiting for the reload');
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  test('an edit to a module the extension imports reloads the page with the new output', async () => {
    const { input, dir } = scaffoldExtension();
    const { base, sent } = await start(input);
    expect(await (await fetch(base)).text()).toContain('>one</p>');

    writeFileSync(join(dir, 'ext', 'word.js'), "export const word = 'two';\n");
    await until(() => sent.some((m) => m.type === 'full-reload'));
    expect(await (await fetch(base)).text()).toContain('>two</p>');
  }, 20000);

  test('an edit to the extension stylesheet reloads the page with the new css', async () => {
    const { input, dir } = scaffoldExtension();
    const { base, sent } = await start(input);
    expect(await (await fetch(base)).text()).toContain(
      '.shout { color: red; }',
    );

    writeFileSync(join(dir, 'ext', 'style.css'), '.shout { color: blue; }\n');
    await until(() => sent.some((m) => m.type === 'full-reload'));
    expect(await (await fetch(base)).text()).toContain(
      '.shout { color: blue; }',
    );
  }, 20000);

  test('a broken edit is reported and keeps the last good page, and the next fix reloads', async () => {
    const { input, dir } = scaffoldExtension();
    const { base, sent } = await start(input);
    await fetch(base);

    writeFileSync(join(dir, 'ext', 'word.js'), 'export const word = ;\n');
    // Wait for the failed load to be reported, with no reload sent.
    await new Promise((r) => setTimeout(r, 1500));
    expect(sent.some((m) => m.type === 'full-reload')).toBe(false);

    writeFileSync(
      join(dir, 'ext', 'word.js'),
      "export const word = 'fixed';\n",
    );
    await until(() => sent.some((m) => m.type === 'full-reload'));
    expect(await (await fetch(base)).text()).toContain('>fixed</p>');
  }, 20000);
});
