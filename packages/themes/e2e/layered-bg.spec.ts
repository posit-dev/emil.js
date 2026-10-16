import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { emit } from '../../core/src/emit.js';
import { parse } from '../../core/src/parse.js';

// Layered backgrounds (SPEC A38, #84): `--emiljs-bg-image` paints a list of
// images over `--emiljs-bg`, a per-slide `background:` replaces the list, and
// every layer survives PDF export.
const here = dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) =>
  readFileSync(join(here, '..', '..', ...p), 'utf8');
const css = [
  read('core', 'src', 'base.css'),
  read('themes', 'src', 'base', 'rules.css'),
  read('themes', 'src', 'themes', 'default.css'),
].join('\n');

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
};
/** A 16x16 solid-colour PNG as a data URI; distinct colours are never deduped. */
const png = (r: number, g: number, b: number) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(16, 0);
  ihdr.writeUInt32BE(16, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([
    Buffer.from([0]),
    Buffer.from(Array(16).fill([r, g, b]).flat()),
  ]);
  const raw = Buffer.concat(Array(16).fill(row));
  const file = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${file.toString('base64')}`;
};

const layers = [png(200, 30, 30), png(30, 200, 30), png(30, 30, 200)];
const list = layers.map((l) => `url(${l})`).join(', ');

const render = async (
  page: import('@playwright/test').Page,
  slideFrontmatter: string,
) => {
  const md = `---\nstyle:\n  bg-image: "${list}"\n---\n\n---\n${slideFrontmatter}---\n\n## Layered\n`;
  const { html } = emit(parse(md), { sanitize: false });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`,
  );
};

const bgImage = (page: import('@playwright/test').Page) =>
  page.evaluate(
    () => getComputedStyle(document.querySelector('.slide')!).backgroundImage,
  );

test('a theme paints three stacked background layers from bg-image', async ({
  page,
}) => {
  await render(page, '');
  const value = await bgImage(page);
  expect(value.match(/url\(/g)).toHaveLength(3);
});

test('a per-slide background replaces the layer list', async ({ page }) => {
  await render(page, `background: url(${png(1, 2, 3)})\n`);
  const value = await bgImage(page);
  expect(value.match(/url\(/g)).toHaveLength(1);
});

test('a per-slide background can stack its own layers', async ({ page }) => {
  await render(
    page,
    `background: "linear-gradient(rgba(0, 0, 0, 0.55), rgba(0, 0, 0, 0.55)), url(${png(1, 2, 3)})"\n`,
  );
  const value = await bgImage(page);
  expect(value.match(/linear-gradient\(/g)).toHaveLength(1);
  expect(value.match(/url\(/g)).toHaveLength(1);
  // The gradient is the first (top) layer, as authored.
  expect(value.indexOf('linear-gradient(')).toBeLessThan(value.indexOf('url('));
});

test('every layer survives PDF export', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'page.pdf is Chromium-only');
  await render(page, '');
  const pdf = await page.pdf({
    printBackground: true,
    preferCSSPageSize: true,
  });
  const images = pdf.toString('latin1').match(/\/Subtype\s*\/Image\b/g) ?? [];
  expect(images.length).toBeGreaterThanOrEqual(3);
});
