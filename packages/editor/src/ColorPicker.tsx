/**
 * The one color picker every editor color input uses (issue #472): a swatch
 * button that opens a popover with a color wheel (hue by angle, saturation by
 * radius) plus a brightness slider, a hex field, the active theme's preset
 * swatches plus an always-present Flexoki row (issue #383), recent colors
 * (issue #175) and, where the browser has the `EyeDropper` API, an eyedropper
 * (issue #174). Values are always written as `#rrggbb`.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  cssToHex,
  hexToHsv,
  hsvToHex,
  normalizeHex,
  type Hsv,
} from './colorMath.js';
import { addRecentColor, useRecentColors } from './recentColors.js';
import { FLEXOKI_GRID, FLEXOKI_SHADES } from './flexoki.js';
import { FALLBACK_SWATCHES } from './themeSwatches.js';

interface EyeDropperApi {
  open(): Promise<{ sRGBHex: string }>;
}
type EyeDropperCtor = new () => EyeDropperApi;

const WHEEL = 150;

export interface ColorPickerProps {
  /** Accessible name for the trigger (and the popover). */
  label: string;
  /** The current color; anything that is not hex shows as unset. */
  value: string | undefined;
  /** Called with a `#rrggbb` color on every change. */
  onChange: (hex: string) => void;
  /** Preset swatches (usually `useThemeSwatches`); defaults to Flexoki. */
  swatches?: string[];
  disabled?: boolean;
  /** Mark the trigger and popover `data-emiljs-keep-editing`, so opening the picker does not end an inline text edit. */
  keepEditing?: boolean;
  /** Fired when the trigger is pressed, before focus moves (to save a text selection). */
  onTriggerPress?: () => void;
  /** Trigger swatch size (CSS length). */
  size?: string;
}

export function ColorPicker({
  label,
  value,
  onChange,
  swatches = FALLBACK_SWATCHES,
  disabled,
  keepEditing,
  onTriggerPress,
  size = '1.4rem',
}: ColorPickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const lastPicked = useRef<string | null>(null);
  const keep = keepEditing ? { 'data-emiljs-keep-editing': '' } : {};

  const normalized = value ? cssToHex(value) : null;

  function close(): void {
    setOpen(false);
    if (lastPicked.current) addRecentColor(lastPicked.current);
    lastPicked.current = null;
  }

  function pick(hex: string): void {
    lastPicked.current = hex;
    onChange(hex);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const t = triggerRef.current?.getBoundingClientRect();
    const p = popRef.current?.getBoundingClientRect();
    if (!t) return;
    const w = p?.width ?? 200;
    const h = p?.height ?? 300;
    // Beside the trigger when there is room, so the popover never covers
    // the triggers stacked above or below it (a gradient's stop rows);
    // otherwise below it.
    const vTop = Math.max(4, Math.min(t.top, window.innerHeight - h - 4));
    let left: number;
    let top: number;
    if (t.right + 6 + w <= window.innerWidth) {
      left = t.right + 6;
      top = vTop;
    } else {
      left = Math.max(4, Math.min(t.left, window.innerWidth - w - 4));
      top =
        t.bottom + 4 + h > window.innerHeight
          ? Math.max(4, t.top - h - 4)
          : t.bottom + 4;
    }
    setPos({ top, left });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (popRef.current?.contains(n) || triggerRef.current?.contains(n))
        return;
      close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        {...keep}
        onMouseDown={(e) => {
          onTriggerPress?.();
          // WebKit does not focus a button on click, so focus would fall to
          // the body and end an inline text edit; keep it where it is, as
          // the toolbar's other buttons do.
          if (keepEditing) e.preventDefault();
        }}
        onFocus={onTriggerPress}
        onClick={() => (open ? close() : setOpen(true))}
        style={{
          width: size,
          height: size,
          padding: 0,
          border: '1px solid #999',
          borderRadius: '3px',
          cursor: disabled ? 'default' : 'pointer',
          background:
            normalized ??
            'repeating-conic-gradient(#ccc 0% 25%, #fff 0% 50%) 0 0 / 8px 8px',
        }}
      />
      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label={`${label} picker`}
            {...keep}
            onMouseDown={(e) => {
              // Keep focus (and any text selection) where it was, except
              // for the hex field which needs it.
              if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
            }}
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              zIndex: 1000,
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              background: 'var(--ed-surface, #fff)',
              border: '1px solid var(--ed-border-strong, #ccc)',
              borderRadius: '6px',
              padding: '0.6rem',
              boxShadow: 'var(--ed-shadow-menu, 0 4px 14px rgba(0, 0, 0, 0.2))',
              color: 'var(--ed-text, #222)',
              fontSize: '0.8rem',
            }}
          >
            <PickerBody
              label={label}
              value={normalized}
              swatches={swatches}
              onPick={pick}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

