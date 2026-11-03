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
  'add-element-menu',
  'add-layout-picker',
  'background-framing',
  'background-menu',
  'class-menu',
  'columns-selected',
  'context-menu',
  'dark-mode',
  'elements-tab',
  'filmstrip-menu',
  'find-panel',
  'global-style-menu',
  'go-to-slide',
  'guide-drag',
  'image-toolbar',
  'marquee-select',
  'move-smart-guides',
  'multi-selection',
  'notes-pane',
  'placeholders',
  'present-mode',
  'resize-image-free',
  'resize-image-locked',
  'rotate-snap',
  'rulers-grid',
  'selected-block',
  'table-toolbar',
  'text-toolbar',
  'top-bar',
  'view-source',
  'window-tour',
  'zoomed-out',
] as const;

export type ShotName = (typeof SHOT_NAMES)[number];
