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
        const adapter: ExportPage = {
          setViewport: (v) => page.setViewport(v),
          screenshot: (o) =>
            page.screenshot({
              type: 'png',
              clip: o?.clip,
            }) as Promise<Uint8Array>,
          pdf: (o) =>
            page.pdf({
              printBackground: o?.printBackground ?? true,
              preferCSSPageSize: o?.preferCSSPageSize ?? true,
            }) as Promise<Uint8Array>,
          evaluate: <T>(f: () => T) => page.evaluate(f) as Promise<T>,
        };
        return await fn(adapter);
      } finally {
        await browser.close();
      }
    },
  };
}
