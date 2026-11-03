/**
 * The `<details>`/`<summary>` dropdown shell shared by `DocumentThemeEditor`
 * ("Global style") and `SlidePropertyEditor`'s "Slide style" popover (issue
 * #235), so the two stay visually identical. Layout-critical styles stay
 * inline (so it works without the host's stylesheet); the `ed-theme-popover`
 * class is the hook the editor app's chrome CSS styles.
 */
export interface ThemePopoverProps {
  /** The summary (trigger) text. */
  label: string;
  /** Cap on the panel height before it scrolls (CSS length). */
  maxHeight?: string;
  /** Gap between the panel's children (CSS length); omit for block flow. */
  gap?: string;
  children: React.ReactNode;
}

export function ThemePopover({
  label,
  maxHeight = '24rem',
  gap,
  children,
}: ThemePopoverProps): React.JSX.Element {
  return (
    <details style={{ position: 'relative' }}>
      <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
        {label}
      </summary>
      <div
        className="ed-theme-popover"
        style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          zIndex: 100,
          display: 'flex',
          flexDirection: 'column',
          gap,
          background: 'var(--ed-surface, #fff)',
          border: '1px solid var(--ed-border-strong, #ccc)',
          borderRadius: '4px',
          padding: '0.5rem',
          marginTop: '0.25rem',
          minWidth: '14rem',
          maxHeight,
          overflowY: 'auto',
          boxShadow: 'var(--ed-shadow-menu, 0 2px 8px rgba(0, 0, 0, 0.15))',
        }}
      >
        {children}
      </div>
    </details>
  );
}
