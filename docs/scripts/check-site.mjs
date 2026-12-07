#!/usr/bin/env node
// Browser check for the built docs site (run `quarto render docs` first).
// Serves docs/_site, then for every page at 1280px and 390px: fails on
// horizontal overflow, console errors, failed requests, and internal links or
// anchors that do not resolve. Pass --shots <dir> to also save screenshots.
import { createServer } from 'node:http';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const siteDir = resolve(dirname(fileURLToPath(import.meta.url)), '../_site');
if (!existsSync(siteDir))
  throw new Error('docs/_site not found: run `quarto render docs` first');
const shotsIdx = process.argv.indexOf('--shots');
const shotsDir = shotsIdx > -1 ? resolve(process.argv[shotsIdx + 1]) : null;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });

const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(siteDir, path);
  if (existsSync(file) && statSync(file).isDirectory())
    file = join(file, 'index.html');
  if (!file.startsWith(siteDir) || !existsSync(file)) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, {
    'content-type': types[extname(file)] ?? 'application/octet-stream',
  });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

function pages(dir = siteDir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (['site_libs', 'assets'].includes(name)) continue;
      pages(p, out);
    } else if (name.endsWith('.html'))
      out.push('/' + p.slice(siteDir.length + 1));
  }
  return out;
}

// The reference deck's "Media embeds" slide names a sample video that is not in
// the repository (it only demonstrates the markup), so its 404 is expected.
const KNOWN_MISSING = [
  '/examples/decks/content-types/assets/sample.mp4',
  '/examples/decks/content-types/assets/sample.webm',
];
const isKnownMissing = (url) =>
  KNOWN_MISSING.some((path) => url.endsWith(path));

const browser = await chromium.launch();
const failures = [];
const fail = (page, msg) => failures.push(`${page}: ${msg}`);
const checkedLinks = new Map();

for (const path of pages()) {
  for (const [label, width, height] of [
    ['wide', 1280, 800],
    ['narrow', 390, 844],
  ]) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    const tag = `${path} @${width}`;
    page.on('console', (m) => {
      if (isKnownMissing(m.location().url ?? '')) return;
      if (m.type() === 'error') fail(tag, `console error: ${m.text()}`);
    });
    page.on('pageerror', (e) => fail(tag, `page error: ${e.message}`));
    page.on(
      'requestfailed',
      (r) => isKnownMissing(r.url()) || fail(tag, `request failed: ${r.url()}`),
    );
    page.on('response', (r) => {
      if (r.status() >= 400 && !isKnownMissing(r.url()))
        fail(tag, `HTTP ${r.status()}: ${r.url()}`);
    });
    await page.goto(base + path, { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const over = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    if (over > 0) fail(tag, `horizontal overflow of ${over}px`);
    if (width === 1280) {
      const links = await page.evaluate(() =>
        [...document.querySelectorAll('a[href]')].map((a) =>
          a.getAttribute('href'),
        ),
      );
      for (const href of new Set(links)) {
        if (/^(https?:|mailto:|tel:|javascript:)/.test(href)) continue;
        const url = new URL(href, base + path);
        const key = url.pathname + url.hash;
        if (checkedLinks.has(key + '|' + path)) continue;
        checkedLinks.set(key + '|' + path, true);
        const target = url.pathname.endsWith('/')
          ? url.pathname + 'index.html'
          : url.pathname;
        const file = join(siteDir, decodeURIComponent(target));
        if (!existsSync(file)) {
          fail(tag, `broken link ${href}`);
          continue;
        }
        if (url.hash.length > 1 && file.endsWith('.html')) {
          const id = decodeURIComponent(url.hash.slice(1));
          const html = readFileSync(file, 'utf8');
          if (!html.includes(`id="${id}"`) && !html.includes(`name="${id}"`))
            fail(tag, `missing anchor ${href}`);
        }
      }
    }
    if (shotsDir) {
      const name = path.replace(/^\//, '').replace(/[/.]/g, '-');
      await page.screenshot({
        path: join(shotsDir, `${name}-${label}.png`),
        fullPage: true,
      });
    }
    await ctx.close();
  }
}
await browser.close();
server.close();

if (failures.length) {
  console.error(failures.map((f) => `  FAIL ${f}`).join('\n'));
  console.error(`check-site: ${failures.length} problem(s)`);
  process.exit(1);
}
console.log('check-site: all pages ok at 1280px and 390px');
