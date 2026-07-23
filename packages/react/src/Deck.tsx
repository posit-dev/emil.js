/**
 * The official React renderer entry (react.md §2). Renders a parsed `Deck` (or
 * Markdown source parsed via `@emiljs/core.parse`) to the identical contract
 * DOM the vanilla emitter produces (DESIGN 5.5): one `.emiljs` container
 * carrying `data-mode`/`lang`/`dir`/`tabindex`, a first-child visually-hidden
 * live region, then one `<section>` per slide (SPEC A1/A2/A7).
 *
 * In `mode="deck"` a controller (`useDeckController`) upgrades the container to
 * deck mode and drives navigation with the *same* logic `@emiljs/runtime` uses,
 * so a React-hosted deck behaves identically to a vanilla one; scroll/print stay
 * the static artifact. Live-edit reconciliation (`onChange`) lands in M4.c.
 */
import { useMemo, useRef } from 'react';
import type { Deck as DeckModel, Mode } from '@emiljs/core';
import { containerStyleEntries, parse } from '@emiljs/core';
import { CONTROL_CLASS, type RuntimeOptions } from '@emiljs/runtime';
import { DeckContext, type EmilDeckContext } from './context.js';
import { Slide } from './Slide.js';
import { styleObject } from './style.js';
import { useDeckController } from './useDeckController.js';

export interface DeckProps {
  /** Markdown source (parsed via `@emiljs/core.parse`) or a pre-parsed `Deck`. */
  source: string | DeckModel;
  /** Render mode; defaults to `scroll` (the static baseline). */
  mode?: Mode;
  /** Deck-mode runtime options (nav window, transition, autoplay, loop). */
  options?: RuntimeOptions;
  /** Trusted (false, default) passes raw HTML; sanitizing applies an allowlist. */
  sanitize?: boolean;
}

export function Deck({
  source,
  mode = 'scroll',
  options = {},
  sanitize = false,
}: DeckProps): React.JSX.Element {
  const deck = useMemo(
    () => (typeof source === 'string' ? parse(source) : source),
    [source],
  );

  const lang = deck.frontmatter.lang ?? 'en';
  const dir = deck.frontmatter.dir ?? 'ltr';
  const total = deck.slides.length;

  const rootRef = useRef<HTMLDivElement>(null);
  const deckMode = mode === 'deck';
  const controller = useDeckController(rootRef, total, deckMode, options);

  const ctx: EmilDeckContext = {
    index: controller.state.index,
    step: controller.state.step,
    total: controller.total,
    steps: controller.steps,
    go: controller.go,
    next: controller.next,
    prev: controller.prev,
    nextStep: controller.nextStep,
    prevStep: controller.prevStep,
  };

  return (
    <DeckContext.Provider value={ctx}>
      <div
        ref={rootRef}
        className="emiljs"
        data-mode={mode}
        lang={lang}
        dir={dir}
        tabIndex={0}
        style={styleObject(containerStyleEntries(deck))}
      >
        <div className="emiljs-live" aria-live="polite" aria-atomic="true" />
        {deck.slides.map((slide, i) => (
          <Slide
            key={slide.id}
            slide={slide}
            index={i}
            total={total}
            sanitize={sanitize}
          />
        ))}
        {deckMode && controller.autoplayActive && (
          <button
            type="button"
            className={CONTROL_CLASS}
            aria-label={
              controller.paused ? 'Resume auto-advance' : 'Pause auto-advance'
            }
            onClick={controller.toggleAutoplay}
          >
            {controller.paused ? 'Play' : 'Pause'}
          </button>
        )}
      </div>
    </DeckContext.Provider>
  );
}
