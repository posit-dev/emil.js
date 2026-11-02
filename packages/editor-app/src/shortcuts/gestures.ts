/**
 * The editor's pointer gestures and the modifier keys that change them: one
 * table, like the keyboard registry (`registry.ts`) is one table.
 *
 * Gestures are implemented where the pointer is handled (`DragResizeOverlay`,
 * `CanvasViewport`, the filmstrip and so on), so unlike a keyboard command this
 * table does not drive any behavior: it is the single place the gestures are
 * written down. The cheat sheet (`ShortcutsDialog`) renders it as "Mouse and
 * trackpad", and the docs site's editor guide renders the same rows
 * (`docs/scripts/build-editor-shortcuts.mjs`), so the two cannot drift apart.
 * Add a row here when a gesture or a modifier on one is added.
 *
 * This file imports nothing at runtime, so plain Node can load it for the docs
 * build.
 */

/** A modifier held during a gesture: `Mod` is Cmd on macOS and Ctrl elsewhere. */
export type GestureModifier = 'Shift' | 'Alt' | 'Mod' | 'Space';

export type GestureGroup =
  'Select' | 'Move and resize' | 'Guides' | 'View' | 'Slides and files';

export interface Gesture {
  id: string;
  group: GestureGroup;
  /** What you do with the pointer, as a phrase starting with a verb. */
  action: string;
  /** Keys (or the middle button, `Middle`) held during the gesture; empty for the plain gesture. */
  modifiers: readonly (GestureModifier | 'Middle')[];
  /** What happens, as a sentence without the final full stop. */
  effect: string;
}

export const GESTURE_GROUPS: readonly GestureGroup[] = [
  'Select',
  'Move and resize',
  'Guides',
  'View',
  'Slides and files',
];

export const GESTURES = [
  // Select
  {
    id: 'select',
    group: 'Select',
    action: 'Click a block',
    modifiers: [],
    effect: 'Select it',
  },
  {
    id: 'multiSelect',
    group: 'Select',
    action: 'Click a block',
    modifiers: ['Shift'],
    effect: 'Add it to the selection, or remove it if it is already in it',
  },
  {
    id: 'marquee',
    group: 'Select',
    action: 'Drag on empty slide space',
    modifiers: [],
    effect: 'Draw a box and select every block it touches',
  },
  {
    id: 'edit',
    group: 'Select',
    action: 'Double-click a selected block',
    modifiers: [],
    effect:
      'Edit its text in place (on an empty image placeholder, choose an image)',
  },
  {
    id: 'pickChild',
    group: 'Select',
    action: 'Click a selected Columns or Rows block again',
    modifiers: [],
    effect: 'Select the column or row under the pointer',
  },
  {
    id: 'contextMenu',
    group: 'Select',
    action: 'Right-click a block or empty slide space',
    modifiers: [],
    effect: 'Open the context menu',
  },
  // Move and resize
  {
    id: 'move',
    group: 'Move and resize',
    action: 'Drag a block',
    modifiers: [],
    effect: 'Move it (a multi-selection moves together)',
  },
  {
    id: 'skipSnapping',
    group: 'Move and resize',
    action: 'Drag a block or a handle',
    modifiers: ['Alt'],
    effect:
      'Move or resize freely for that drag, skipping the grid, guides and smart guides',
  },
  {
    id: 'resize',
    group: 'Move and resize',
    action: 'Drag a corner handle',
    modifiers: [],
    effect: 'Resize the block (an image keeps its aspect ratio)',
  },
  {
    id: 'resizeFree',
    group: 'Move and resize',
    action: 'Drag an image’s corner handle',
    modifiers: ['Shift'],
    effect: 'Resize the image freely, changing its aspect ratio',
  },
  {
    id: 'resizeGroup',
    group: 'Move and resize',
    action: 'Drag a corner of a multi-selection’s frame',
    modifiers: ['Shift'],
    effect: 'Keep the frame’s proportions while scaling',
  },
  {
    id: 'rotate',
    group: 'Move and resize',
    action: 'Drag the rotation handle',
    modifiers: [],
    effect: 'Rotate the block about its center',
  },
  {
    id: 'rotateSnap',
    group: 'Move and resize',
    action: 'Drag the rotation handle',
    modifiers: ['Shift'],
    effect: 'Snap the rotation to 15 degree steps',
  },
  {
    id: 'backgroundFrame',
    group: 'Move and resize',
    action: 'Drag a corner of an image background’s frame',
    modifiers: ['Shift'],
    effect: 'Lock the background image’s aspect ratio (it is free by default)',
  },
  {
    id: 'splitter',
    group: 'Move and resize',
    action: 'Drag the splitter between two columns or rows',
    modifiers: [],
    effect: 'Change the two widths',
  },
  // Guides
  {
    id: 'newGuide',
    group: 'Guides',
    action: 'Drag from a ruler onto the slide',
    modifiers: [],
    effect: 'Add a guide (from the top ruler for a horizontal one)',
  },
  {
    id: 'moveGuide',
    group: 'Guides',
    action: 'Drag a guide',
    modifiers: [],
    effect: 'Move it, or drop it back on a ruler or off the slide to remove it',
  },
  // View
  {
    id: 'scrollPan',
    group: 'View',
    action: 'Scroll, or swipe with two fingers',
    modifiers: [],
    effect: 'Pan the canvas',
  },
  {
    id: 'scrollZoom',
    group: 'View',
    action: 'Scroll, or pinch on a trackpad',
    modifiers: ['Mod'],
    effect: 'Zoom about the pointer',
  },
  {
    id: 'dragPan',
    group: 'View',
    action: 'Drag the canvas',
    modifiers: ['Space'],
    effect: 'Pan it (dragging with the middle button does the same)',
  },
  // Slides and files
  {
    id: 'reorderSlide',
    group: 'Slides and files',
    action: 'Drag a slide thumbnail in the filmstrip',
    modifiers: [],
    effect: 'Move the slide to a new place in the deck',
  },
  {
    id: 'dropImage',
    group: 'Slides and files',
    action: 'Drop an image file onto the slide',
    modifiers: [],
    effect:
      'Place it where you let go (several files cascade); a drop beside the slide adds it at the end of the slide',
  },
] as const satisfies readonly Gesture[];

export type GestureId = (typeof GESTURES)[number]['id'];

const MAC_SYMBOLS: Record<string, string> = {
  Shift: '⇧',
  Alt: '⌥',
  Mod: '⌘',
  Space: 'Space',
  Middle: 'Middle button',
};

const OTHER_NAMES: Record<string, string> = {
  Mod: 'Ctrl',
  Middle: 'Middle button',
};

/** The modifiers of a gesture as a user reads them: `⇧` on macOS, `Shift` elsewhere (several joined with `+`). */
export function formatGestureModifiers(
  modifiers: readonly string[],
  platform: 'mac' | 'other',
): string {
  // macOS orders modifiers Option, Shift, Command.
  const order = ['Alt', 'Shift', 'Mod', 'Space', 'Middle'];
  const sorted = [...modifiers].sort(
    (a, b) => order.indexOf(a) - order.indexOf(b),
  );
  return platform === 'mac'
    ? sorted.map((m) => MAC_SYMBOLS[m] ?? m).join('')
    : sorted.map((m) => OTHER_NAMES[m] ?? m).join('+');
}

/** The gestures in `group`, in table order. */
export function gesturesIn(group: GestureGroup): Gesture[] {
  return (GESTURES as readonly Gesture[]).filter((g) => g.group === group);
}
