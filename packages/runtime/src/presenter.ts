/**
 * The presenter view: a second window for the speaker, with the current slide,
 * a preview of what the next click shows, the slide's speaker notes (SPEC A42),
 * an elapsed timer and a clickable slide overview. Isolated from the rest of the
 * runtime (DESIGN 5.9) and framework-neutral: it drives a `PresenterHost`, so
 * the vanilla `Deck` and `@emiljs/react`'s controller share this one module.
 *
 * The popup is opened as a same-origin `about:blank` window, so this module
 * builds and updates its DOM directly. There is no message channel to keep in
 * sync and no server needed, which is what lets it work from a `file://` deck.
 * The opener stays authoritative: a click or key in the popup calls the host's
 * navigation, the host re-renders, and the host calls `update()`.
 *
 * The previews are clones of the deck's own slides, scaled with the same
 * `--emiljs-scale` custom property the slides already use, with media and
 * embeds stripped so the audience's copy is the only one that plays.
 */
import { applyFragmentStep } from './fragments.js';
import { CURRENT_ATTR } from './attrs.js';
import { DEFAULT_BINDINGS, resolveKey } from './keyboard.js';
import { nextStep as navNextStep } from './nav.js';
import type { NavConfig, NavState } from './nav.js';
import { getSlides } from './dom.js';
import type { EmilDeck } from './types.js';

/** What the presenter view needs from whatever owns navigation. */
export interface PresenterHost {
  /** The `.emiljs` container whose slides the view previews. */
  readonly root: HTMLElement;
  /** The current position. */
  state(): NavState;
  /** The navigation config (slide total, fragment counts, skipped slides). */
  config(): NavConfig;
  /** Navigation the popup's keys and buttons call. */
  readonly actions: Pick<
    EmilDeck,
    'go' | 'next' | 'prev' | 'nextStep' | 'prevStep'
  >;
}

/** The view's text, so it can be localized. `{n}` and `{total}` are replaced. */
export interface PresenterLabels {
  title: string;
  current: string;
  next: string;
  notes: string;
  noNotes: string;
  endOfDeck: string;
  slideOf: string;
  elapsed: string;
  resetTimer: string;
  previous: string;
  nextButton: string;
  overview: string;
  closeOverview: string;
}

export const DEFAULT_PRESENTER_LABELS: PresenterLabels = {
  title: 'Presenter view',
  current: 'Current slide',
  next: 'Next',
  notes: 'Notes',
  noNotes: 'No notes for this slide.',
  endOfDeck: 'End of deck',
  slideOf: 'Slide {n} of {total}',
  elapsed: 'Elapsed time',
  resetTimer: 'Reset timer',
  previous: 'Previous',
  nextButton: 'Next',
  overview: 'Overview',
  closeOverview: 'Back to presenter view',
};

export interface PresenterOptions {
  labels?: Partial<PresenterLabels>;
  /** `window.open` features for the popup. */
  features?: string;
  /** Supply the popup window yourself (tests, embedding); skips `window.open`. */
  open?: () => Window | null;
  /** Called once when the view closes, by any route. */
  onClose?: () => void;
}

export interface Presenter {
  readonly isOpen: boolean;
  readonly window: Window;
  /** Re-render from the host's current position. */
  update(): void;
  focus(): void;
  close(): void;
}

const WINDOW_NAME = 'emiljs-presenter';
const DEFAULT_FEATURES = 'popup,width=1180,height=760';
const OVERVIEW_THUMB_PX = 220;

