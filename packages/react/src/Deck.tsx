/**
 * The official React renderer entry (react.md §2). Renders a parsed `Deck` (or
 * Markdown source parsed via `@emiljs/core.parse`) to the identical contract
 * DOM the vanilla emitter produces (DESIGN 5.5): one `.emiljs` container
 * carrying `data-mode`/`lang`/`dir`/`tabindex`, a first-child visually-hidden
 * live region, then one `<section>` per slide (SPEC A1/A2/A7).
 *
 * M4.a scope is static render parity; deck-mode behavior (nav/fragments/timed)
 * and live-edit reconciliation land in M4.b/M4.c.
 */
import { useMemo } from 'react';
import type { Deck as DeckModel, Mode } from '@emiljs/core';
import { containerStyleEntries, parse } from '@emiljs/core';
import { Slide } from './Slide.js';
import { styleObject } from './style.js';

export interface DeckProps {
  /** Markdown source (parsed via `@emiljs/core.parse`) or a pre-parsed `Deck`. */
  source: string | DeckModel;
  /** Render mode; defaults to `scroll` (the static baseline). */
  mode?: Mode;
  /** Trusted (false, default) passes raw HTML; sanitizing applies an allowlist. */
  sanitize?: boolean;
}

export function Deck({
  source,
  mode = 'scroll',
  sanitize = false,
}: DeckProps): React.JSX.Element {
  const deck = useMemo(
    () => (typeof source === 'string' ? parse(source) : source),
    [source],
  );

  const lang = deck.frontmatter.lang ?? 'en';
  const dir = deck.frontmatter.dir ?? 'ltr';
  const total = deck.slides.length;

  return (
    <div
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
    </div>
  );
}