function PickerBody({
  label,
  value,
  swatches,
  onPick,
}: {
  label: string;
  value: string | null;
  swatches: string[];
  onPick: (hex: string) => void;
}): React.JSX.Element {
  const [hsv, setHsv] = useState<Hsv>(
    () => (value && hexToHsv(value)) || { h: 0, s: 0, v: 0 },
  );
  const [hexText, setHexText] = useState(value ?? '');
  const recents = useRecentColors();
  const wheelRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingV = useRef(false);
  const Eye = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;

  // Adopt an outside change (a preset, the eyedropper) without losing the
  // hue the wheel is showing when the color is grey or black.
  useEffect(() => {
    if (value && value !== hsvToHex(hsv)) {
      const next = hexToHsv(value);
      if (next) {
        setHsv((cur) => ({
          h: next.s === 0 || next.v === 0 ? cur.h : next.h,
          s: next.s,
          v: next.v,
        }));
      }
    }
    if (value) setHexText(value);
  }, [value]);

  function commit(next: Hsv): void {
    setHsv(next);
    const hex = hsvToHex(next);
    setHexText(hex);
    onPick(hex);
  }

  function fromPointer(e: React.PointerEvent): void {
    const r = wheelRef.current!.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const h = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
    const s = Math.min(1, Math.hypot(dx, dy) / (r.width / 2));
    commit({ h, s, v: hsv.v || 1 });
  }

  function fromTrack(e: React.PointerEvent): void {
    const r = trackRef.current!.getBoundingClientRect();
    const v = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    commit({ ...hsv, v });
  }

  const rad = (hsv.h * Math.PI) / 180;
  const knobX = WHEEL / 2 + Math.sin(rad) * hsv.s * (WHEEL / 2);
  const knobY = WHEEL / 2 - Math.cos(rad) * hsv.s * (WHEEL / 2);
  const current = hsvToHex(hsv);

  return (
    <>
      <div
        ref={wheelRef}
        role="slider"
        aria-label={`${label} hue and saturation`}
        aria-valuetext={current}
        tabIndex={0}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          fromPointer(e);
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e)}
        onPointerUp={() => (dragging.current = false)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 2;
          if (e.key === 'ArrowRight')
            commit({ ...hsv, h: (hsv.h + step) % 360 });
          else if (e.key === 'ArrowLeft')
            commit({ ...hsv, h: (hsv.h - step + 360) % 360 });
          else if (e.key === 'ArrowUp')
            commit({ ...hsv, s: Math.min(1, hsv.s + step / 100) });
          else if (e.key === 'ArrowDown')
            commit({ ...hsv, s: Math.max(0, hsv.s - step / 100) });
          else return;
          e.preventDefault();
        }}
        style={{
          position: 'relative',
          width: WHEEL,
          height: WHEEL,
          borderRadius: '50%',
          touchAction: 'none',
          cursor: 'crosshair',
          alignSelf: 'center',
          background:
            'radial-gradient(circle closest-side, #fff, transparent), conic-gradient(red, yellow, lime, cyan, blue, magenta, red)',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: '50%',
            background: '#000',
            opacity: 1 - hsv.v,
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: knobX - 6,
            top: knobY - 6,
            width: 12,
            height: 12,
            borderRadius: '50%',
            border: '2px solid #fff',
            boxShadow: '0 0 0 1px #000',
            background: current,
            pointerEvents: 'none',
          }}
        />
      </div>
      {/* A div, not <input type="range">: a native range takes focus on press,
          which ends an inline text edit in WebKit; this one never does. */}
      <div
        ref={trackRef}
        role="slider"
        aria-label={`${label} brightness`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.v * 100)}
        tabIndex={0}
        onPointerDown={(e) => {
          draggingV.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          fromTrack(e);
        }}
        onPointerMove={(e) => draggingV.current && fromTrack(e)}
        onPointerUp={() => (draggingV.current = false)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 10 : 2;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp')
            commit({ ...hsv, v: Math.min(1, hsv.v + step / 100) });
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown')
            commit({ ...hsv, v: Math.max(0, hsv.v - step / 100) });
          else return;
          e.preventDefault();
        }}
        style={{
          position: 'relative',
          height: 14,
          borderRadius: 7,
          touchAction: 'none',
          cursor: 'pointer',
          background: `linear-gradient(to right, #000, ${hsvToHex({ ...hsv, v: 1 })})`,
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -1,
            left: `calc(${hsv.v * 100}% - 8px)`,
            width: 16,
            height: 16,
            borderRadius: '50%',
            border: '2px solid #fff',
            boxShadow: '0 0 0 1px #000',
            background: current,
            pointerEvents: 'none',
          }}
        />
      </div>
      <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
        <input
          type="text"
          aria-label={`${label} hex`}
          spellCheck={false}
          value={hexText}
          onChange={(e) => {
            setHexText(e.target.value);
            const hex = normalizeHex(e.target.value);
            const next = hex && hexToHsv(hex);
            if (hex && next) {
              setHsv((cur) => ({
                h: next.s === 0 || next.v === 0 ? cur.h : next.h,
                s: next.s,
                v: next.v,
              }));
              onPick(hex);
            }
          }}
          onBlur={() => setHexText(value ?? current)}
          style={{ width: '5.5rem', fontFamily: 'monospace' }}
        />
        {Eye && (
          <button
            type="button"
            aria-label={`${label} eyedropper`}
            title="Pick a color from the screen"
            onClick={() => {
              new Eye()
                .open()
                .then((r) => {
                  const hex = normalizeHex(r.sRGBHex);
                  if (hex) onPick(hex);
                })
                .catch(() => {
                  // user cancelled
                });
            }}
          >
            Eyedropper
          </button>
        )}
      </div>
      {swatches !== FALLBACK_SWATCHES && (
        <SwatchRow title="Theme" colors={swatches} onPick={onPick} />
      )}
      <FlexokiGrid onPick={onPick} />
      {recents.length > 0 && (
        <SwatchRow title="Recent" colors={recents} onPick={onPick} />
      )}
    </>
  );
}

