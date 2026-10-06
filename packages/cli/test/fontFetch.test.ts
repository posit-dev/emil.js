import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parse } from '@emiljs/core';
import { describe, expect, test, vi } from 'vitest';
import { build } from '../src/commands/build.js';
import {
  FETCHED_FONT_DIR,
  fetchProviderFonts,
  inlineFetchedFonts,
} from '../src/export/fontFetch.js';
import { baseCssPath, runtimeBundlePath } from '../src/paths.js';

const CSS_URL =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400&display=swap';
const FONT_URL = 'https://fonts.gstatic.com/s/inter/v1/latin.woff2';
const SHEET = `/* latin */\n@font-face {\n  font-family: 'Inter';\n  font-weight: 400;\n  src: url(${FONT_URL}) format('woff2');\n  unicode-range: U+0000-00FF;\n}\n`;

/** A fake `fetch` serving the stylesheet and font, recording each call. */
function fakeFetch(overrides: Record<string, Response> = {}) {
  const calls: { url: string; ua?: string }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = init?.headers as Record<string, string> | undefined;
    calls.push({ url, ua: headers?.['User-Agent'] });
    if (overrides[url]) return overrides[url];
    if (url === CSS_URL) return new Response(SHEET);
    if (url === FONT_URL) return new Response(new Uint8Array([1, 2, 3, 4]));
    return new Response('nope', { status: 404, statusText: 'Not Found' });
  }) as typeof fetch;
  return { fn, calls };
}

const deckWith = (fonts: string) =>
  parse(`---\ntitle: T\nfonts:\n${fonts}\n---\n\n# One\n`);
const inter = '  - family: Inter\n    provider: google';
const cacheDir = () => mkdtempSync(join(tmpdir(), 'emiljs-fontcache-'));

describe('fetchProviderFonts', () => {
  test('downloads the stylesheet and its fonts, rewriting urls to local files', async () => {
    const { fn, calls } = fakeFetch();
    const res = await fetchProviderFonts(deckWith(inter), {
      fetch: fn,
      cacheDir: cacheDir(),
    });
    expect(res.ok).toEqual([CSS_URL]);
    expect(res.failed).toEqual([]);
    expect(res.css).toContain(`${FETCHED_FONT_DIR}/`);
    expect(res.css).not.toContain('fonts.gstatic.com');
    expect(res.css).toContain('unicode-range: U+0000-00FF;');
    expect([...res.files.values()][0]).toEqual(new Uint8Array([1, 2, 3, 4]));
    // The stylesheet is requested with a browser UA so Google serves woff2.
    expect(calls[0]?.ua).toMatch(/Chrome/);
  });

  test('a second run is served from the cache with no network', async () => {
    const dir = cacheDir();
    await fetchProviderFonts(deckWith(inter), {
      fetch: fakeFetch().fn,
      cacheDir: dir,
    });
    const again = fakeFetch();
    const res = await fetchProviderFonts(deckWith(inter), {
      fetch: again.fn,
      cacheDir: dir,
    });
    expect(again.calls).toEqual([]);
    expect(res.ok).toEqual([CSS_URL]);
  });

  test('a failed download is reported and left out, not thrown', async () => {
    const { fn } = fakeFetch({
      [FONT_URL]: new Response('x', { status: 500, statusText: 'Boom' }),
    });
    const res = await fetchProviderFonts(deckWith(inter), {
      fetch: fn,
      cacheDir: cacheDir(),
    });
    expect(res.ok).toEqual([]);
    expect(res.css).toBe('');
    expect(res.failed).toEqual([{ url: CSS_URL, reason: '500 Boom' }]);
  });

  test('a network error is reported as a failure', async () => {
    const res = await fetchProviderFonts(deckWith(inter), {
      fetch: (async () => {
        throw new Error('offline');
      }) as typeof fetch,
      cacheDir: cacheDir(),
    });
    expect(res.failed[0]?.reason).toBe('offline');
  });

  test('ignores file fonts and a deck with no provider fonts', async () => {
    const { fn, calls } = fakeFetch();
    const res = await fetchProviderFonts(
      deckWith('  - family: L\n    src: a.woff2'),
      { fetch: fn, cacheDir: cacheDir() },
    );
    expect(calls).toEqual([]);
    expect(res.css).toBe('');
  });
});

