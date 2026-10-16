/**
 * A Playwright-backed `BrowserDriver` for tests only. The shipped CLI drives a
 * user browser via `puppeteer-core`; the export gates inject this so they run
 * on the Chromium `playwright` already installs in CI — keeping Playwright out
 * of the published package (plan Phase 2, decision 3).
 */
import type { BrowserDriver, ExportPage } from '../../src/export/browser.js';

/** Build a Playwright driver, or return null when Playwright/Chromium is absent. */
export async function tryPlaywrightDriver(): Promise<BrowserDriver | null> {
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    return null;
  }
  return {
    async withPage(url, fn) {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle' });
        let dsf = 1;
        let cdp: Awaited<
          ReturnType<ReturnType<typeof page.context>['newCDPSession']>
        > | null = null;
        const adapter: ExportPage = {
          // Playwright fixes the device pixel ratio per context, so (like
          // puppeteer's `setViewport`) apply it via CDP metrics emulation.
          setViewport: async (v) => {
            await page.setViewportSize({ width: v.width, height: v.height });
            dsf = v.deviceScaleFactor ?? 1;
            if (dsf !== 1) {
              cdp ??= await page.context().newCDPSession(page);
              await cdp.send('Emulation.setDeviceMetricsOverride', {
                width: v.width,
                height: v.height,
                deviceScaleFactor: dsf,
                mobile: false,
              });
            }
          },
          // Playwright's screenshot resets the emulated ratio, so capture
          // through CDP whenever a non-default ratio is in effect.
          screenshot: async (o) => {
            if (dsf === 1 || !cdp || !o?.clip)
              return page.screenshot({ clip: o?.clip });
            const { data } = await cdp.send('Page.captureScreenshot', {
              format: 'png',
              clip: { ...o.clip, scale: 1 },
            });
            return Buffer.from(data, 'base64');
          },
          pdf: (o) =>
            page.pdf({
              printBackground: o?.printBackground ?? true,
              preferCSSPageSize: o?.preferCSSPageSize ?? true,
            }),
          evaluate: <T, A>(f: (arg: A) => T, arg?: A) =>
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
