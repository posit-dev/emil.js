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
import { TOKEN_DEFS, type TokenDef, type TokenSection } from '@emiljs/themes';
import { ColorPicker } from './ColorPicker.js';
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

/**
 * The per-element token sections (issue #19): each renders as a collapsed
 * `<details>` after the top-level groups, so the ~36 per-element tokens do not
 * flood the panel. A section opens by itself when one of its tokens is already
 * authored at this scope, so an existing override is never hidden.
 */
const SECTIONS: { label: string; section: TokenSection }[] = [
  { label: 'Headings', section: 'headings' },
  { label: 'Code', section: 'code' },
  { label: 'Quotes and lists', section: 'quotes-lists' },
  { label: 'Links and emphasis', section: 'inline' },
];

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

const LABEL_WORDS: Record<string, string> = {
  bg: 'background',
  fg: 'text',
};

const LABEL_NAMES: Record<string, string> = {
  bg: 'background color',
  fg: 'text color',
};

/**
 * The name a token shows in the UI: `bg` and `fg` become `background color`
 * and `text color`, and inside a longer name the parts are spelled out
 * (`code-bg` becomes `code background`), and hyphens become spaces. Display only: the `style:` key stays
 * the token name.
 */
export function tokenLabel(name: string): string {
  return (
    LABEL_NAMES[name] ??
    name
      .split('-')
      .map((w) => LABEL_WORDS[w] ?? w)
      .join(' ')
  );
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
    <div
      className="ed-token-grid"
      style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
    >
      {GROUPS.map(({ label, group }) => {
        const defs = TOKEN_DEFS.filter(
          (t) => t.group === group && !t.section && !exclude.includes(t.name),
        );
        if (defs.length === 0) return null;
        return (
          <section
            key={group}
            className="ed-token-group"
            aria-label={label}
            style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}
          >
            <h3 className="ed-token-group-title" style={groupTitleStyle}>
              {label}
            </h3>
            {defs.map((def) => (
              <TokenField
                key={`${scopeKey}-${def.name}`}
                def={def}
                value={tokenValue(style, def.name)}
                onChange={(v) => onFieldChange(def.name, v)}
                swatches={swatches}
              />
            ))}
          </section>
        );
      })}
      {SECTIONS.map(({ label, section }) => {
        const defs = TOKEN_DEFS.filter(
          (t) => t.section === section && !exclude.includes(t.name),
        );
        if (defs.length === 0) return null;
        const hasSet = defs.some((d) => tokenValue(style, d.name) !== '');
        return (
          <details
            key={`${scopeKey}-${section}`}
            className="ed-token-section"
            data-section={section}
            open={hasSet}
            style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}
          >
            <summary className="ed-token-section-title" style={groupTitleStyle}>
              {label}
            </summary>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.3rem',
                marginTop: '0.3rem',
              }}
            >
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
          </details>
        );
      })}
    </div>
  );
}

// Layout-critical fallbacks only; the editor app's chrome CSS owns the look.
const groupTitleStyle: React.CSSProperties = {
  margin: 0,
  fontSize: '0.7rem',
  fontWeight: 600,
  color: 'var(--ed-text-muted, #666)',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

const rowStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

const rowHeadStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '0.5rem',
  fontSize: '0.8rem',
};

const controlStyle: React.CSSProperties = {
  display: 'flex',
  gap: '0.35rem',
  alignItems: 'center',
};

/** The reset control: a small icon button that removes the authored key so the token falls back to the theme. */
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
      className="ed-token-reset"
      aria-label={`Clear ${name}`}
      title="Reset to theme"
      onClick={onClear}
      style={{
        fontSize: '0.8rem',
        lineHeight: 1,
        padding: '0 0.25rem',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
      }}
    >
      <span aria-hidden="true">↺</span>
    </button>
  );
}

/** A row's name, a "set" dot when the token is authored here, and its reset control. */
function RowHead({
  name,
  isSet,
  onClear,
}: {
  name: string;
  isSet: boolean;
  onClear: () => void;
}): React.JSX.Element {
  return (
    <span className="ed-token-head" style={rowHeadStyle}>
      <span className="ed-token-name">
        {isSet && <span className="ed-token-dot" aria-hidden="true" />}
        {name}
      </span>
      {isSet && <ClearButton name={name} onClear={onClear} />}
    </span>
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
  const clear = () => onChange(undefined);
  const rowProps = {
    className: 'ed-token-row',
    'data-set': isSet ? 'true' : 'false',
    'data-kind': def.group === 'color' ? 'color' : range ? 'number' : 'text',
    style: rowStyle,
  };

  if (def.group === 'color') {
    return (
      // A plain `div`, not `label`: wrapping the swatch buttons in a `<label>`
      // alongside the color input would give every swatch the same implicit
      // accessible name as the input (a `<label>` associates with *every*
      // form control it contains, not just the first), making them
      // indistinguishable to assistive tech and to `getByLabelText` alike.
      <div {...rowProps}>
        <RowHead name={tokenLabel(def.name)} isSet={isSet} onClear={clear} />
        <div className="ed-token-control" style={controlStyle}>
          <ColorPicker
            label={tokenLabel(def.name)}
            value={value || undefined}
            swatches={swatches}
            onChange={onChange}
          />
          <span className="ed-token-readout" aria-hidden="true">
            {isSet ? value : 'inherited'}
          </span>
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
      <div {...rowProps}>
        <RowHead name={tokenLabel(def.name)} isSet={isSet} onClear={clear} />
        <div className="ed-token-control" style={controlStyle}>
          <input
            type="range"
            className="ed-token-range"
            aria-label={tokenLabel(def.name)}
            min={range.min}
            max={range.max}
            step={range.step}
            value={num}
            onChange={(e) =>
              onChange(formatNumericToken(Number(e.target.value), unit))
            }
          />
          <span className="ed-token-number">
            <input
              type="number"
              aria-label={`${tokenLabel(def.name)} value`}
              min={range.min}
              max={range.max}
              step={range.step}
              value={num}
              onChange={(e) =>
                onChange(formatNumericToken(Number(e.target.value), unit))
              }
              style={{ width: '3.5rem' }}
            />
            {unit && <span className="ed-token-unit">{unit}</span>}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div {...rowProps}>
      <RowHead name={tokenLabel(def.name)} isSet={isSet} onClear={clear} />
      <input
        type="text"
        className="ed-token-text"
        aria-label={tokenLabel(def.name)}
        placeholder="inherited"
        defaultValue={value}
        onBlur={(e) => onChange(e.target.value.trim() || undefined)}
      />
    </div>
  );
}
