/**
 * The theme-token editing grid shared by `DocumentThemeEditor` (document-scope
 * `style:`) and `SlidePropertyEditor`'s "Style" panel (per-slide `style:`) —
 * issue #223, mirroring quarto-theme-tweaker's sliders + color pickers bound
 * to theme variables. Grouped by `TOKEN_DEFS`'s `group` (color / typography /
 * spacing): color tokens get a native color picker plus the active theme's
 * own swatches, tokens with a defined numeric range (`tokenFields.ts`) get a
 * slider paired with a number box, everything else (font stacks, and any
 * value that doesn't parse as `<number><unit>`) gets a plain text field.
 *
 * A field commit is always single-key (`onFieldChange(name, value)`), never a
 * whole-`style`-object replace: the parent merges it onto its own authored
 * `style` map, so setting one token never clobbers a sibling override
 * already on the same slide/document (same reasoning as
 * `SlidePropertyEditor`'s `bg`-token commit).
 */
import { TOKEN_DEFS, type TokenDef } from '@emiljs/themes';
import {
  formatNumericToken,
  NUMERIC_TOKEN_RANGES,
  parseNumericToken,
} from './tokenFields.js';

const GROUPS: { label: string; group: TokenDef['group'] }[] = [
  { label: 'Color', group: 'color' },
  { label: 'Typography', group: 'typography' },
  { label: 'Spacing', group: 'spacing' },
];

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

const labelRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: '0.5rem',
  fontSize: '0.8rem',
};

export interface TokenFieldGridProps {
  /** The as-authored `style` map at this scope (document or one slide). */
  style: Record<string, unknown> | undefined;
  /** Commits one token: `value` set writes it, `undefined` removes the key. */
  onFieldChange: (name: string, value: string | undefined) => void;
  /** Quick-pick color swatches (the active theme's own resolved values, or a fixed fallback). */
  swatches: string[];
  /** Token names to omit (e.g. `bg`, already owned by a dedicated Background field). */
  exclude?: readonly string[];
  /**
   * Remounts text-token fields when the scope changes (switching slides, or
   * document vs. slide), so their uncontrolled `defaultValue` resets — same
   * reasoning as `SlidePropertyEditor`'s existing `key={`variant-${slide.id}`}`.
   */
  scopeKey: string;
}

function tokenValue(
  style: Record<string, unknown> | undefined,
  name: string,
): string {
  const v = style?.[name];
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  return '';
}

export function TokenFieldGrid({
  style,
  onFieldChange,
  swatches,
  exclude = [],
  scopeKey,
}: TokenFieldGridProps): React.JSX.Element {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
      {GROUPS.map(({ label, group }) => {
        const defs = TOKEN_DEFS.filter(
          (t) => t.group === group && !exclude.includes(t.name),
        );
        if (defs.length === 0) return null;
        return (
          <div
            key={group}
            style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}
          >
            <span style={{ fontSize: '0.7rem', color: '#666' }}>{label}</span>
            {defs.map((def) => (
              <TokenField
                key={`${scopeKey}-${def.name}`}
                def={def}
                value={tokenValue(style, def.name)}
                onChange={(v) => onFieldChange(def.name, v)}
                swatches={swatches}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}

function ClearButton({
  name,
  onClear,
}: {
  name: string;
  onClear: () => void;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-label={`Clear ${name}`}
      onClick={onClear}
      style={{
        fontSize: '0.7rem',
        lineHeight: 1,
        padding: '0 0.25rem',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
      }}
    >
      ×
    </button>
  );
}

function TokenField({
  def,
  value,
  onChange,
  swatches,
}: {
  def: TokenDef;
  value: string;
  onChange: (value: string | undefined) => void;
  swatches: string[];
}): React.JSX.Element {
  const range = NUMERIC_TOKEN_RANGES[def.name];
  const isSet = value !== '';

  if (def.group === 'color') {
    return (
      // A plain `div`, not `label`: wrapping the swatch buttons in a `<label>`
      // alongside the color input would give every swatch the same implicit
      // accessible name as the input (a `<label>` associates with *every*
      // form control it contains, not just the first), making them
      // indistinguishable to assistive tech and to `getByLabelText` alike.
      <div style={fieldStyle}>
        <span style={labelRowStyle}>
          {def.name}
          {isSet && (
            <ClearButton name={def.name} onClear={() => onChange(undefined)} />
          )}
        </span>
        <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
          <input
            type="color"
            aria-label={def.name}
            value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
            onChange={(e) => onChange(e.target.value)}
          />
          <div style={{ display: 'flex', gap: '0.2rem' }}>
            {swatches.map((c, i) => (
              <button
                // Index, not the color itself: distinct color tokens (e.g.
                // `accent`/`link`) routinely resolve to the *same* swatch
                // value, and a duplicate `key` breaks React's list
                // reconciliation — old nodes it can no longer uniquely match
                // stick around instead of being removed, so the swatch row
                // visibly accumulates extra squares across re-renders.
                key={i}
                type="button"
                aria-label={`${def.name} swatch ${c}`}
                onClick={() => onChange(c)}
                style={{
                  width: '1rem',
                  height: '1rem',
                  padding: 0,
                  border: '1px solid #ccc',
                  background: c,
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const parsed = value ? parseNumericToken(value) : null;
  // A numeric-range token with a value that doesn't parse (a hand-authored
  // `clamp()`/`calc()` etc.) falls back to the plain text field below rather
  // than silently clobbering it with the slider's midpoint.
  if (range && (parsed || !isSet)) {
    const unit = parsed?.unit ?? range.defaultUnit;
    const num = parsed?.num ?? (range.min + range.max) / 2;
    return (
      // A plain `div`, not `label`, for the same reason as the color field
      // above: two form controls (the range and its paired number box) would
      // otherwise share one accessible name.
      <div style={fieldStyle}>
        <span style={labelRowStyle}>
          {def.name}
          {isSet && (
            <ClearButton name={def.name} onClear={() => onChange(undefined)} />
          )}
        </span>
        <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
          <input
            type="range"
            aria-label={def.name}
            min={range.min}
            max={range.max}
            step={range.step}
            value={num}
            onChange={(e) =>
              onChange(formatNumericToken(Number(e.target.value), unit))
            }
          />
          <input
            type="number"
            aria-label={`${def.name} value`}
            min={range.min}
            max={range.max}
            step={range.step}
            value={num}
            onChange={(e) =>
              onChange(formatNumericToken(Number(e.target.value), unit))
            }
            style={{ width: '3.5rem' }}
          />
          {unit && (
            <span style={{ fontSize: '0.7rem', color: '#666' }}>{unit}</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <label style={fieldStyle}>
      <span style={labelRowStyle}>
        {def.name}
        {isSet && (
          <ClearButton name={def.name} onClear={() => onChange(undefined)} />
        )}
      </span>
      <input
        type="text"
        aria-label={def.name}
        defaultValue={value}
        onBlur={(e) => onChange(e.target.value.trim() || undefined)}
      />
    </label>
  );
}
