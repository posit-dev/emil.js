/**
 * File > Check Overflow...: lists the blocks that reach past their slide's edge,
 * where `overflow: clip` would crop them (the editor's counterpart of
 * `emiljs build --check`, issue #86). Renders as a child of `<Deck>` so it can
 * read the deck and jump to a slide.
 *
 * The list is a column docked to the right of the canvas, like the source pane
 * (`PaneDock`), so it stays beside the slides while you fix them. It is a
 * snapshot, not live: it shows what the deck measured when it was asked, and a
 * Recheck button measures again after edits.
 *
 * Every slide is laid out at once on an off-screen stage (`overflowcheck.css`),
 * the canvas basis wide with `--emiljs-scale` pinned to 1, rather than reading
 * the live canvas: the canvas shows one slide, at the window's scale, with
 * selection chrome on top. The measuring itself is `findOverflow` from
 * `@emiljs/runtime`, the function the CLI check runs, so the two agree.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { containerStyleEntries } from '@emiljs/core';
import { Slide, useEmilDeck } from '@emiljs/react';
import { findOverflow, OVERFLOW_TOLERANCE_PX } from '@emiljs/runtime';
import type { OverflowFinding } from '@emiljs/runtime';
import { iconFor, labelFor } from './ElementList.js';
import type { UrlResolver } from './storage/adapter.js';
import { resolveFolderImages } from './storage/resolveFolderImages.js';
import './overflowcheck.css';

/** A finding with the block's type as the Elements tab names it ("Image", "Container", ...). */
interface LabelledFinding extends OverflowFinding {
  label: string;
}

/**
 * Name each finding's block the way the Elements tab does: the same
 * `data-emiljs-anchor` lookup in the slide, the same `labelFor`. This reads the
 * stage's DOM, so it has to run before the stage is dropped.
 */
function withLabels(
  stage: HTMLElement,
  findings: OverflowFinding[],
): LabelledFinding[] {
  const slides = stage.querySelectorAll('.emiljs .slide');
  return findings.map((f) => ({
    ...f,
    label: labelFor(
      f.anchor
        ? (slides[f.slide - 1]?.querySelector(
            `[data-emiljs-anchor="${f.anchor}"]`,
          ) ?? null)
        : null,
    ),
  }));
}

/** "84px past the bottom", or "40px past the bottom and 12px past the right". */
export function describePast(past: OverflowFinding['past']): string {
  return (['top', 'right', 'bottom', 'left'] as const)
    .filter((edge) => past[edge] > 0)
    .map((edge) => `${past[edge]}px past the ${edge}`)
    .join(' and ');
}

/** An image that never settles (a dead link) must not hold the check up forever. */
const IMAGE_WAIT_MS = 5000;

/**
 * Wait until the stage's images are loaded, fonts are ready, and it has been
 * laid out. An image has no height until it loads, so measuring early would
 * miss the very figure that runs off the slide. The stage is off-screen, where
 * a `loading="lazy"` image would never start, so those are made eager.
 */
async function settled(getStage: () => HTMLElement | null): Promise<void> {
  const images = Array.from(getStage()?.querySelectorAll('img') ?? []);
  for (const img of images) img.loading = 'eager';
  await Promise.all(
    images
      .filter((img) => !img.complete)
      .map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
            setTimeout(resolve, IMAGE_WAIT_MS);
          }),
      ),
  );
  if (document.fonts?.ready) await document.fonts.ready;
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