function SwatchRow({
  title,
  colors,
  onPick,
}: {
  title: string;
  colors: string[];
  onPick: (hex: string) => void;
}): React.JSX.Element {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
      <span style={{ fontSize: '0.7rem', color: 'var(--ed-text-muted, #666)' }}>
        {title}
      </span>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.2rem',
          maxWidth: WHEEL,
        }}
      >
        {colors.map((c, i) => (
          <button
            // Index keys: distinct theme tokens can resolve to the same color.
            key={i}
            type="button"
            aria-label={`${title === 'Recent' ? 'Recent' : 'Swatch'} ${c}`}
            onClick={() => {
              const hex = cssToHex(c);
              if (hex) onPick(hex);
            }}
            style={{
              width: '1.2rem',
              height: '1.2rem',
              padding: 0,
              border: '1px solid #ccc',
              background: c,
              cursor: 'pointer',
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** The Flexoki grid: a row per hue, the shades light to dark. */
function FlexokiGrid({
  onPick,
}: {
  onPick: (hex: string) => void;
}): React.JSX.Element {
  const cell = (name: string, c: string) => (
    <button
      key={name}
      type="button"
      aria-label={`Flexoki ${name} ${c}`}
      title={name}
      onClick={() => onPick(c)}
      style={{
        width: '100%',
        aspectRatio: '1',
        padding: 0,
        border: 'none',
        outline: '1px solid rgba(0, 0, 0, 0.12)',
        outlineOffset: -1,
        background: c,
        cursor: 'pointer',
      }}
    />
  );
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
      <span style={{ fontSize: '0.7rem', color: 'var(--ed-text-muted, #666)' }}>
        Flexoki
      </span>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${FLEXOKI_SHADES.length}, 1.1rem)`,
          gap: 1,
        }}
      >
        {FLEXOKI_GRID.flatMap(({ hue, colors }) =>
          colors.map((c, i) => cell(`${hue} ${FLEXOKI_SHADES[i]}`, c)),
        )}
      </div>
    </div>
  );
}