const PRESENTER_CSS = `
html, body { margin: 0; height: 100%; }
.pv { display: grid; grid-template-rows: auto 1fr auto; gap: 0.75rem; box-sizing: border-box; height: 100%; padding: 0.75rem; background: #17181c; color: #ececf0; font: 16px/1.4 system-ui, sans-serif; }
.pv * { box-sizing: border-box; }
.pv-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem; }
.pv-bar > .pv-spacer { flex: 1; }
.pv-timer { font-variant-numeric: tabular-nums; font-size: 1.5rem; }
.pv-main { display: grid; grid-template-columns: 3fr 2fr; grid-template-rows: auto 1fr; gap: 0.75rem; min-height: 0; }
.pv-current { grid-row: 1 / span 2; min-width: 0; }
.pv-next { min-width: 0; }
.pv-notes { min-height: 0; overflow: auto; padding: 0.75rem 1rem; border: 1px solid #3a3c46; border-radius: 6px; font-size: 1.25rem; }
.pv-notes > :first-child { margin-top: 0; }
.pv-notes > hr { border: 0; border-top: 1px solid #3a3c46; }
.pv-empty { color: #a4a7b3; font-style: italic; }
.pv h2 { margin: 0 0 0.4rem; font-size: 0.85rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: #a4a7b3; }
.pv-frame { position: relative; overflow: hidden; width: 100%; border: 1px solid #3a3c46; background: #000; }
.pv-frame > .emiljs { display: block; block-size: auto; overflow: hidden; }
.pv-frame > .emiljs > .slide { margin: 0; }
.pv-end { display: grid; place-items: center; aspect-ratio: 16 / 9; border: 1px dashed #3a3c46; color: #a4a7b3; }
.pv button { padding: 0.45rem 0.9rem; border: 1px solid #5a5d6b; border-radius: 6px; background: #262830; color: inherit; font: inherit; cursor: pointer; }
.pv button:hover { background: #30323c; }
.pv :focus-visible { outline: 2px solid #8ab4ff; outline-offset: 2px; }
.pv-actions { display: flex; gap: 0.5rem; }
.pv-overview { position: fixed; inset: 0; overflow: auto; padding: 1rem; background: #17181c; }
.pv-overview[hidden] { display: none; }
.pv-grid { display: grid; grid-template-columns: repeat(auto-fill, ${OVERVIEW_THUMB_PX}px); gap: 0.75rem; margin-top: 1rem; padding: 0; list-style: none; }
.pv-thumb { display: block; width: ${OVERVIEW_THUMB_PX}px; padding: 0 !important; overflow: hidden; text-align: start; }
.pv-thumb[aria-current='true'] { border-color: #8ab4ff; box-shadow: 0 0 0 2px #8ab4ff; }
.pv-thumb > span { display: block; padding: 0.2rem 0.4rem; font-size: 0.8rem; }
@media (max-width: 760px) { .pv-main { grid-template-columns: 1fr; grid-template-rows: none; } .pv-current { grid-row: auto; } }
`;