export function OverflowCheck({
  request,
  panelEl,
  onRecheck,
  onClose,
  adapter,
}: {
  /** Bumped (a nonce) each time the user asks; `null` while closed. */
  request: number | null;
  /** Portal target inside the dock. */
  panelEl: HTMLDivElement | null;
  /** Measure again (the deck has changed since the list was made). */
  onRecheck: () => void;
  onClose: () => void;
  /** The open folder, if any: what the stage's images resolve through, as on the canvas. */
  adapter: UrlResolver | null;
}): React.JSX.Element | null {
  const { deck, index, go } = useEmilDeck();
  const stageRef = useRef<HTMLDivElement>(null);
  const [findings, setFindings] = useState<LabelledFinding[] | null>(null);

  // Measure once per request, then drop the stage.
  useEffect(() => {
    if (request === null) {
      setFindings(null);
      return;
    }
    let cancelled = false;
    // A repeat request starts over with a fresh stage.
    setFindings(null);
    void (async () => {
      // A folder deck's `<img src="photo.png">` only loads once resolved, and
      // an image that never loads has no height to measure (the canvas does
      // the same pass).
      const stage = stageRef.current;
      if (adapter && stage) await resolveFolderImages(adapter, stage);
      await settled(() => stageRef.current);
    })().then(() => {
      const stage = stageRef.current;
      if (cancelled || !stage) return;
      setFindings(
        withLabels(stage, findOverflow(OVERFLOW_TOLERANCE_PX, stage)),
      );
    });
    return () => {
      cancelled = true;
    };
    // Only a new request re-measures, not every keystroke in the deck.
  }, [request]);

  if (request === null) return null;

  const entries = containerStyleEntries(deck);
  const style = entries.length
    ? (Object.fromEntries(entries) as React.CSSProperties)
    : undefined;
  const lang = deck.frontmatter.lang ?? 'en';

  // Findings arrive in slide order, so each slide's blocks are already adjacent.
  const bySlide = new Map<number, LabelledFinding[]>();
  for (const f of findings ?? []) {
    bySlide.set(f.slide, [...(bySlide.get(f.slide) ?? []), f]);
  }
  const slideCount = bySlide.size;

  return (
    <>
      {findings === null &&
        createPortal(
          <div className="overflow-check-stage" aria-hidden="true">
            <div
              ref={stageRef}
              className="emiljs"
              data-mode="scroll"
              style={{
                ...style,
                height: 'auto',
                blockSize: 'auto',
                overflow: 'visible',
                scrollSnapType: 'none',
              }}
            >
              {deck.slides.map((slide, i) => (
                <Slide
                  key={slide.id}
                  slide={slide}
                  index={i}
                  total={deck.slides.length}
                  deckLang={lang}
                />
              ))}
            </div>
          </div>,
          document.body,
        )}
      {panelEl &&
        createPortal(
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              overflow: 'auto',
              padding: '0.75rem',
              background: 'var(--ed-surface)',
              color: 'var(--ed-text)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <h2 style={{ fontSize: '1rem', margin: 0 }}>Overflow check</h2>
              <span style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  type="button"
                  onClick={onRecheck}
                  disabled={findings === null}
                >
                  Recheck
                </button>
                <button type="button" onClick={onClose}>
                  Close
                </button>
              </span>
            </div>
            {findings === null ? (
              <p role="status" style={{ margin: 0 }}>
                Measuring slides...
              </p>
            ) : findings.length === 0 ? (
              <p style={{ margin: 0 }}>No content runs past a slide edge.</p>
            ) : (
              <>
                <p style={{ margin: 0 }}>
                  {findings.length} block{findings.length === 1 ? '' : 's'} on{' '}
                  {slideCount} slide{slideCount === 1 ? '' : 's'} run past the
                  slide edge, where they are cropped.
                </p>
                {Array.from(bySlide, ([slide, blocks]) => (
                  <section key={slide} aria-label={`Slide ${slide}`}>
                    <h3 style={{ fontSize: '0.9rem', margin: '0 0 0.4rem' }}>
                      <button
                        type="button"
                        aria-current={slide - 1 === index ? 'true' : undefined}
                        style={{
                          font: 'inherit',
                          fontWeight: 600,
                          // An outline, not a border: it takes no room, so
                          // marking the current slide never moves the list.
                          outline:
                            slide - 1 === index
                              ? '2px solid var(--ed-accent)'
                              : undefined,
                          outlineOffset: 1,
                        }}
                        onClick={() => go(slide - 1)}
                      >
                        Slide {slide}
                      </button>{' '}
                      <small style={{ fontWeight: 400 }}>
                        ({blocks.length} block{blocks.length === 1 ? '' : 's'})
                      </small>
                    </h3>
                    <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
                      {blocks.map((f, i) => (
                        <li key={`${i}-${f.anchor ?? f.excerpt}`}>
                          <strong>
                            <span aria-hidden="true">{iconFor(f.label)}</span>{' '}
                            {f.label}
                          </strong>
                          {f.excerpt ? ` "${f.excerpt}"` : ''}
                          <br />
                          <small>{describePast(f.past)}</small>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </>
            )}
          </div>,
          panelEl,
        )}
    </>
  );
}
