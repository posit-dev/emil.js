/**
 * Browser abstraction for the exporters (Stage 3, M3.b/M3.c). Bring-your-own
 * browser: the shipped CLI drives a user-provided Chrome/Chromium/Edge over CDP
 * via `puppeteer-core` — no bundled Chromium, no silent download (DESIGN 5.2,
 * the Marp approach). The exporters talk only to the `ExportPage`/`BrowserDriver`
 * seam, so a WebDriver BiDi driver (or the Playwright driver the tests inject)
 * can be swapped in without touching them.
 */
import { existsSync } from 'node:fs';
import { platform } from 'node:os';

/** The minimal page surface the exporters need. */
export interface ExportPage {
  /** Set the viewport size and device scale factor. */
  setViewport(opts: {
    width: number;
    height: number;
    deviceScaleFactor?: number;
  }): Promise<void>;
  /**
   * Screenshot the page, optionally clipped to a box (device-independent px,
   * relative to the viewport's top-left, i.e. what is currently scrolled into view).
   */
  screenshot(opts?: {
    clip?: { x: number; y: number; width: number; height: number };
  }): Promise<Uint8Array>;
  /** Print the page to PDF using the page's own `@page`/print CSS. */
  pdf(opts?: {
    printBackground?: boolean;
    preferCSSPageSize?: boolean;
  }): Promise<Uint8Array>;
  /** Evaluate a function in the page, with one serializable arg, and return its result. */
  evaluate<T, A = undefined>(fn: (arg: A) => T, arg?: A): Promise<T>;
}

/** Opens a page at `url`, runs `fn`, and always tears the browser down. */
export interface BrowserDriver {
  withPage<T>(url: string, fn: (page: ExportPage) => Promise<T>): Promise<T>;
}

/** Raised when no browser can be found; carries actionable guidance. */
export class NoBrowserError extends Error {
  constructor() {
    super(
      'No browser found for export. Install Chrome/Chromium/Edge, or point ' +
        'emil.js at one with `--browser <path>` or the EMILJS_BROWSER ' +
        'environment variable.',
    );
    this.name = 'NoBrowserError';
  }
}

/** Well-known browser executable locations by platform, checked in order. */
function candidatePaths(): string[] {
  switch (platform()) {
    case 'darwin':
      return [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Chromium.app/Contents/MacOS/Chromium',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      ];
    case 'win32':
      return [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      ];
    default:
      return [
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/microsoft-edge',
      ];
  }
}

/**
 * Resolve a browser executable: an explicit path (arg or `EMILJS_BROWSER` /
 * `CHROME_PATH`) wins, then well-known install locations. Throws
 * `NoBrowserError` when nothing usable is found.
 */
export function resolveBrowserPath(explicit?: string): string {
  const fromEnv = process.env.EMILJS_BROWSER || process.env.CHROME_PATH;
  const chosen = explicit || fromEnv;
  if (chosen) {
    if (!existsSync(chosen)) throw new NoBrowserError();
    return chosen;
  }
  const found = candidatePaths().find((p) => existsSync(p));
  if (!found) throw new NoBrowserError();
  return found;
}
