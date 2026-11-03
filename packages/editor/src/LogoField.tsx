/**
 * The `logo`/`logo-alt` authoring controls (issue #324), shared by the
 * document scope (`DocumentThemeEditor`, writing `defaults.logo`) and the
 * per-slide scope (`SlidePropertyEditor`, writing the slide's own `logo`).
 * `logo` cascades from document `defaults` exactly like `footer`/`date`, so
 * the document panel sets the deck-wide logo and a slide only overrides or
 * opts out (`logo: false`, SPEC A30).
 *
 * The image itself comes from the host's `onPickLogo` (the editor app wires it
 * to the reusable image-asset library picker, #162); without it this falls
 * back to a plain path/URL text field, same as the background Image panel.
 */
import { useState } from 'react';

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

/** A single atomic write of both keys, so two sequential commits can't clobber each other (see `BackgroundCommit`). */
export interface LogoCommit {
  logo: string | false | undefined;
  logoAlt: string | undefined;
}

export interface LogoFieldProps {
  /** `document` has no opt-out (a deck-wide `logo: false` is just no logo); `slide` adds inherit/custom/hidden. */
  scope: 'document' | 'slide';
  /** The authored `logo` at this scope (not the cascade-resolved value). */
  logo: string | false | undefined;
  /** The authored `logo-alt` at this scope. */
  logoAlt: string | undefined;
  /** Slide scope only: the logo this slide inherits from document `defaults`, shown while in "inherit" mode. */
  inheritedLogo?: string | false | undefined;
  onPickLogo?: () => Promise<string | null>;
  onCommit: (next: LogoCommit) => void;
}

type Mode = 'inherit' | 'custom' | 'hidden';

function modeOf(logo: string | false | undefined): Mode {
  if (logo === false) return 'hidden';
  return logo === undefined ? 'inherit' : 'custom';
}

export function LogoField({
  scope,
  logo,
  logoAlt,
  inheritedLogo,
  onPickLogo,
  onCommit,
}: LogoFieldProps): React.JSX.Element {
  const [mode, setMode] = useState<Mode>(modeOf(logo));
  // Document scope has no inherit/hidden modes: it always edits a string.
  const editsImage = scope === 'document' || mode === 'custom';
  const src = typeof logo === 'string' ? logo : '';

  const commitSrc = (next: string) => {
    const trimmed = next.trim();
    onCommit({
      logo: trimmed || undefined,
      // Alt text describes one image: clearing the image drops its alt too.
      logoAlt: trimmed ? logoAlt : undefined,
    });
  };

  return (
    <div style={fieldStyle}>
      {scope === 'slide' && (
        <label style={fieldStyle}>
          Logo
          <select
            value={mode}
            onChange={(e) => {
              const next = e.target.value as Mode;
              setMode(next);
              if (next === 'inherit') {
                onCommit({ logo: undefined, logoAlt: undefined });
              } else if (next === 'hidden') {
                onCommit({ logo: false, logoAlt: undefined });
              } else if (logo === false) {
                // Leaving "hidden" for "custom": drop the opt-out now; the
                // image is committed once one is chosen below.
                onCommit({ logo: undefined, logoAlt: undefined });
              }
            }}
          >
            <option value="inherit">Same as document</option>
            <option value="custom">Custom</option>
            <option value="hidden">Hidden</option>
          </select>
        </label>
      )}

      {scope === 'slide' && mode === 'inherit' && (
        <span
          style={{ fontSize: '0.75rem', color: 'var(--ed-text-muted, #666)' }}
        >
          {typeof inheritedLogo === 'string'
            ? `Using ${inheritedLogo}`
            : 'The document has no logo'}
        </span>
      )}

      {editsImage && (
        <>
          {scope === 'document' && <span>Logo</span>}
          {onPickLogo ? (
            <button
              type="button"
              onClick={async () => {
                const picked = await onPickLogo();
                if (picked) commitSrc(picked);
              }}
            >
              Choose image…
            </button>
          ) : null}
          <label style={fieldStyle}>
            Logo image path or URL
            <input
              type="text"
              aria-label="Logo image path or URL"
              // Remount on an external change (a pick, undo) so the
              // uncontrolled field never shows a stale value.
              key={src}
              defaultValue={src}
              onBlur={(e) => {
                if (e.target.value.trim() !== src) commitSrc(e.target.value);
              }}
            />
          </label>
          {src && (
            <>
              <label style={fieldStyle}>
                Logo alt text
                <input
                  type="text"
                  aria-label="Logo alt text"
                  key={`alt-${logoAlt ?? ''}`}
                  defaultValue={logoAlt ?? ''}
                  placeholder="Empty marks the logo decorative"
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v !== (logoAlt ?? '')) {
                      onCommit({ logo: src, logoAlt: v || undefined });
                    }
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  if (scope === 'slide') setMode('inherit');
                  onCommit({ logo: undefined, logoAlt: undefined });
                }}
              >
                {scope === 'slide' ? 'Use document logo' : 'Remove logo'}
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
