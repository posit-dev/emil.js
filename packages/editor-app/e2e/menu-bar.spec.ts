import { expect, test, type Page } from '@playwright/test';
import { waitForDeckReady } from './ready.js';

// The top bar's three fixed sections and their overflow menus, driven in a
// real browser: happy-dom has no layout, so the unit tests stub widths and
// can only prove the DOM moves. Here the real widths decide.

type Box = { x: number; y: number; w: number; h: number };

const SECTIONS = ['left', 'context', 'right'] as const;

async function sectionBoxes(page: Page): Promise<Record<string, Box>> {
  return page.evaluate((names) => {
    const out: Record<string, Box> = {};
    for (const name of names) {
      const b = document
        .querySelector(`.ed-menubar-${name}`)!
        .getBoundingClientRect();
      out[name] = {
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.round(b.width),
        h: Math.round(b.height),
      };
    }
    return out;
  }, SECTIONS);
}

/** How far anything in the section pokes out past its right edge, in px. */
async function spill(page: Page, name: string): Promise<number> {
  return page.evaluate((section) => {
    const el = document.querySelector(`.ed-menubar-${section}`)!;
    const right = el.getBoundingClientRect().right;
    let max = 0;
    el.querySelectorAll('.ed-ovf-row > *, .ed-ovf-more:not([hidden])').forEach(
      (child) => {
        const r = child.getBoundingClientRect();
        if (r.width > 0) max = Math.max(max, r.right - right);
      },
    );
    return Math.max(0, Math.round(max));
  }, name);
}

/** Select the big heading on the canvas, then edit it (which shows the text toolbar). */
async function editHeading(page: Page): Promise<void> {
  const boxes = [];
  for (const heading of await page.locator('.slide h1').all()) {
    const box = await heading.boundingBox();
    if (box) boxes.push(box);
  }
  // The canvas copy is the widest one; the filmstrip's are thumbnails.
  const box = boxes.sort((a, b) => b.width - a.width)[0]!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.mouse.dblclick(x, y);
  await expect(
    page.getByRole('toolbar', { name: 'Text formatting' }),
  ).toBeVisible();
}

for (const width of [1920, 1280, 1024, 800, 640]) {
  test.describe(`at ${width}px wide`, () => {
    test.use({ viewport: { width, height: 800 } });

    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await waitForDeckReady(page);
      await expect(
        page.locator('.ed-menubar-left .ed-bar-item'),
      ).not.toHaveCount(0);
    });

    test('selecting and editing a block moves nothing in the bar', async ({
      page,
    }) => {
      const bar = page.locator('.ed-menubar');
      const before = await sectionBoxes(page);
      const barBefore = await bar.boundingBox();
      await editHeading(page);
      expect(await sectionBoxes(page)).toEqual(before);
      // The bar's own height is fixed too (two rows of controls), and no
      // section is taller than it.
      expect(await bar.boundingBox()).toEqual(barBefore);
      for (const name of SECTIONS) {
        expect(before[name]!.h).toBeLessThanOrEqual(barBefore!.height);
      }
    });

    test('nothing spills out of its section, idle or editing', async ({
      page,
    }) => {
      for (const name of SECTIONS) expect(await spill(page, name)).toBe(0);
      await editHeading(page);
      for (const name of SECTIONS) expect(await spill(page, name)).toBe(0);
    });

    test('every right-section control is reachable, inline or through its menu', async ({
      page,
    }) => {
      for (const name of ['Add element', 'Add layout', 'Sidebar', 'Present']) {
        const button = page.getByRole('button', { name, exact: true });
        if (!(await button.isVisible())) {
          await page.getByRole('button', { name: 'More actions' }).click();
        }
        await expect(button).toBeVisible();
        // Close the menu again so the next control is found the same way.
        if (
          await page.getByRole('button', { name: 'More actions' }).isVisible()
        ) {
          await page.keyboard.press('Escape');
        }
      }
    });
  });
}

test('the contextual toolbar overflows into its own menu on a narrow window, and every control stays reachable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await page.goto('/');
  await waitForDeckReady(page);
  await editHeading(page);

  const more = page.getByRole('button', { name: 'More text formatting' });
  await expect(more).toBeVisible();
  // Bold is high priority and stays; the indent buttons are last and are not inline.
  await expect(page.getByRole('button', { name: 'Bold' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Indent list item' }),
  ).toBeHidden();

  await more.click();
  await expect(
    page.getByRole('button', { name: 'Indent list item' }),
  ).toBeVisible();
});

test('the menu opens, closes on Escape and gives focus back to its button', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await page.goto('/');
  await waitForDeckReady(page);

  const more = page.getByRole('button', { name: 'More actions' });
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(more).toBeFocused();
});

test('a slide field moved into the menu still works there', async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await page.goto('/');
  await waitForDeckReady(page);

  await page.getByRole('button', { name: 'More style options' }).click();
  const panel = page.locator('.ed-menubar-left .ed-ovf-panel');
  // "Slide style" is the last field, so it is the first into the menu.
  await panel.getByText('Slide style', { exact: true }).click();
  // Its dropdown opens in place, inside the menu.
  await expect(panel.getByText('background image', { exact: true })).toBeVisible();
});

test('the Variant dropdown sets a layout variant on the current slide, and Custom keeps your own words', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await waitForDeckReady(page);

  // By role: a select's label also contains its option texts, and the "Custom
  // variant" text field that appears below would match a plain label lookup.
  const variant = page
    .locator('.ed-menubar')
    .getByRole('combobox', { name: /^Variant/ });
  // On a narrower window the field may have moved into the left menu.
  if (!(await variant.isVisible())) {
    await page.getByRole('button', { name: 'More style options' }).click();
  }
  const current = page.locator('.slide[data-emiljs-current]').first();

  await variant.selectOption('statement');
  await expect(current).toHaveAttribute('data-variant', 'statement');

  await variant.selectOption('__custom__');
  await page.getByLabel('Custom variant').fill('brand wide');
  await page.getByLabel('Custom variant').blur();
  await expect(current).toHaveAttribute('data-variant', 'brand wide');

  await variant.selectOption('');
  await expect(current).not.toHaveAttribute('data-variant', /.+/);
});

// Issue #552: the dropdown lists the variants the loaded CSS styles, read off
// the page's stylesheets, so a theme's own variants are choices and not only
// Custom text. Adding a stylesheet after load (a theme change, an extension's
// CSS) updates the list.
test('the Variant dropdown offers a variant the page CSS styles', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await waitForDeckReady(page);

  const variant = page
    .locator('.ed-menubar')
    .getByRole('combobox', { name: /^Variant/ });
  if (!(await variant.isVisible())) {
    await page.getByRole('button', { name: 'More style options' }).click();
  }
  await expect(variant.locator('option[value="dusk"]')).toHaveCount(0);

  await page.addStyleTag({
    content:
      '.emiljs .slide[data-variant~="dusk"] { --emiljs-bg: #431407; --emiljs-fg: #ffedd5; }',
  });
  await expect(variant.locator('option[value="dusk"]')).toHaveCount(1);

  const current = page.locator('.slide[data-emiljs-current]').first();
  await variant.selectOption('dusk');
  await expect(current).toHaveAttribute('data-variant', 'dusk');
  // It is a listed choice, so the select keeps showing it and no Custom field opens.
  await expect(variant).toHaveValue('dusk');
  await expect(page.getByLabel('Custom variant')).toHaveCount(0);
});
