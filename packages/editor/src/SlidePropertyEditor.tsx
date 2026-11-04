/**
 * M7.a — selection + property edits (editor.md §3, ROADMAP Stage 7). Selects a
 * slide by its stable `s{n}` id (element-level selection is deferred to M7.c,
 * pending the anchor scheme) and edits its `class`/`variant`/`background`
 * through `@emiljs/react`'s `editSlideConfig`, which round-trips the whole
 * deck through `serialize`/`parse` (DESIGN 3, 5.8: never regex-patching).
 *
 * Renders as `children` of `<Deck>` (react.md §2): inside the deck context,
 * outside the `.emiljs` contract container, so this UI never pollutes the
 * emitted DOM.
 */
import { useRef, useState } from 'react';
import { useEmilDeck } from '@emiljs/react';
import { LAYOUT_VARIANTS } from '@emiljs/themes';
import { isSlideLocked } from './blocks.js';
import {
  formatGradient,
  formatImageUrl,
  parseGradient,
  parseImageUrl,
  sniffBackgroundKind,
  type BackgroundKind,
  type GradientStop,
} from './background.js';
import { LogoField, type LogoCommit } from './LogoField.js';
import { ThemePopover } from './ThemePopover.js';
import { TokenFieldGrid } from './TokenFieldGrid.js';
import { ColorPicker } from './ColorPicker.js';
import { useT } from './i18n/index.js';
import { useThemeSwatches } from './themeSwatches.js';
import {
  CLASS_GROUPS,
  formatTokenField,
  parseTokenField,
  splitKnownAndExtra,
} from './tokens.js';

/**
 * A host-supplied wrapper around each top-level field (`class`, `variant`,
 * `background`, `logo`, `style`), identified by `id`. It lets a host place the
 * fields itself, e.g. portal each one into its own slot of a toolbar that moves
 * fields into an overflow menu. `disabled` is true for a locked slide: the
 * fields sit in a `fieldset disabled` here, which does not reach a field that
 * the wrapper renders somewhere else in the DOM, so the wrapper has to apply it.
 */
export type FieldWrapper = React.ComponentType<{
  id: string;
  disabled: boolean;
  children: React.ReactNode;
}>;

export interface SlidePropertyEditorProps {
  /** Selected slide index; defaults to the deck's current nav index. */
  index?: number;
  /** Wraps each field (see `FieldWrapper`); by default the fields render in place. */
  fieldWrapper?: FieldWrapper;
  /**
   * Show the "Slide" dropdown for editing a slide other than the current one.
   * Defaults to true; a host whose own navigation (a filmstrip) always makes
   * the slide being edited the current one can turn it off.
   */
  showSlidePicker?: boolean;
  /**
   * Picks an image file and resolves to a path/URL to write into `background`
   * (as `url(...)`); when omitted, the Image panel falls back to a plain text
   * URL field. `@emiljs/editor` has no platform file-dialog dependency, so a
   * host app (e.g. `@emiljs/editor-app`'s Tauri shell) injects this.
   */
  onPickBackgroundImage?: () => Promise<string | null>;
  /** Picks the slide's own `logo` image (issue #324); the host wires this to its image-asset library picker. When omitted, the Logo panel falls back to a plain path/URL text field. */
  onPickLogo?: () => Promise<string | null>;
  /** Whether `BackgroundOverlay`'s on-canvas framing gesture (issue #331) is active, controlled by the host (which mounts the overlay inside its canvas), mirroring the crop-mode flag. Omit both props to hide the "Adjust" button. */
  adjustingBackground?: boolean;
  onAdjustingBackgroundChange?: (adjusting: boolean) => void;
  /**
   * The variant names the Variant dropdown lists. Defaults to the bundled
   * starter set (`LAYOUT_VARIANTS`); a host passes the active theme's own
   * (`themeVocabulary(css).variants`, or `useLoadedVariants()` to read them off
   * the CSS loaded on the page) so a theme's variants are offered too.
   */
  variants?: readonly string[];
}

const fieldStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.15rem',
};

/**
 * The `class` field as a collapsed-by-default dropdown (`<details>`/
 * `<summary>`): a checkbox per bucketed `CLASSES` entry, plus the free-text
 * "Other classes" escape hatch, all in one popover panel so the toolbar row
 * only spends space on the closed summary. Keyed by `slide.id` from the
 * parent so switching slides remounts this component's own `count` state and
 * uncontrolled inputs together, rather than needing an effect to resync them.
 */
function ClassField({
  known,
  extra,
  onCommit,
}: {
  known: string[];
  extra: string[];
  onCommit: (classes: string[] | undefined) => void;
}): React.JSX.Element {
  const { t } = useT();
  const containerRef = useRef<HTMLDivElement>(null);
  const extraRef = useRef<HTMLInputElement>(null);
  const [count, setCount] = useState(known.length + extra.length);

  const commit = () => {
    const checked = containerRef.current
      ? Array.from(
          containerRef.current.querySelectorAll<HTMLInputElement>(
            'input[type="checkbox"]:checked',
          ),
          (el) => el.value,
        )
      : [];
    const extraTokens = extraRef.current
      ? (parseTokenField(extraRef.current.value) ?? [])
      : [];
    const merged = [...checked, ...extraTokens];
    setCount(merged.length);
    onCommit(merged.length ? merged : undefined);
  };

  return (
    <details style={{ position: 'relative' }}>
      <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
        {count ? t('slideProps.classCount', { count }) : t('slideProps.class')}
      </summary>
      <div
        ref={containerRef}
        style={{
          position: 'absolute',
          top: '100%',
          left: 0,
          zIndex: 100,
          display: 'flex',
          gap: '0.75rem',
          background: 'var(--ed-surface, #fff)',
          border: '1px solid var(--ed-border-strong, #ccc)',
          borderRadius: '4px',
          padding: '0.5rem',
          marginTop: '0.25rem',
          boxShadow: 'var(--ed-shadow-menu, 0 2px 8px rgba(0, 0, 0, 0.15))',
        }}
      >
        {CLASS_GROUPS.map((group) => (
          <div
            key={group.label}
            style={{ display: 'flex', flexDirection: 'column' }}
          >
            <span
              style={{
                fontSize: '0.7rem',
                color: 'var(--ed-text-muted, #666)',
              }}
            >
              {group.label}
            </span>
            {group.classes.map((c) => (
              <label
                key={c}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  whiteSpace: 'nowrap',
                }}
              >
                <input
                  type="checkbox"
                  value={c}
                  defaultChecked={known.includes(c)}
                  onChange={commit}
                />
                {c}
              </label>
            ))}
          </div>
        ))}

        <label style={fieldStyle}>
          {t('slideProps.otherClasses')}
          <input
            type="text"
            ref={extraRef}
            defaultValue={formatTokenField(extra)}
            onBlur={commit}
          />
        </label>
      </div>
    </details>
  );
}

const CUSTOM_VARIANT = '__custom__';

/**
 * The `variant` field as a dropdown of the theme's layout variants (the
 * bundled `LAYOUT_VARIANTS`: title, section, content, ..., plus whatever the
 * theme's own CSS styles, see the `variants` prop), "None" to clear it, and
 * "Custom..." for anything else, which reveals the free-text field this
 * replaced. A variant is a token list that a theme may give its own words to,
 * and a slide may carry several, so the dropdown only stands in for the common
 * case (exactly one listed name or nothing): anything else shows as Custom
 * with its tokens in the text field, and is never rewritten just by looking at
 * it. Keyed by `slide.id` from the parent so switching slides resets the
 * Custom choice, same as `ClassField`.
 */
