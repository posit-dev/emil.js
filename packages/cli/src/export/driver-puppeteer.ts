/**
 * The shipped `BrowserDriver`: launches a user-provided browser via
 * `puppeteer-core` (no bundled Chromium) and adapts its Page to `ExportPage`.
 * This is the only place `puppeteer-core` is imported, so the exporters stay
 * driver-agnostic (DESIGN 5.2, bring-your-own-browser).
 */
import { launch } from 'puppeteer-core';
import {
  resolveBrowserPath,
  type BrowserDriver,
  type ExportPage,
} from './browser.js';

export interface PuppeteerDriverOptions {
  /** Explicit browser executable path (else discovered / from env). */
  browserPath?: string;
}

/** A `BrowserDriver` backed by a locally-installed Chrome/Chromium/Edge. */
export function puppeteerDriver(
  options: PuppeteerDriverOptions = {},
): BrowserDriver {
  return {
    async withPage(url, fn) {
      const executablePath = resolveBrowserPath(options.browserPath);
      const browser = await launch({
        executablePath,
        headless: true,
        args: [
          '--no-sandbox',
          '--allow-file-access-from-files',
          '--force-color-profile=srgb',
        ],
      });
      try {
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle0' });
        // Capture only once web fonts have loaded, or a PDF/PNG/PPTX can
        // silently render in the fallback face (issue #227). A string so this
        // adapter needs no DOM lib types.
        await page.evaluate('document.fonts.ready.then(() => undefined)');
        const adapter: ExportPage = {
          setViewport: (v) => page.setViewport(v),
          // Puppeteer's clip is document-relative; ours is viewport-relative.
          screenshot: async (o) => {
            const clip = o?.clip;
            if (clip) {
              const [sx, sy] = await page.evaluate(() => [
                window.scrollX,
                window.scrollY,
              ]);
              clip.x += sx!;
              clip.y += sy!;
            }
            return (await page.screenshot({
              type: 'png',
              clip,
            })) as Uint8Array;
          },
          pdf: (o) =>
            page.pdf({
              printBackground: o?.printBackground ?? true,
              preferCSSPageSize: o?.preferCSSPageSize ?? true,
            }) as Promise<Uint8Array>,
          evaluate: <T, A>(f: (arg: A) => T, arg?: A) =>
            // The generic seam is narrower than puppeteer's evaluate typing;
            // cast at this adapter boundary.
            (page.evaluate as (fn: unknown, arg: unknown) => Promise<T>)(
              f,
              arg,
            ),
        };
        return await fn(adapter);
      } finally {
        await browser.close();
      }
    },
  };
}
