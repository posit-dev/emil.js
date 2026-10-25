/**
 * Rulers and the grid overlay (issue #147): pure tick spacing, plus what the
 * two components draw for a fabricated slide rect.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import {
  GridOverlay,
  RULER_SIZE_PX,
  Rulers,
  rulerTickStep,
} from '../src/GridAndRulers.js';

afterEach(cleanup);

const RECT = { left: 100, top: 50, width: 640, height: 360 };
const CANVAS = { w: 1280, h: 720 };

describe('rulerTickStep', () => {
  test('picks the smallest nice step that is far enough apart on screen', () => {
    // 1280 units over 1280px: 56px apart needs 100 units (50 is only 50px).
    expect(rulerTickStep(1280, 1280)).toBe(100);
    // Half the screen size, so each unit is half as wide: 100 units is 50px.
    expect(rulerTickStep(1280, 640)).toBe(200);
    expect(rulerTickStep(1280, 320)).toBe(500);
  });

  test('zooming in gives finer ticks', () => {
    expect(rulerTickStep(1280, 5120)).toBe(20);
  });

  test('an unmeasured slide still returns a usable step', () => {
    expect(rulerTickStep(1280, 0)).toBe(10);
  });
});

describe('Rulers', () => {
  test('draws a ruler above and one beside the slide, labelled in canvas units', () => {
    const { container } = render(<Rulers rect={RECT} canvas={CANVAS} />);
    const x = container.querySelector<HTMLElement>('[data-emiljs-ruler="x"]')!;
    const y = container.querySelector<HTMLElement>('[data-emiljs-ruler="y"]')!;

    expect(x.style.left).toBe('100px');
    expect(x.style.top).toBe(`${RECT.top - RULER_SIZE_PX}px`);
    expect(x.style.width).toBe('640px');
    expect(y.style.left).toBe(`${RECT.left - RULER_SIZE_PX}px`);
    expect(y.style.top).toBe('50px');
    expect(y.style.height).toBe('360px');

    const labels = (el: HTMLElement): string[] =>
      Array.from(el.querySelectorAll('span')).map((s) => s.textContent ?? '');
    // 640px wide: 100 units is 50px, so the ruler steps by 200 units.
    expect(labels(x)).toEqual([
      '0',
      '200',
      '400',
      '600',
      '800',
      '1000',
      '1200',
    ]);
    expect(labels(y)[0]).toBe('0');
    expect(labels(y).at(-1)).toBe('600');
  });

  test('is decorative: hidden from assistive tech and never catches the pointer', () => {
    const { container } = render(<Rulers rect={RECT} canvas={CANVAS} />);
    for (const ruler of container.querySelectorAll<HTMLElement>(
      '[data-emiljs-ruler]',
    )) {
      expect(ruler.getAttribute('aria-hidden')).toBe('true');
      expect(ruler.style.pointerEvents).toBe('none');
    }
  });
});

describe('GridOverlay', () => {
  test('covers the slide with cells that are step canvas units on both axes', () => {
    const { container } = render(
      <GridOverlay rect={RECT} canvas={CANVAS} step={40} />,
    );
    const grid = container.querySelector<HTMLElement>('[data-emiljs-grid]')!;
    expect(grid.style.left).toBe('100px');
    expect(grid.style.width).toBe('640px');
    // 40 of 1280 across 640px is 20px; 40 of 720 down 360px is 20px.
    expect(grid.style.backgroundSize).toBe('20px 20px');
    expect(grid.style.pointerEvents).toBe('none');
  });

  test('draws nothing when the lines would be a haze', () => {
    const { container } = render(
      <GridOverlay rect={RECT} canvas={CANVAS} step={4} />,
    );
    expect(container.querySelector('[data-emiljs-grid]')).toBeNull();
  });
});