function VariantField({
  value,
  variants,
  onCommit,
}: {
  value: string[] | undefined;
  variants: readonly string[];
  onCommit: (variant: string[] | undefined) => void;
}): React.JSX.Element {
  const { t } = useT();
  const tokens = value ?? [];
  const bundled = variants.includes(tokens[0] ?? '');
  const [custom, setCustom] = useState(false);
  // Derived, not only stored: an undo that restores custom tokens must show them.
  const showCustom =
    custom || (tokens.length > 0 && !(tokens.length === 1 && bundled));

  return (
    <>
      <label style={fieldStyle}>
        {t('slideProps.variant')}
        <select
          value={showCustom ? CUSTOM_VARIANT : (tokens[0] ?? '')}
          onChange={(e) => {
            if (e.target.value === CUSTOM_VARIANT) {
              setCustom(true);
              return;
            }
            setCustom(false);
            onCommit(e.target.value ? [e.target.value] : undefined);
          }}
        >
          <option value="">{t('slideProps.variantNone')}</option>
          {variants.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={CUSTOM_VARIANT}>
            {t('slideProps.variantCustom')}
          </option>
        </select>
      </label>
      {showCustom && (
        <input
          // Remount on an external change (undo) so it shows the current
          // tokens; uncontrolled, committed on blur like the field it replaced.
          key={tokens.join(',')}
          type="text"
          aria-label={t('slideProps.variantCustomLabel')}
          defaultValue={formatTokenField(tokens)}
          onBlur={(e) => onCommit(parseTokenField(e.target.value))}
        />
      )}
    </>
  );
}

/**
 * The `background` field (issue #136) as a `<details>`/`<summary>` popover,
 * mirroring `ClassField`: a picker per common case (color / gradient / image),
 * plus the raw-CSS free-text field this replaced as an always-reachable escape
 * hatch (DESIGN 5.6/5.7). Keyed by `slide.id` from the parent so switching
 * slides remounts this component's own kind/panel state, same as `ClassField`.
 */
/**
 * A field commit always states both halves at once (`background` and the
 * `bg` style token are mutually exclusive in this UI, and one is always
 * being cleared when the other is set): two sequential single-field commits
 * would each independently merge onto the same pre-render `slide.frontmatter`
 * closure, so the second would silently undo the first rather than compose.
 */
export interface BackgroundCommit {
  background: string | undefined;
  bgToken: string | undefined;
}

function BackgroundField({
  slideId,
  value,
  bgToken,
  onPickBackgroundImage,
  adjusting,
  onAdjustingChange,
  onCommit,
}: {
  slideId: string;
  value: string | undefined;
  /** The `style.bg` token override (issue #76): the color panel's own field, independent of `background`. */
  bgToken: string | undefined;
  onPickBackgroundImage?: () => Promise<string | null>;
  adjusting?: boolean;
  onAdjustingChange?: (adjusting: boolean) => void;
  onCommit: (next: BackgroundCommit) => void;
}): React.JSX.Element {
  const { t } = useT();
  const [kind, setKind] = useState<BackgroundKind>(() =>
    sniffBackgroundKind(value, bgToken),
  );
  const [rawValue, setRawValue] = useState(value ?? '');
  const swatches = useThemeSwatches(
    () => document.getElementById(slideId),
    [slideId],
  );

  const gradient = parseGradient(value ?? '') ?? {
    type: 'linear' as const,
    angle: 180,
    stops: [
      { color: '#ffffff', position: 0 },
      { color: '#000000', position: 100 },
    ],
  };
  const imageUrl = parseImageUrl(value ?? '') ?? '';

  const commitGradient = (next: typeof gradient) => {
    onCommit({ background: formatGradient(next), bgToken: undefined });
  };
  const commitStop = (i: number, patch: Partial<GradientStop>) => {
    const stops = gradient.stops.map((s, si) =>
      si === i ? { ...s, ...patch } : s,
    );
    commitGradient({ ...gradient, stops });
  };

  return (
    <details style={{ position: 'relative' }}>
      <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
        {t('slideProps.background')}
        <span
          aria-hidden="true"
          style={{
            display: 'inline-block',
            width: '0.85em',
            height: '0.85em',
            marginLeft: '0.35em',
            border: '1px solid var(--ed-border-strong, #ccc)',
            verticalAlign: 'middle',
            background: bgToken || value || 'transparent',
          }}
        />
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
          background: 'var(--ed-surface, #fff)',
          border: '1px solid var(--ed-border-strong, #ccc)',
          borderRadius: '4px',
          padding: '0.5rem',
          marginTop: '0.25rem',
          minWidth: '14rem',
          boxShadow: 'var(--ed-shadow-menu, 0 2px 8px rgba(0, 0, 0, 0.15))',
        }}
      >
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
          <label style={fieldStyle}>
            {t('slideProps.backgroundKind')}
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as BackgroundKind)}
            >
              <option value="color">{t('slideProps.kindColor')}</option>
              <option value="gradient">{t('slideProps.kindGradient')}</option>
              <option value="image">{t('slideProps.kindImage')}</option>
              <option value="raw">{t('slideProps.kindRaw')}</option>
            </select>
          </label>
          {(value || bgToken) && (
            <button
              type="button"
              onClick={() => {
                setKind('color');
                setRawValue('');
                onCommit({ background: undefined, bgToken: undefined });
              }}
            >
              {t('slideProps.clear')}
            </button>
          )}
        </div>

        {kind === 'color' && (
          <div style={fieldStyle}>
            <ColorPicker
              label={t('slideProps.backgroundColor')}
              value={bgToken}
              swatches={swatches}
              onChange={(hex) =>
                onCommit({ background: undefined, bgToken: hex })
              }
            />
          </div>
        )}

        {kind === 'gradient' && (
          <div style={fieldStyle}>
            <label style={fieldStyle}>
              {t('slideProps.gradientType')}
              <select
                value={gradient.type}
                onChange={(e) =>
                  commitGradient({
                    ...gradient,
                    type: e.target.value as 'linear' | 'radial',
                  })
                }
              >
                <option value="linear">{t('slideProps.gradientLinear')}</option>
                <option value="radial">{t('slideProps.gradientRadial')}</option>
              </select>
            </label>
            {gradient.type === 'linear' && (
              <label style={fieldStyle}>
                {t('slideProps.angle')}
                <input
                  type="number"
                  value={gradient.angle}
                  onChange={(e) =>
                    commitGradient({
                      ...gradient,
                      angle: Number(e.target.value),
                    })
                  }
                />
              </label>
            )}
            {gradient.stops.map((stop, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  gap: '0.25rem',
                  alignItems: 'center',
                }}
              >
                <ColorPicker
                  label={t('slideProps.stopColor', { n: i + 1 })}
                  value={stop.color}
                  swatches={swatches}
                  onChange={(hex) => commitStop(i, { color: hex })}
                />
                <input
                  type="number"
                  aria-label={t('slideProps.stopPosition', { n: i + 1 })}
                  min={0}
                  max={100}
                  value={stop.position}
                  onChange={(e) =>
                    commitStop(i, { position: Number(e.target.value) })
                  }
                />
                {gradient.stops.length > 2 && (
                  <button
                    type="button"
                    aria-label={t('slideProps.removeStop', { n: i + 1 })}
                    onClick={() =>
                      commitGradient({
                        ...gradient,
                        stops: gradient.stops.filter((_, si) => si !== i),
                      })
                    }
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                // Insert before the last stop, at the midpoint of the two
                // preceding positions: appending after the last stop (at
                // 100%) would get CSS-clamped to that same position (a
                // gradient stop can't sit before the previous one), making
                // the new stop invisible.
                const { stops } = gradient;
                const last = stops[stops.length - 1]!;
                const prev = stops[stops.length - 2];
                const position = prev
                  ? Math.round((prev.position + last.position) / 2)
                  : Math.round(last.position / 2);
                commitGradient({
                  ...gradient,
                  stops: [
                    ...stops.slice(0, -1),
                    { color: '#808080', position },
                    last,
                  ],
                });
              }}
            >
              {t('slideProps.addStop')}
            </button>
            <div
              aria-hidden="true"
              style={{
                height: '1.5rem',
                borderRadius: '2px',
                background: formatGradient(gradient),
              }}
            />
          </div>
        )}

        {kind === 'image' && (
          <div style={fieldStyle}>
            {onPickBackgroundImage ? (
              <button
                type="button"
                onClick={async () => {
                  const picked = await onPickBackgroundImage();
                  if (picked) {
                    onCommit({
                      background: formatImageUrl(picked),
                      bgToken: undefined,
                    });
                  }
                }}
              >
                {t('slideProps.chooseFile')}
              </button>
            ) : null}
            <label style={fieldStyle}>
              {t('slideProps.imageUrl')}
              <input
                type="text"
                aria-label={t('slideProps.imageUrl')}
                defaultValue={imageUrl}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  onCommit({
                    background: v ? formatImageUrl(v) : undefined,
                    bgToken: undefined,
                  });
                }}
              />
            </label>
            {onAdjustingChange && imageUrl ? (
              <button
                type="button"
                aria-pressed={adjusting ?? false}
                onClick={() => onAdjustingChange(!adjusting)}
              >
                {adjusting
                  ? t('slideProps.doneAdjusting')
                  : t('slideProps.adjust')}
              </button>
            ) : null}
          </div>
        )}

        {kind === 'raw' && (
          <label style={fieldStyle}>
            {t('slideProps.rawCss')}
            <input
              type="text"
              aria-label={t('slideProps.rawCss')}
              value={rawValue}
              onChange={(e) => setRawValue(e.target.value)}
              onBlur={(e) =>
                onCommit({
                  background: e.target.value.trim() || undefined,
                  bgToken: undefined,
                })
              }
            />
          </label>
        )}
      </div>
    </details>
  );
}

