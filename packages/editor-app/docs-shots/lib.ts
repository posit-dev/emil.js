import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Locator, type Page } from '@playwright/test';
import { SHOT_NAMES, type ShotName } from './manifest.js';

/**
 * Where a run writes its images. `pnpm docs:shots` then syncs them into
 * `docs/editor/images/` (`sync.mjs`, which only replaces an image whose pixels
 * really changed); CI's smoke run just discards them.
 */
export const OUT_DIR =
  process.env.DOCS_SHOTS_OUT ??
  path.join(path.dirname(fileURLToPath(import.meta.url)), '.out');

/** The key that means "Cmd" on this machine, for gestures that use Cmd/Ctrl. */
export const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

/** Open the editor on the docs deck and wait until it has settled. */
export async function openEditor(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForSelector('.filmstrip-thumb');
  await expect(canvasSlide(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** The current slide as drawn on the canvas (the filmstrip's thumbnails are other `.slide`s). */
export function canvasSlide(page: Page): Locator {
  return page.locator('.deck-fit .slide[data-emiljs-current]');
}

/** Go to slide `n` (1-based) by clicking its filmstrip thumbnail. */
export async function goToSlide(page: Page, n: number): Promise<void> {
  await page
    .locator('.filmstrip-thumb')
    .nth(n - 1)
    .click();
  await expect(canvasSlide(page)).toBeVisible();
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Region {
  /** An explicit rectangle, in CSS pixels from the window's top left, for a popup whose own box is not an element. */
  clip?: Rect;
  /** The element(s) the image is cropped to (their union); the whole window when omitted. */
  of?: Locator | Locator[];
  /** Extra room around the region, in CSS pixels. */
  pad?: number;
}

/** The union of the boxes of `locators`, grown by `pad`, kept inside the viewport. */
async function regionBox(page: Page, region: Region) {
  const locators = Array.isArray(region.of) ? region.of : [region.of!];
  const boxes = [];
  for (const locator of locators) {
    const box = await locator.boundingBox();
    if (!box) throw new Error('docs shot: a region element is not visible');
    boxes.push(box);
  }
  const pad = region.pad ?? 0;
  const view = page.viewportSize()!;
  const x1 = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y1 = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const x2 = Math.min(
    view.width,
    Math.max(...boxes.map((b) => b.x + b.width)) + pad,
  );
  const y2 = Math.min(
    view.height,
    Math.max(...boxes.map((b) => b.y + b.height)) + pad,
  );
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

/**
 * Take the screenshot called `name`, of the whole window or of a region of it.
 * Animations and the text caret are off, so two runs on an unchanged UI give the
 * same pixels (which is what lets `sync.mjs` leave an unchanged image alone).
 */
export async function shot(
  page: Page,
  name: ShotName,
  region: Region = {},
): Promise<void> {
  if (!SHOT_NAMES.includes(name)) {
    throw new Error(`docs shot "${name}" is not in docs-shots/manifest.ts`);
  }
  mkdirSync(OUT_DIR, { recursive: true });
  await page.screenshot({
    path: path.join(OUT_DIR, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
    clip:
      region.clip ?? (region.of ? await regionBox(page, region) : undefined),
  });
}

export interface Mark {
  /** What to point at. */
  target: Locator;
  /** The number in the badge, matching the legend in the page's text. */
  n: number;
  /** Draw an outline around the target as well as the badge (default true). */
  outline?: boolean;
  /** Which corner of the target the badge sits on (default top-left); pick the one that covers nothing. */
  anchor?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
}

const ANNOTATION_ATTR = 'data-docs-shot-annotation';

/**
 * Draw numbered badges (and outlines) over the page, anchored to the targets'
 * current boxes. They are overlay elements that ignore the pointer and are
 * removed again by `clearAnnotations`, so they never reach the app's state.
 * Anchoring to locators rather than pixel positions is what keeps a picture
 * right when the UI moves.
 */
export async function annotate(
  page: Page,
  marks: Mark[],
  options: { size?: number } = {},
): Promise<void> {
  const items = [];
  for (const mark of marks) {
    const box = await mark.target.boundingBox();
    if (!box) throw new Error(`docs shot: mark ${mark.n} is not visible`);
    items.push({
      n: mark.n,
      box,
      outline: mark.outline ?? true,
      anchor: mark.anchor ?? 'top-left',
    });
  }
  await page.evaluate(
    ({ items, attr, size }) => {
      const accent = '#d9480f';
      for (const { n, box, outline, anchor } of items) {
        if (outline) {
          const ring = document.createElement('div');
          ring.setAttribute(attr, '');
          Object.assign(ring.style, {
            position: 'fixed',
            left: `${box.x - 3}px`,
            top: `${box.y - 3}px`,
            width: `${box.width + 6}px`,
            height: `${box.height + 6}px`,
            border: `2px solid ${accent}`,
            borderRadius: '6px',
            boxShadow: '0 0 0 1px rgba(255,255,255,0.8)',
            pointerEvents: 'none',
            zIndex: '2147483646',
          });
          document.body.append(ring);
        }
        const badge = document.createElement('div');
        badge.setAttribute(attr, '');
        badge.textContent = String(n);
        const cornerX = anchor.endsWith('right') ? box.x + box.width : box.x;
        const cornerY = anchor.startsWith('bottom')
          ? box.y + box.height
          : box.y;
        Object.assign(badge.style, {
          position: 'fixed',
          left: `${Math.max(2, cornerX - size / 2)}px`,
          top: `${Math.max(2, cornerY - size / 2)}px`,
          width: `${size}px`,
          height: `${size}px`,
          borderRadius: '50%',
          background: accent,
          color: '#fff',
          font: `700 ${Math.round(size * 0.58)}px/${size}px system-ui, sans-serif`,
          textAlign: 'center',
          boxShadow: '0 0 0 2px #fff',
          pointerEvents: 'none',
          zIndex: '2147483647',
        });
        document.body.append(badge);
      }
    },
    { items, attr: ANNOTATION_ATTR, size: options.size ?? 26 },
  );
}

/** Remove everything `annotate` drew. */
export async function clearAnnotations(page: Page): Promise<void> {
  await page.evaluate((attr) => {
    document.querySelectorAll(`[${attr}]`).forEach((el) => el.remove());
  }, ANNOTATION_ATTR);
}

export interface Point {
  x: number;
  y: number;
}

/** The middle of an element, in viewport coordinates. */
export async function centerOf(locator: Locator): Promise<Point> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('docs shot: element is not visible');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Press, move and hold: start a drag at `from`, move to `to` with the given
 * modifier keys held, run `capture` (the screenshot) while the gesture is still
 * in progress, then release. Doing the gesture for real is also what checks that
 * the modifier behaves the way the page says it does.
 */
export async function dragAndHold(
  page: Page,
  from: Point,
  to: Point,
  options: { modifiers?: string[]; steps?: number },
  capture: () => Promise<void>,
): Promise<void> {
  const modifiers = options.modifiers ?? [];
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.move(to.x, to.y, { steps: options.steps ?? 12 });
  try {
    await capture();
  } finally {
    await page.mouse.up();
    for (const key of modifiers) await page.keyboard.up(key);
  }
}
