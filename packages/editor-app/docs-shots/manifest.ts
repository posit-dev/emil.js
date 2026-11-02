/**
 * Every screenshot the editor guide uses, by file name (without `.png`).
 *
 * A shot may only be taken under a name listed here (`lib.ts`'s `shot`), and
 * `test/docsShots.test.ts` checks the list against the images the guide's pages
 * reference and the images committed in `docs/editor/images/`, so a page cannot
 * point at a picture nothing produces and a picture cannot be left behind
 * unused. Keep it sorted.
 */
export const SHOT_NAMES = [
  'context-menu',
  'elements-tab',
  'marquee-select',
  'move-smart-guides',
  'multi-selection',
  'resize-image-free',
  'resize-image-locked',
  'rotate-snap',
  'selected-block',
  'table-toolbar',
  'text-toolbar',
  'top-bar',
  'window-tour',
] as const;

export type ShotName = (typeof SHOT_NAMES)[number];