export function SlidePropertyEditor({
  index,
  fieldWrapper: Wrap,
  showSlidePicker = true,
  onPickBackgroundImage,
  onPickLogo,
  adjustingBackground,
  onAdjustingBackgroundChange,
  variants = LAYOUT_VARIANTS,
}: SlidePropertyEditorProps): React.JSX.Element {
  const { t } = useT();
  const { deck, index: navIndex, editSlideConfig } = useEmilDeck();
  const [selected, setSelected] = useState<number | null>(null);
  const activeIndex = selected ?? index ?? navIndex;
  const slide = deck.slides[activeIndex];

  if (!slide) {
    throw new Error(`SlidePropertyEditor: no slide at index ${activeIndex}`);
  }

  const locked = isSlideLocked(slide);
  const wrap = (id: string, field: React.ReactNode): React.ReactNode =>
    Wrap ? (
      <Wrap id={id} disabled={locked}>
        {field}
      </Wrap>
    ) : (
      field
    );
  const { known: knownClasses, extra: extraClasses } = splitKnownAndExtra(
    slide.config.class,
  );

  // The as-authored per-slide `style` map (not `slide.config.style`, which is
  // cascade-resolved and would include document-level/theme-default entries
  // this slide never actually authored) -- the merge base for a single-key
  // `style` edit (issue #76's `bg` token), so setting one key never clobbers
  // any other `style` override already on this slide (e.g. `header-color`).
  const authoredStyle = (slide.frontmatter?.style ?? {}) as Record<
    string,
    unknown
  >;
  const bgToken =
    typeof authoredStyle.bg === 'string' ? authoredStyle.bg : undefined;
  const commitBackground = ({
    background,
    bgToken: next,
  }: BackgroundCommit) => {
    const style = { ...authoredStyle };
    if (next === undefined) delete style.bg;
    else style.bg = next;
    // Framing (issue #331) belongs to one specific image: a different (or
    // cleared) background starts over from the theme's default placement.
    const changed = background !== slide.config.background;
    editSlideConfig(activeIndex, {
      background,
      ...(changed
        ? { 'background-position': undefined, 'background-size': undefined }
        : {}),
      style: Object.keys(style).length > 0 ? style : undefined,
    });
  };
  const commitStyleToken = (name: string, value: string | undefined) => {
    const style = { ...authoredStyle };
    if (value === undefined) delete style[name];
    else style[name] = value;
    editSlideConfig(activeIndex, {
      style: Object.keys(style).length > 0 ? style : undefined,
    });
  };
  const authoredLogo = slide.frontmatter?.logo as string | false | undefined;
  const authoredLogoAlt = slide.frontmatter?.['logo-alt'] as string | undefined;
  const docDefaults = deck.frontmatter.defaults;
  const commitLogo = ({ logo, logoAlt }: LogoCommit) => {
    editSlideConfig(activeIndex, {
      logo,
      // A slide-specific image must not silently inherit the document logo's
      // alt text: state "decorative" explicitly when it would otherwise leak.
      'logo-alt':
        logoAlt ??
        (typeof logo === 'string' && docDefaults?.['logo-alt']
          ? ''
          : undefined),
    });
  };
  const styleSwatches = useThemeSwatches(
    () => document.getElementById(slide.id),
    [slide.id],
  );

  return (
    <form
      aria-label={t('slideProps.form')}
      onSubmit={(e) => e.preventDefault()}
      style={{
        display: 'flex',
        gap: '0.75rem',
        alignItems: 'flex-start',
        fontSize: '0.85rem',
      }}
    >
      {showSlidePicker && (
        <label style={fieldStyle}>
          {t('slideProps.slide')}
          <select
            value={activeIndex}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {deck.slides.map((s, i) => (
              <option key={s.id} value={i}>
                {s.id}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* A locked slide's other properties are read-only (issue #172, SPEC A32); the lock itself is toggled from the filmstrip's context menu. */}
      <fieldset
        disabled={locked}
        style={{
          display: 'contents',
          border: 0,
          padding: 0,
          margin: 0,
          minWidth: 0,
        }}
      >
        {wrap(
          'class',
          <ClassField
            key={`class-${slide.id}`}
            known={knownClasses}
            extra={extraClasses}
            onCommit={(classes) =>
              editSlideConfig(activeIndex, { class: classes })
            }
          />,
        )}

        {wrap(
          'variant',
          <VariantField
            key={`variant-${slide.id}`}
            value={slide.config.variant}
            variants={variants}
            onCommit={(variant) => editSlideConfig(activeIndex, { variant })}
          />,
        )}

        {wrap(
          'background',
          <BackgroundField
            key={`background-${slide.id}`}
            slideId={slide.id}
            value={slide.config.background}
            bgToken={bgToken}
            onPickBackgroundImage={onPickBackgroundImage}
            adjusting={adjustingBackground}
            onAdjustingChange={onAdjustingBackgroundChange}
            onCommit={commitBackground}
          />,
        )}

        {wrap(
          'logo',
          <details style={{ position: 'relative' }}>
            <summary style={{ cursor: 'pointer', fontSize: '0.85rem' }}>
              {t('slideProps.logo')}
            </summary>
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                zIndex: 100,
                background: 'var(--ed-surface, #fff)',
                border: '1px solid var(--ed-border-strong, #ccc)',
                borderRadius: '4px',
                padding: '0.5rem',
                marginTop: '0.25rem',
                minWidth: '14rem',
                boxShadow:
                  'var(--ed-shadow-menu, 0 2px 8px rgba(0, 0, 0, 0.15))',
              }}
            >
              <LogoField
                key={`logo-${slide.id}`}
                scope="slide"
                logo={authoredLogo}
                logoAlt={authoredLogoAlt}
                inheritedLogo={docDefaults?.logo}
                onPickLogo={onPickLogo}
                onCommit={commitLogo}
              />
            </div>
          </details>,
        )}

        {wrap(
          'style',
          <ThemePopover label={t('slideProps.slideStyle')} maxHeight="20rem">
            <TokenFieldGrid
              style={authoredStyle}
              onFieldChange={commitStyleToken}
              swatches={styleSwatches}
              exclude={['bg']}
              scopeKey={slide.id}
            />
          </ThemePopover>,
        )}
      </fieldset>
    </form>
  );
}
