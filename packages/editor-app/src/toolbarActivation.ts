/**
 * Contextual-toolbar buttons (`TextFormatToolbar`/`TableToolbar`) must run
 * their command without letting focus leave whatever currently has it (a
 * contentEditable block, a table's overlay textarea) -- see those modules'
 * doc comments for why. `mousedown`'s default action (shifting focus to the
 * clicked element) is what needs preventing; the command itself runs
 * directly from `mousedown`, not a following `click`, since by the time
 * `click` fires some engines have already re-focused the button regardless
 * of `mousedown`'s prevented default (observed with a synthetic `click`, as
 * fired by both RTL's `fireEvent.click` and a real keyboard Enter/Space
 * activation). A `keydown` fallback covers keyboard-only activation, which
 * never fires `mousedown` at all; `click` itself is left with only a
 * `preventDefault` so its own default action can't refocus the button, no
 * command dispatch (it already ran, from `mousedown` or `keydown`).
 */
export function activateOn(fn: () => void): {
  onMouseDown: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
} {
  return {
    onMouseDown: (e) => {
      e.preventDefault();
      fn();
    },
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fn();
      }
    },
    onClick: (e) => e.preventDefault(),
  };
}