describe('inlineFetchedFonts', () => {
  const fonts = {
    css: '',
    ok: [],
    failed: [],
    files: new Map([[`${FETCHED_FONT_DIR}/a.woff2`, new Uint8Array(10)]]),
  };
  const css = `src: url(${FETCHED_FONT_DIR}/a.woff2);`;

  test('inlines a file under the limit as a data URI', () => {
    const out = mkdtempSync(join(tmpdir(), 'emiljs-fonts-out-'));
    const res = inlineFetchedFonts(css, fonts, 100, out);
    expect(res.css).toContain('url(data:font/woff2;base64,');
    expect(res.external).toEqual([]);
    expect(readdirSync(out)).toEqual([]);
  });

  test('writes a file over the limit to the output and reports it external', () => {
    const out = mkdtempSync(join(tmpdir(), 'emiljs-fonts-out-'));
    const res = inlineFetchedFonts(css, fonts, 5, out);
    expect(res.css).toBe(css);
    expect(res.external).toHaveLength(1);
    expect(existsSync(join(out, FETCHED_FONT_DIR, 'a.woff2'))).toBe(true);
  });
});

const ready = existsSync(baseCssPath()) && existsSync(runtimeBundlePath());

describe.skipIf(!ready)('build with provider fonts (issue #227)', () => {
  function scaffold(): { input: string; out: string } {
    const dir = mkdtempSync(join(tmpdir(), 'emiljs-build-'));
    const input = join(dir, 'deck.md');
    writeFileSync(input, `---\ntitle: T\nfonts:\n${inter}\n---\n\n# One\n`);
    return { input, out: join(dir, 'dist') };
  }

  test('without a download, links the provider and warns when self-contained', () => {
    const { input, out } = scaffold();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const html = readFileSync(
        build(input, { out, selfContained: true }),
        'utf8',
      );
      expect(html).toContain(
        '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400&amp;display=swap">',
      );
      expect(
        warn.mock.calls.some(([m]) => String(m).includes('--fetch-fonts')),
      ).toBe(true);
    } finally {
      warn.mockRestore();
    }
  });

  test('downloaded fonts replace the link: linked build ships the files', async () => {
    const { input, out } = scaffold();
    const fetchedFonts = await fetchProviderFonts(
      parse(readFileSync(input, 'utf8')),
      { fetch: fakeFetch().fn, cacheDir: cacheDir() },
    );
    const html = readFileSync(build(input, { out, fetchedFonts }), 'utf8');
    expect(html).not.toContain('fonts.googleapis.com');
    expect(readFileSync(join(out, 'theme.css'), 'utf8')).toContain(
      `${FETCHED_FONT_DIR}/`,
    );
    expect(readdirSync(join(out, FETCHED_FONT_DIR))).toHaveLength(1);
  });

  test('downloaded fonts are inlined into a self-contained build with no warning', async () => {
    const { input, out } = scaffold();
    const fetchedFonts = await fetchProviderFonts(
      parse(readFileSync(input, 'utf8')),
      { fetch: fakeFetch().fn, cacheDir: cacheDir() },
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const html = readFileSync(
        build(input, { out, selfContained: true, fetchedFonts }),
        'utf8',
      );
      expect(html).toContain('url(data:font/woff2;base64,');
      expect(html).not.toContain('fonts.googleapis.com');
      expect(existsSync(join(out, FETCHED_FONT_DIR))).toBe(false);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  test('a font that failed to download keeps its remote link and warns', async () => {
    const { input, out } = scaffold();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const fetchedFonts = await fetchProviderFonts(
        parse(readFileSync(input, 'utf8')),
        {
          fetch: (async () => {
            throw new Error('offline');
          }) as typeof fetch,
          cacheDir: cacheDir(),
        },
      );
      const html = readFileSync(build(input, { out, fetchedFonts }), 'utf8');
      expect(html).toContain('fonts.googleapis.com');
      expect(warn.mock.calls.some(([m]) => String(m).includes('offline'))).toBe(
        true,
      );
    } finally {
      warn.mockRestore();
    }
  });
});
