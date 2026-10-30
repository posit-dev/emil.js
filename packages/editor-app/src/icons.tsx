/**
 * The few icons the top bar uses, as inline SVG so there is no icon
 * dependency. They are decorative (`aria-hidden`): the button carrying one
 * names itself with `aria-label`, and shows that name in a tooltip.
 * 16px, 1.5px strokes in `currentColor`, so they follow the button's color
 * (including its disabled dimming).
 */
function Icon({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <svg
      className="ed-icon"
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** Three dots: the overflow menu's button. */
export function MoreIcon(): React.JSX.Element {
  return (
    <Icon>
      <circle cx="3.5" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
      <circle cx="12.5" cy="8" r="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function UndoIcon(): React.JSX.Element {
  return (
    <Icon>
      <path d="M6 3.5 3 6.5l3 3" />
      <path d="M3 6.5h6.5a3.5 3.5 0 0 1 0 7H6" />
    </Icon>
  );
}

export function RedoIcon(): React.JSX.Element {
  return (
    <Icon>
      <path d="m10 3.5 3 3-3 3" />
      <path d="M13 6.5H6.5a3.5 3.5 0 0 0 0 7H10" />
    </Icon>
  );
}

/** A dashed selection box with a cross: clear the selection. */
export function DeselectIcon(): React.JSX.Element {
  return (
    <Icon>
      <rect
        x="2.5"
        y="2.5"
        width="11"
        height="11"
        rx="1.5"
        strokeDasharray="2 2"
      />
      <path d="m6 6 4 4M10 6l-4 4" />
    </Icon>
  );
}

/** A counter-clockwise arrow around a dot: put the block back where it was. */
export function ResetPositionIcon(): React.JSX.Element {
  return (
    <Icon>
      <path d="M3 8a5 5 0 1 0 1.6-3.7" />
      <path d="M3 2.5v3h3" />
      <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}
