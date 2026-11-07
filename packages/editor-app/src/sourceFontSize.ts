/**
 * The source pane's text size (issue #564). Cmd+= / Cmd+- / Cmd+0 change it
 * while focus is in the pane (they zoom the canvas otherwise), and the choice
 * is remembered across launches.
 */
export const SOURCE_FONT_PREF = 'source-font-size';
export const DEFAULT_SOURCE_FONT_PX = 13;
export const MIN_SOURCE_FONT_PX = 9;
export const MAX_SOURCE_FONT_PX = 32;
export const SOURCE_FONT_STEP_PX = 1;

/** Marks the pane's text area, so the zoom commands can tell where focus is. */
export const SOURCE_PANE_ATTR = 'data-source-pane';

/** `size` moved by `delta` px, kept within the allowed range. */
export function stepSourceFont(size: number, delta: number): number {
  const next = Math.round(size + delta);
  return Math.max(MIN_SOURCE_FONT_PX, Math.min(MAX_SOURCE_FONT_PX, next));
}

/** Whether keyboard focus is inside the source pane. */
export function focusInSourcePane(): boolean {
  return !!document.activeElement?.closest?.(`[${SOURCE_PANE_ATTR}]`);
}
