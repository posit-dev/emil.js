/**
 * Document-scope theme editing (issue #223): a `<details>`/`<summary>`
 * popover, visually consistent with `SlidePropertyEditor`'s `ClassField`/
 * `BackgroundField`/Style panels, but writing to `deck.frontmatter` via
 * `editDocConfig` rather than a single slide's config. Rendered as a sibling
 * of `SlidePropertyEditor` (both portal into the editor app's nav bar), not
 * folded into it: document-wide theme choices apply regardless of which
 * slide is selected.
 *
 * The `theme:` field only offers the bundled names (`@emiljs/themes`'s
 * `BUNDLED_THEMES`) plus a free-text fallback for a local path/npm package —
 * a layered `theme: [a, b]` list (cascade layering) isn't editable here and
 * is left untouched unless the user replaces it with a single value.
 */
import { useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import { BUNDLED_THEMES } from '@emiljs/themes';
import { LogoField, type LogoCommit } from './LogoField.js';
import { TokenFieldGrid } from './TokenFieldGrid.js';
import { useThemeSwatches } from './themeSwatches.js';

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

const CUSTOM_THEME = '__custom__';

function currentThemeValue(theme: string | string[] | undefined): string {
  if (typeof theme === 'string') return theme;
  if (Array.isArray(theme)) return theme[0] ?? '';
  return '';
}

export interface DocumentThemeEditorProps {
  /** Picks the deck-wide `logo` image (issue #324); the host wires this to its image-asset library picker. When omitted, the Logo field falls back to a plain path/URL text field. */
  onPickLogo?: () => Promise<string | null>;
}

export function DocumentThemeEditor({
  onPickLogo,
}: DocumentThemeEditorProps = {}): React.JSX.Element {
  const { deck, rootEl, editDocConfig } = useEmilDeck();
  const defaults = deck.frontmatter.defaults;
  // `logo` cascades from `defaults` like `footer`/`date`, so the document
  // scope writes `defaults.logo` (and `defaults['logo-alt']`), never a
  // top-level key. A nested `undefined` is deleted here: `editDocConfig` only
  // strips top-level ones.
  const commitLogo = ({ logo, logoAlt }: LogoCommit) => {
    const next: Record<string, unknown> = {
      ...defaults,
      logo,
      'logo-alt': logoAlt,
    };
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined) delete next[key];
    }
    editDocConfig({
      defaults: Object.keys(next).length > 0 ? next : undefined,
    });
  };
  const currentTheme = currentThemeValue(deck.frontmatter.theme);
  const isBundled = (BUNDLED_THEMES as readonly string[]).includes(
    currentTheme,
  );
  const [customMode, setCustomMode] = useState(
    currentTheme !== '' && !isBundled,
  );

  const authoredStyle = deck.frontmatter.style ?? {};
  const commitStyleToken = (name: string, value: string | undefined) => {
    const style = { ...authoredStyle };
    if (value === undefined) delete style[name];
    else style[name] = value;
    editDocConfig({
      style: Object.keys(style).length > 0 ? style : undefined,
    });
  };
  const swatches = useThemeSwatches(
    () => rootEl,
    [rootEl, deck.frontmatter.theme, JSON.stringify(authoredStyle)],
  );

  return (
    <details style={{ position: 'relative' }}>
      <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
        Global style
      </summary>
      <div
        style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          zIndex: 100,
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          background: '#fff',
          border: '1px solid #ccc',
          borderRadius: '4px',
          padding: '0.5rem',
          marginTop: '0.25rem',
          minWidth: '14rem',
          maxHeight: '24rem',
          overflowY: 'auto',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
        }}
      >
        <label style={fieldStyle}>
          Theme
          <select
            value={customMode ? CUSTOM_THEME : currentTheme || 'default'}
            onChange={(e) => {
              if (e.target.value === CUSTOM_THEME) {
                setCustomMode(true);
                return;
              }
              setCustomMode(false);
              editDocConfig({ theme: e.target.value });
            }}
          >
            {BUNDLED_THEMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value={CUSTOM_THEME}>Custom…</option>
          </select>
        </label>

        {customMode && (
          <label style={fieldStyle}>
            Custom theme (path or package)
            <input
              type="text"
              aria-label="Custom theme path or package"
              defaultValue={isBundled ? '' : currentTheme}
              onBlur={(e) => {
                const v = e.target.value.trim();
                editDocConfig({ theme: v || undefined });
              }}
            />
          </label>
        )}

        <LogoField
          scope="document"
          logo={typeof defaults?.logo === 'string' ? defaults.logo : undefined}
          logoAlt={defaults?.['logo-alt']}
          onPickLogo={onPickLogo}
          onCommit={commitLogo}
        />

        <TokenFieldGrid
          style={authoredStyle}
          onFieldChange={commitStyleToken}
          swatches={swatches}
          scopeKey="document"
        />
      </div>
    </details>
  );
}
