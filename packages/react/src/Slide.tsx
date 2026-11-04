/**
 * Renders a single parsed `Slide` to the contract `<section>` (SPEC A6/A7).
 * Structural mapping (classes, variant, style entries, aria-label) comes from
 * the shared `@emiljs/core` render helpers, so this cannot drift from the
 * string emitter. Only the *shape* (JSX vs string) is React-native; the
 * Markdown body reuses core's one CommonMark render, injected as inner HTML
 * rather than reimplemented (react.md §3).
 *
 * Memoized on its props: deck-mode navigation changes container state, not slide
 * props, so a nav step re-renders no slide. That keeps the injected inner HTML
 * (and the step/media attributes the deck controller applies imperatively
 * over it) stable, and gives M4.c its subtree-isolation guarantee for free.
 */
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { enhanceTabsets } from '@emiljs/runtime';
import type {
  CalloutDefaults,
  ExtensionRegistry,
  NotesMode,
  Slide as SlideModel,
} from '@emiljs/core';
import {
  IFRAME_SANDBOX,
  backgroundMedia,
  footerContent,
  isDefaultCurrentSlide,
  logoContent,
  renderMarkdown,
  slideAriaLabel,
  slideClasses,
  slideStyleEntries,
  slideVariant,
} from '@emiljs/core';
import { styleObject } from './style.js';

export interface SlideProps {
  slide: SlideModel;
  /** 0-based position within the deck (drives the aria-label). */
  index: number;
  /** Total slide count in the deck (drives the aria-label). */
  total: number;
  /** Deck-level `lang`, used to format this slide's `date: "auto"` (SPEC A24) when the slide doesn't override `lang` itself. */
  deckLang: string;
  /** Trusted (false, default) passes raw HTML; sanitizing applies an allowlist. */
  sanitize?: boolean;
  /** Deck-wide `callout-appearance` / `callout-icon` defaults (SPEC A39); primitives so the memo stays stable. */
  calloutAppearance?: CalloutDefaults['appearance'];
  calloutIcon?: boolean;
  /** Deck-wide speaker-notes mode (SPEC A42): `notes: false` strips, `show-notes` shows. */
  notes?: NotesMode;
  /** The deck's extensions (a registry from `createExtensionRegistry`): their fences, hooks and markdown-it rules render here too. */
  extensions?: ExtensionRegistry;
  /** Build the clickable tab bar over a tabset (SPEC A40). On by default; `<Deck>` turns it off outside deck mode, where the artifact stays static like the vanilla one. */
  tabs?: boolean;
}

export const Slide = memo(function Slide({
  slide,
  index,
  total,
  deckLang,
  sanitize = false,
  calloutAppearance,
  calloutIcon,
  notes,
  extensions,
  tabs = true,
}: SlideProps): React.JSX.Element {
  const variant = slideVariant(slide);
  const footer = footerContent(
    slide,
    index,
    total,
    slide.config.lang ?? deckLang,
  );
  const logo = logoContent(slide);
  const bg = backgroundMedia(slide);
  const html = useMemo(
    () =>
      renderMarkdown(
        slide.source,
        sanitize,
        variant,
        undefined,
        { appearance: calloutAppearance, icon: calloutIcon, notes },
        extensions,
      ),
    [
      slide.source,
      sanitize,
      variant,
      calloutAppearance,
      calloutIcon,
      notes,
      extensions,
    ],
  );
  // Tabsets (SPEC A40) arrive as static stacked panels; build the clickable
  // tablist over them, the same enhancement the vanilla runtime applies. The
  // surface's children are injected HTML React never diffs, so mutating them is
  // safe, and the effect re-runs (resetting to the first tab) when the HTML changes.
  const surfaceRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    return tabs && surface ? enhanceTabsets(surface) : undefined;
  }, [html, tabs]);
  return (
    <section
      className={slideClasses(slide).join(' ')}
      id={slide.id}
      data-emiljs-current={isDefaultCurrentSlide(index) ? '' : undefined}
      data-variant={variant ?? undefined}
      data-emiljs-hidden={slide.config.hidden ? 'true' : undefined}
      lang={slide.config.lang ?? undefined}
      dir={slide.config.dir ?? undefined}
      style={styleObject(slideStyleEntries(slide))}
      aria-roledescription="slide"
      aria-label={slideAriaLabel(index, total)}
    >
      {/* `div.emiljs-bg` (SPEC A37) is the background video/iframe layer, the
          first child, before the surface -- must match @emiljs/core's
          `emit.ts` exactly (DESIGN 5.5). */}
      {bg && (
        <div className="emiljs-bg" aria-hidden="true">
          {bg.kind === 'video' ? (
            <video src={bg.src} autoPlay muted loop playsInline tabIndex={-1} />
          ) : (
            <iframe
              src={bg.src}
              title=""
              sandbox={IFRAME_SANDBOX}
              tabIndex={-1}
            />
          )}
        </div>
      )}
      {/* The one generated (non-authored) element inside a slide, carrying
          the authored content at the fixed basis so it can be geometrically
          `transform: scale`'d as a unit (base.css; SPEC A9 permits this one
          surface, parallel to the A7 live region) -- must match @emiljs/core's
          `emit.ts` exactly, or the two renderers' DOM shape drifts (DESIGN 5.5). */}
      <div
        ref={surfaceRef}
        className="emiljs-surface"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {/* `.emiljs-footer` (SPEC A24) is a sibling of the surface, not nested
          in it: footer/date/slide-number chrome is real-pixel slide
          furniture, not `transform: scale`'d authored content -- must match
          @emiljs/core's `emit.ts` exactly (DESIGN 5.5). */}
      {footer && (
        <div className="emiljs-footer">
          {footer.text != null && (
            <span className="emiljs-footer-text">{footer.text}</span>
          )}
          {footer.date != null && (
            <span className="emiljs-footer-date">{footer.date}</span>
          )}
          {footer.number != null && (
            <span className="emiljs-slide-number">{footer.number}</span>
          )}
        </div>
      )}
      {/* `img.emiljs-logo` (SPEC A30) is a sibling of the surface, after the
          footer, not nested in it: logo chrome is real-pixel slide furniture,
          not `transform: scale`'d authored content -- must match
          @emiljs/core's `emit.ts` exactly (DESIGN 5.5). */}
      {logo && (
        <img
          className="emiljs-logo"
          src={logo.src}
          alt={logo.alt}
          fetchPriority="low"
        />
      )}
    </section>
  );
});
