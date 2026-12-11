import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// Self-contained harness like vocabulary.spec.ts. The markup is what
// @emiljs/core renders for a table in a fenced div carrying `tbl-colwidths` /
// `tbl-rowheights` (SPEC A48, issue #580), with a positioned wrapper for the
// row-heights case, since a row height is a share of a definite table height.
const here = dirname(fileURLToPath(import.meta.url));
const baseCss = readFileSync(
  join(here, '..', '..', 'core', 'src', 'base.css'),
  'utf8',
);
const vocabularyCss = readFileSync(
  join(here, '..', 'src', 'vocabulary.css'),
  'utf8',
);

const row = (tag: string, h?: number) =>
  `<tr${h ? ` style="--emiljs-row-h: ${h}"` : ''}>${['A', 'B', 'C']
    .map((c) => `<${tag}>${c}</${tag}>`)
    .join('')}</tr>`;

const harness = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0}</style>
<style>${baseCss}</style>
<style>${vocabularyCss}</style>
</head><body>
<div class="emiljs" data-mode="scroll" lang="en" dir="ltr">
  <section class="slide" id="s1">
    <div class="emiljs-surface">
      <div data-emiljs-positioned="true" style="--emiljs-pos-x:10%; --emiljs-pos-y:10%; --emiljs-pos-w:80%; --emiljs-pos-h:60%">
        <table>
          <colgroup>
            <col style="--emiljs-col-w: 50%" />
            <col style="--emiljs-col-w: 30%" />
            <col style="--emiljs-col-w: 20%" />
          </colgroup>
          <thead>${row('th', 20)}</thead>
          <tbody>${row('td', 30)}${row('td', 50)}</tbody>
        </table>
      </div>
    </div>
  </section>
  <section class="slide" id="s2">
    <div class="emiljs-surface">
      <table>
        <thead>${row('th')}</thead>
        <tbody>${row('td')}</tbody>
      </table>
    </div>
  </section>
</div>
</body></html>`;

async function widths(page: import('@playwright/test').Page, sel: string) {
  return page.evaluate((s) => {
    const els = [...document.querySelectorAll(s)];
    return els.map((e) => e.getBoundingClientRect());
  }, sel);
}

for (const size of [
  { width: 480, height: 270 },
  { width: 3840, height: 2160 },
]) {
  test(`column widths and row heights are proportional at ${size.width}px`, async ({
    page,
  }) => {
    await page.setContent(harness);
    await page.setViewportSize(size);

    const table = (await widths(page, '#s1 table'))[0]!;
    const cells = await widths(page, '#s1 thead th');
    expect(cells[0]!.width / table.width).toBeCloseTo(0.5, 2);
    expect(cells[1]!.width / table.width).toBeCloseTo(0.3, 2);
    expect(cells[2]!.width / table.width).toBeCloseTo(0.2, 2);

    const rows = await widths(page, '#s1 tr');
    expect(rows[0]!.height / table.height).toBeCloseTo(0.2, 2);
    expect(rows[1]!.height / table.height).toBeCloseTo(0.3, 2);
    expect(rows[2]!.height / table.height).toBeCloseTo(0.5, 2);
  });
}

test('a table with no sizing keeps content-driven columns', async ({
  page,
}) => {
  await page.setContent(harness);
  await page.setViewportSize({ width: 3840, height: 2160 });
  const table = (await widths(page, '#s2 table'))[0]!;
  const slide = (await widths(page, '#s2'))[0]!;
  expect(table.width).toBeLessThan(slide.width * 0.5);
});

test('a row height needs a positioned wrapper with a size; unpositioned rows size to content', async ({
  page,
}) => {
  await page.setContent(
    harness.replace(
      '<tr><th>A</th><th>B</th><th>C</th></tr></thead>\n        <tbody><tr><td>A</td><td>B</td><td>C</td></tr></tbody>',
      '<tr style="--emiljs-row-h: 20"><th>A</th><th>B</th><th>C</th></tr></thead><tbody><tr style="--emiljs-row-h: 80"><td>A</td><td>B</td><td>C</td></tr></tbody>',
    ),
  );
  await page.setViewportSize({ width: 3840, height: 2160 });
  const rows = await widths(page, '#s2 tr');
  const slide = (await widths(page, '#s2'))[0]!;
  expect(rows[1]!.height).toBeLessThan(slide.height * 0.2);
});
