/**
 * Overflow detection (issue #86): a slide is a hard box with `overflow: clip`,
 * so content past its edge silently disappears. This finds which top-level
 * blocks of each slide reach past the slide's box, in canvas pixels.
 *
 * One definition for every tool that asks: `emiljs build --check` sends it to a
 * headless browser, and the editor's File > Check Overflow runs it over slides it
 * lays out off-screen. It therefore runs in a page and must stay self-contained
 * (no imports, nothing from the module around it): callers may serialize it with
 * `toString()`.
 */

/** One top-level block that reaches past its slide's box. */
export interface OverflowFinding {
  /** 1-based slide number. */
  slide: number;
  /** The block's `data-emiljs-anchor` (SPEC A12), or null if it carries none. */
  anchor: string | null;
  /** The block's tag name, e.g. `p`, `ul`, `pre`, `figure`. */
  tag: string;
  /** A short excerpt of the block's text (or its image's alt/src), to recognize it by. */
  excerpt: string;
  /** How far, in canvas px, content reaches past each edge (0 where it stays inside). */
  past: { top: number; right: number; bottom: number; left: number };
}

/** Overlap smaller than this (canvas px) is sub-pixel layout noise, not overflow. */
export const OVERFLOW_TOLERANCE_PX = 1;

/**
 * Measure every `.emiljs .slide` under `root` (default: the document) and return
 * the blocks that reach past their slide. Slides without a layout box (hidden
 * ones) are skipped but still counted, so `slide` is the position in the deck.
 *
 * Distances are divided by the slide's effective scale, so they are canvas px
 * whatever size the slides are laid out at.
 */
export function findOverflow(
  tolerance: number = 1,
  root: ParentNode = document,
): OverflowFinding[] {
  const findings: OverflowFinding[] = [];
  const slides = Array.from(root.querySelectorAll('.emiljs .slide'));
  slides.forEach((slide, i) => {
    const surface = slide.querySelector<HTMLElement>('.emiljs-surface');
    if (!surface) return;
    const sr = slide.getBoundingClientRect();
    if (sr.width === 0 && sr.height === 0) return;
    const scale =
      surface.getBoundingClientRect().width / (surface.offsetWidth || 1) || 1;

    for (const block of Array.from(surface.children)) {
      const past = { top: 0, right: 0, bottom: 0, left: 0 };
      // The block itself always counts; a descendant counts unless something
      // between it and the block clips it (e.g. a scrolling `pre`).
      const clippedWithin = (el: Element): boolean => {
        for (let p = el.parentElement; p && p !== block; p = p.parentElement) {
          const st = getComputedStyle(p);
          if (st.overflowX !== 'visible' || st.overflowY !== 'visible') {
            return true;
          }
        }
        const own = getComputedStyle(block);
        return (
          el !== block &&
          (own.overflowX !== 'visible' || own.overflowY !== 'visible')
        );
      };
      for (const el of [block, ...Array.from(block.querySelectorAll('*'))]) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (el !== block && clippedWithin(el)) continue;
        past.top = Math.max(past.top, (sr.top - r.top) / scale);
        past.left = Math.max(past.left, (sr.left - r.left) / scale);
        past.bottom = Math.max(past.bottom, (r.bottom - sr.bottom) / scale);
        past.right = Math.max(past.right, (r.right - sr.right) / scale);
      }
      if (Math.max(past.top, past.right, past.bottom, past.left) <= tolerance) {
        continue;
      }

      const text = (block.textContent ?? '').replace(/\s+/g, ' ').trim();
      const img = block.querySelector('img');
      const label =
        text || img?.getAttribute('alt') || img?.getAttribute('src') || '';
      findings.push({
        slide: i + 1,
        anchor: block.getAttribute('data-emiljs-anchor'),
        tag: block.tagName.toLowerCase(),
        excerpt: label.length > 48 ? `${label.slice(0, 47)}…` : label,
        past: {
          top: Math.round(past.top),
          right: Math.round(past.right),
          bottom: Math.round(past.bottom),
          left: Math.round(past.left),
        },
      });
    }
  });
  return findings;
}
