import { beforeEach, describe, expect, test } from 'vitest';
import { findOverflow } from '../src/overflow.js';

/** happy-dom does no layout, so a test says where each box is. */
function box(
  el: Element,
  rect: { top: number; left?: number; width?: number; height: number },
): void {
  const left = rect.left ?? 0;
  const width = rect.width ?? 1280;
  const r = {
    top: rect.top,
    left,
    width,
    height: rect.height,
    bottom: rect.top + rect.height,
    right: left + width,
  };
  el.getBoundingClientRect = () => r as DOMRect;
}

/** One slide laid out 1280x720 at `top`, with the given blocks inside it. */
function slide(
  top: number,
  blocks: { html: string; top: number; height: number; width?: number }[],
  offset = 0,
): HTMLElement {
  const section = document.createElement('section');
  section.className = 'slide';
  box(section, { top, height: 720 });
  const surface = document.createElement('div');
  surface.className = 'emiljs-surface';
  box(surface, { top, height: 720 });
  Object.defineProperty(surface, 'offsetWidth', { value: 1280 });
  for (const b of blocks) {
    surface.insertAdjacentHTML('beforeend', b.html);
    const el = surface.lastElementChild!;
    box(el, { top: top + offset + b.top, height: b.height, width: b.width });
  }
  section.append(surface);
  return section;
}

describe('findOverflow', () => {
  let root: HTMLElement;
  beforeEach(() => {
    document.body.innerHTML = '<div class="emiljs"></div>';
    root = document.querySelector<HTMLElement>('.emiljs')!;
  });

  test('a slide whose blocks stay inside has no findings', () => {
    root.append(
      slide(0, [{ html: '<p>Short.</p>', top: 40, height: 60 }]),
      slide(720, [{ html: '<p>Also short.</p>', top: 40, height: 60 }]),
    );
    expect(findOverflow(1, root)).toEqual([]);
  });

  test('reports the block, its slide and how far it runs past the bottom', () => {
    root.append(
      slide(0, [{ html: '<p>Fits</p>', top: 40, height: 60 }]),
      slide(720, [
        {
          html: '<p data-emiljs-anchor="b3">Way too long</p>',
          top: 600,
          height: 200,
        },
      ]),
    );
    expect(findOverflow(1, root)).toEqual([
      {
        slide: 2,
        anchor: 'b3',
        tag: 'p',
        excerpt: 'Way too long',
        past: { top: 0, right: 0, bottom: 80, left: 0 },
      },
    ]);
  });

  test('overlap within the tolerance is layout noise', () => {
    root.append(slide(0, [{ html: '<p>Edge</p>', top: 660, height: 60.5 }]));
    expect(findOverflow(1, root)).toEqual([]);
    expect(findOverflow(0, root)).toHaveLength(1);
  });

  test('a slide with no layout box (hidden) is skipped but still counted', () => {
    const hidden = slide(0, [{ html: '<p>Hidden</p>', top: 600, height: 400 }]);
    box(hidden, { top: 0, width: 0, height: 0 });
    root.append(
      hidden,
      slide(720, [{ html: '<p>Too long</p>', top: 600, height: 200 }]),
    );
    expect(findOverflow(1, root).map((f) => f.slide)).toEqual([2]);
  });

  test('distances are canvas px whatever scale the slide is laid out at', () => {
    // Half scale: the slide is 640x360 on screen, the surface still offsetWidth 1280.
    const half = document.createElement('section');
    half.className = 'slide';
    box(half, { top: 0, width: 640, height: 360 });
    const surface = document.createElement('div');
    surface.className = 'emiljs-surface';
    box(surface, { top: 0, width: 640, height: 360 });
    Object.defineProperty(surface, 'offsetWidth', { value: 1280 });
    surface.innerHTML = '<p>Low</p>';
    box(surface.firstElementChild!, { top: 300, width: 640, height: 100 });
    half.append(surface);
    root.append(half);

    // 40 screen px past the bottom is 80 canvas px.
    expect(findOverflow(1, root)[0]!.past.bottom).toBe(80);
  });

  test('a scrolling child is not counted for what it hides', () => {
    root.append(
      slide(0, [
        {
          html: '<div style="overflow:auto"><pre>long</pre></div>',
          top: 40,
          height: 100,
        },
      ]),
    );
    const pre = root.querySelector('pre')!;
    box(pre, { top: 40, height: 2000 });
    expect(findOverflow(1, root)).toEqual([]);
  });

  test('a block past the right edge is reported on that edge', () => {
    root.append(
      slide(0, [
        { html: '<figure>img</figure>', top: 40, height: 100, width: 1400 },
      ]),
    );
    expect(findOverflow(1, root)[0]!.past).toEqual({
      top: 0,
      right: 120,
      bottom: 0,
      left: 0,
    });
  });
});