function fill(template: string, n: number, total: number): string {
  return template.replace('{n}', String(n)).replace('{total}', String(total));
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** A custom property's numeric value from an element's computed style. */
function numericVar(el: HTMLElement, name: string, fallback: number): number {
  const view = el.ownerDocument.defaultView;
  const raw = view?.getComputedStyle(el).getPropertyValue(name) ?? '';
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Open the presenter view, or return `null` when the browser blocks the popup. */
export function openPresenter(
  host: PresenterHost,
  options: PresenterOptions = {},
): Presenter | null {
  const openerWin = host.root.ownerDocument.defaultView;
  const view = options.open
    ? options.open()
    : (openerWin?.open('', WINDOW_NAME, options.features ?? DEFAULT_FEATURES) ??
      null);
  if (!view) return null;

  const labels: PresenterLabels = {
    ...DEFAULT_PRESENTER_LABELS,
    ...options.labels,
  };
  const doc = view.document;
  const root = host.root;
  const basis = numericVar(root, '--emiljs-basis', 1280);
  const aspect = numericVar(root, '--emiljs-aspect', 16 / 9);
  const slides = (): HTMLElement[] => getSlides(root);

  // --- build the popup's document -----------------------------------------
  doc.documentElement.lang = root.getAttribute('lang') ?? 'en';
  doc.documentElement.dir = root.getAttribute('dir') ?? 'ltr';
  doc.title = labels.title;
  doc.head.replaceChildren();
  // The deck's own styles, so the cloned slides look like the real ones.
  const sheets = root.ownerDocument.querySelectorAll(
    'style, link[rel~="stylesheet"]',
  );
  for (const sheet of sheets) doc.head.appendChild(doc.importNode(sheet, true));
  const own = doc.createElement('style');
  own.textContent = PRESENTER_CSS;
  doc.head.appendChild(own);

  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className?: string,
    text?: string,
  ): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (text: string, onClick: () => void): HTMLButtonElement => {
    const b = el('button', undefined, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  };

  const counter = el('span', 'pv-count');
  counter.setAttribute('aria-live', 'polite');
  const timer = el('span', 'pv-timer', '00:00');
  timer.setAttribute('role', 'timer');
  timer.setAttribute('aria-label', labels.elapsed);
  const clock = el('span', 'pv-clock');
  let startedAt = Date.now();
  const resetBtn = button(labels.resetTimer, () => {
    startedAt = Date.now();
    tick();
  });
  const bar = el('div', 'pv-bar');
  bar.append(counter, timer, resetBtn, el('span', 'pv-spacer'), clock);

  const currentFrame = el('div', 'pv-frame');
  currentFrame.setAttribute('aria-hidden', 'true');
  const currentHeading = el('h2', undefined, labels.current);
  const current = el('section', 'pv-current');
  current.setAttribute('aria-label', labels.current);
  current.append(currentHeading, currentFrame);

  const nextBox = el('div');
  const nextHeading = el('h2', undefined, labels.next);
  const next = el('section', 'pv-next');
  next.setAttribute('aria-label', labels.next);
  next.append(nextHeading, nextBox);

  const notes = el('section', 'pv-notes');
  notes.setAttribute('aria-label', labels.notes);
  notes.tabIndex = 0;

  const main = el('div', 'pv-main');
  main.append(current, next, notes);

  const actions = el('div', 'pv-actions');
  const overviewBtn = button(labels.overview, () => toggleOverview(true));
  actions.append(
    button(labels.previous, () => host.actions.prevStep()),
    button(labels.nextButton, () => host.actions.nextStep()),
    overviewBtn,
  );

  const overview = el('div', 'pv-overview');
  overview.hidden = true;
  overview.setAttribute('role', 'dialog');
  overview.setAttribute('aria-label', labels.overview);
  const backBtn = button(labels.closeOverview, () => toggleOverview(false));
  const grid = el('ul', 'pv-grid');
  overview.append(backBtn, grid);

  const page = el('div', 'pv');
  page.append(bar, main, actions, overview);
  const body = doc.createElement('body');
  body.append(page);
  doc.documentElement.replaceChild(body, doc.body);

  // --- previews ------------------------------------------------------------
  /** A scaled, inert copy of slide `index` at fragment `step`. */
  const preview = (index: number, step: number, scale: number): HTMLElement => {
    const wrap = root.cloneNode(false) as HTMLElement;
    wrap.removeAttribute('id');
    wrap.removeAttribute('tabindex');
    wrap.setAttribute('data-mode', 'scroll');
    const slide = slides()[index]!.cloneNode(true) as HTMLElement;
    slide.removeAttribute(CURRENT_ATTR);
    for (const embed of slide.querySelectorAll('.emiljs-bg, iframe, video')) {
      embed.remove();
    }
    applyFragmentStep(slide, step);
    slide.style.setProperty('--emiljs-scale', String(scale));
    wrap.append(slide);
    return wrap;
  };

  const frameScale = (frame: HTMLElement): number => {
    const width = frame.clientWidth;
    return width > 0 ? width / basis : 0.3;
  };

  const showInFrame = (frame: HTMLElement, index: number, step: number) => {
    frame.style.aspectRatio = String(aspect);
    frame.replaceChildren(preview(index, step, frameScale(frame)));
    frame.dataset.preview = `${index}:${step}`;
  };

  const renderNotes = (index: number) => {
    notes.replaceChildren();
    const found = slides()[index]?.querySelectorAll('.emiljs-notes') ?? [];
    found.forEach((aside, i) => {
      if (i > 0) notes.append(el('hr'));
      for (const child of aside.childNodes) {
        notes.append(doc.importNode(child, true));
      }
    });
    if (!found.length) notes.append(el('p', 'pv-empty', labels.noNotes));
  };

  let shownCurrent = '';
  let shownNext = '';
  let shownNotes = -1;

  const update = () => {
    if (closed) return;
    const state = host.state();
    const config = host.config();
    counter.textContent = fill(labels.slideOf, state.index + 1, config.total);

    const key = `${state.index}:${state.step}`;
    if (key !== shownCurrent) {
      shownCurrent = key;
      showInFrame(currentFrame, state.index, state.step);
    }
    if (state.index !== shownNotes) {
      shownNotes = state.index;
      renderNotes(state.index);
      notes.scrollTop = 0;
    }

    // What the next click shows: another fragment of this slide, else the next slide.
    const upcoming = navNextStep(state, config);
    const upKey =
      upcoming === state ? 'end' : `${upcoming.index}:${upcoming.step}`;
    if (upKey !== shownNext) {
      shownNext = upKey;
      nextBox.replaceChildren();
      if (upcoming === state) {
        nextBox.append(el('div', 'pv-end', labels.endOfDeck));
      } else {
        const frame = el('div', 'pv-frame');
        frame.setAttribute('aria-hidden', 'true');
        nextBox.append(frame);
        showInFrame(frame, upcoming.index, upcoming.step);
      }
    }
    for (const thumb of grid.children) {
      const btn = thumb.firstElementChild as HTMLElement;
      if (Number(btn.dataset.index) === state.index) {
        btn.setAttribute('aria-current', 'true');
      } else btn.removeAttribute('aria-current');
    }
  };

  /** Rescale the previews when the popup is resized. */
  const refit = () => {
    shownCurrent = '';
    shownNext = '';
    update();
  };

  // --- overview ------------------------------------------------------------
  let overviewBuilt = false;
  const buildOverview = () => {
    overviewBuilt = true;
    const scale = OVERVIEW_THUMB_PX / basis;
    slides().forEach((slide, i) => {
      if (slide.hasAttribute('data-emiljs-hidden')) return;
      const item = el('li');
      const thumb = el('button', 'pv-thumb');
      thumb.type = 'button';
      thumb.dataset.index = String(i);
      const heading = slide.querySelector('h1, h2, h3')?.textContent?.trim();
      const label = fill(labels.slideOf, i + 1, slides().length);
      thumb.setAttribute(
        'aria-label',
        heading ? `${label}: ${heading}` : label,
      );
      const frame = el('div', 'pv-frame');
      frame.style.aspectRatio = String(aspect);
      frame.setAttribute('aria-hidden', 'true');
      frame.append(preview(i, 0, scale));
      thumb.append(frame, el('span', undefined, String(i + 1)));
      thumb.addEventListener('click', () => {
        host.actions.go(i);
        toggleOverview(false);
      });
      item.append(thumb);
      grid.append(item);
    });
  };
  const toggleOverview = (open: boolean) => {
    if (open && !overviewBuilt) buildOverview();
    overview.hidden = !open;
    if (open) {
      update();
      (
        grid.querySelector('[aria-current="true"]') as HTMLElement | null
      )?.focus();
    } else overviewBtn.focus();
  };

  // --- keys, timer, lifecycle ---------------------------------------------
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !overview.hidden) {
      e.preventDefault();
      toggleOverview(false);
      return;
    }
    // The overview's buttons own Space and Enter; arrows still navigate.
    // (Compared by tag name: the popup's elements are another realm's classes.)
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
    const action = resolveKey(e, DEFAULT_BINDINGS);
    if (!action || action === 'presenter') return;
    e.preventDefault();
    if (action === 'first') host.actions.go(0);
    else if (action === 'last') host.actions.go(host.config().total - 1);
    else host.actions[action]();
  };
  body.addEventListener('keydown', onKey);

  const tick = () => {
    timer.textContent = formatElapsed(Date.now() - startedAt);
    const now = new Date();
    clock.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  };
  tick();
  const timerId = openerWin?.setInterval(tick, 1000);

  const popup = view as Window & typeof globalThis;
  let resizeObserver: ResizeObserver | undefined;
  if (typeof popup.ResizeObserver === 'function') {
    resizeObserver = new popup.ResizeObserver(refit);
    resizeObserver.observe(main);
  } else view.addEventListener('resize', refit);

  let closed = false;
  const finish = (closeWindow: boolean) => {
    if (closed) return;
    closed = true;
    if (timerId !== undefined) openerWin?.clearInterval(timerId);
    resizeObserver?.disconnect();
    view.removeEventListener('resize', refit);
    view.removeEventListener('pagehide', onPopupGone);
    openerWin?.removeEventListener('pagehide', onOpenerGone);
    if (closeWindow && !view.closed) view.close();
    options.onClose?.();
  };
  const onPopupGone = () => finish(false);
  const onOpenerGone = () => finish(true);
  view.addEventListener('pagehide', onPopupGone);
  openerWin?.addEventListener('pagehide', onOpenerGone);

  update();
  view.focus();

  return {
    get isOpen() {
      return !closed && !view.closed;
    },
    window: view,
    update,
    focus: () => view.focus(),
    close: () => finish(true),
  };
}
