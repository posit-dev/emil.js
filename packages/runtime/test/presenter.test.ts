import { Window as HappyWindow } from 'happy-dom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { enhance } from '../src/deck.js';
import { openPresenter, type PresenterHost } from '../src/presenter.js';
import { stepCount } from '../src/steps/plan.js';
import { navNextStep, navPrevStep } from '../src/index.js';
import { getSlides } from '../src/dom.js';
import { cleanup, makeDeck, press } from './support.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const popupWindow = (): Window & typeof globalThis =>
  new HappyWindow({ url: 'about:blank' }) as unknown as Window &
    typeof globalThis;

/** Add a speaker-notes aside (SPEC A42) to slide `i`. */
function addNotes(root: HTMLElement, i: number, html: string): void {
  const aside = document.createElement('aside');
  aside.className = 'emiljs-notes';
  aside.setAttribute('hidden', 'hidden');
  aside.innerHTML = html;
  root.querySelectorAll('section.slide')[i]!.append(aside);
}

/** A host over a plain nav state, like the vanilla deck's but without the deck. */
function hostFor(root: HTMLElement) {
  const slides = getSlides(root);
  let state = { index: 0, step: 0 };
  const config = () => ({
    total: slides.length,
    loop: false,
    stepsAt: (i: number) => stepCount(slides[i]!),
  });
  const host: PresenterHost = {
    root,
    state: () => state,
    config,
    actions: {
      go: vi.fn((i: number) => (state = { index: i, step: 0 })),
      next: vi.fn(),
      prev: vi.fn(),
      nextStep: vi.fn(() => (state = navNextStep(state, config()))),
      prevStep: vi.fn(() => (state = navPrevStep(state, config()))),
    },
  };
  return { host, set: (s: typeof state) => (state = s) };
}

const text = (win: Window, selector: string) =>
  win.document.querySelector(selector)?.textContent ?? '';

describe('presenter view', () => {
  test('shows the counter, a clone of the current slide and its notes', () => {
    const root = makeDeck({ count: 3 });
    addNotes(root, 0, '<p>Say <strong>this</strong>.</p>');
    const popup = popupWindow();
    const { host } = hostFor(root);

    const presenter = openPresenter(host, { open: () => popup });

    expect(presenter?.isOpen).toBe(true);
    expect(text(popup, '.pv-count')).toBe('Slide 1 of 3');
    expect(
      popup.document.querySelector('.pv-current .slide h1')?.textContent,
    ).toBe('Slide 1');
    // The aside's children, not the hidden aside itself.
    expect(popup.document.querySelector('.pv-notes strong')?.textContent).toBe(
      'this',
    );
    expect(popup.document.querySelector('.pv-notes aside')).toBeNull();
    // The real slide is untouched.
    expect(
      root.querySelector('aside.emiljs-notes')?.hasAttribute('hidden'),
    ).toBe(true);
  });

  test('says so when a slide has no notes, and joins several blocks', () => {
    const root = makeDeck({ count: 2 });
    addNotes(root, 1, '<p>One.</p>');
    addNotes(root, 1, '<p>Two.</p>');
    const popup = popupWindow();
    const { host, set } = hostFor(root);
    const presenter = openPresenter(host, { open: () => popup })!;

    expect(text(popup, '.pv-notes')).toBe('No notes for this slide.');

    set({ index: 1, step: 0 });
    presenter.update();
    expect(text(popup, '.pv-count')).toBe('Slide 2 of 2');
    const paragraphs = [...popup.document.querySelectorAll('.pv-notes p')].map(
      (p) => p.textContent,
    );
    expect(paragraphs).toEqual(['One.', 'Two.']);
    expect(popup.document.querySelector('.pv-notes hr')).not.toBeNull();
  });

  test('the next preview is the next step first, then the next slide', () => {
    const root = makeDeck({ count: 3, steps: { 0: 1 } });
    const popup = popupWindow();
    const { host, set } = hostFor(root);
    const presenter = openPresenter(host, { open: () => popup })!;
    const nextFrame = () =>
      popup.document.querySelector<HTMLElement>('.pv-next .pv-frame')!;

    // Slide 1 has one step, so the next click stays on it.
    expect(nextFrame().dataset.preview).toBe('0:1');
    set({ index: 0, step: 1 });
    presenter.update();
    expect(nextFrame().dataset.preview).toBe('1:0');
    expect(nextFrame().querySelector('h1')?.textContent).toBe('Slide 2');
  });

  test('steps beyond the previewed step are hidden in the clone', () => {
    const root = makeDeck({ count: 1, steps: { 0: 2 } });
    const popup = popupWindow();
    const { host } = hostFor(root);
    openPresenter(host, { open: () => popup });

    const hidden = popup.document.querySelectorAll(
      '.pv-current [data-step][data-emiljs-step-state="before"]',
    );
    expect(hidden).toHaveLength(2);
  });

  test('the next click and the clone follow the step plan: a shared number is one click, a multi-step element is several', () => {
    const root = makeDeck({ count: 3 });
    const slideAt = (i: number) => root.querySelectorAll('section.slide')[i]!;
    slideAt(0).insertAdjacentHTML(
      'beforeend',
      '<p data-step data-step-at="1" id="a">a</p><p data-step data-step-at="1" id="b">b</p><p data-step id="c">c</p>',
    );
    slideAt(1).insertAdjacentHTML(
      'beforeend',
      '<p data-step data-step-count="2" id="m">m</p>',
    );
    const popup = popupWindow();
    const { host, set } = hostFor(root);
    const presenter = openPresenter(host, { open: () => popup })!;
    const next = () =>
      popup.document.querySelector<HTMLElement>('.pv-next .pv-frame')!.dataset
        .preview;
    const clone = (id: string) =>
      popup.document
        .querySelector(`.pv-current #${id}`)
        ?.getAttribute('data-emiljs-step-state');

    // Slide 1 has two steps (a and b together, then c), so two clicks stay on it.
    expect(next()).toBe('0:1');
    set({ index: 0, step: 1 });
    presenter.update();
    expect(next()).toBe('0:2');
    expect([clone('a'), clone('b'), clone('c')]).toEqual([
      'current',
      'current',
      'before',
    ]);
    set({ index: 0, step: 2 });
    presenter.update();
    expect(next()).toBe('1:0');

    // Slide 2 has one element over two steps: two clicks, then on.
    set({ index: 1, step: 0 });
    presenter.update();
    expect(next()).toBe('1:1');
    set({ index: 1, step: 1 });
    presenter.update();
    expect(next()).toBe('1:2');
    expect(clone('m')).toBe('current');
    set({ index: 1, step: 2 });
    presenter.update();
    expect(next()).toBe('2:0');
  });

  test('the last slide says it is the end of the deck', () => {
    const root = makeDeck({ count: 2 });
    const popup = popupWindow();
    const { host, set } = hostFor(root);
    const presenter = openPresenter(host, { open: () => popup })!;
    set({ index: 1, step: 0 });
    presenter.update();
    expect(text(popup, '.pv-next')).toContain('End of deck');
  });

  test('previews drop embeds and background layers', () => {
    const root = makeDeck({ count: 1 });
    const slide = root.querySelector('section.slide')!;
    slide.insertAdjacentHTML(
      'afterbegin',
      '<div class="emiljs-bg"><video src="x.mp4" autoplay></video></div>',
    );
    slide.insertAdjacentHTML('beforeend', '<iframe title="embed"></iframe>');
    const popup = popupWindow();
    openPresenter(hostFor(root).host, { open: () => popup });
    const clone = popup.document.querySelector('.pv-current')!;
    expect(clone.querySelector('.emiljs-bg, iframe, video')).toBeNull();
    // The deck's own slide keeps them.
    expect(root.querySelector('iframe')).not.toBeNull();
  });

  test('keys and buttons in the popup navigate through the host', () => {
    const root = makeDeck({ count: 3 });
    const popup = popupWindow();
    const { host } = hostFor(root);
    openPresenter(host, { open: () => popup });
    const body = popup.document.body;

    body.dispatchEvent(
      new popup.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
    );
    expect(host.actions.nextStep).toHaveBeenCalledTimes(1);
    body.dispatchEvent(
      new popup.KeyboardEvent('keydown', { key: 'End', bubbles: true }),
    );
    expect(host.actions.go).toHaveBeenCalledWith(2);

    const buttons = [
      ...popup.document.querySelectorAll<HTMLElement>('.pv-actions button'),
    ];
    buttons[0]!.click();
    expect(host.actions.prevStep).toHaveBeenCalled();
  });

  test('the overview lists slides, jumps on click, and skips hidden ones', () => {
    const root = makeDeck({ count: 3 });
    root
      .querySelectorAll('section.slide')[1]!
      .setAttribute('data-emiljs-hidden', 'true');
    const popup = popupWindow();
    const { host } = hostFor(root);
    openPresenter(host, { open: () => popup });

    const overview = popup.document.querySelector<HTMLElement>('.pv-overview')!;
    expect(overview.hidden).toBe(true);
    popup.document
      .querySelectorAll<HTMLElement>('.pv-actions button')[2]!
      .click();
    expect(overview.hidden).toBe(false);

    const thumbs = [
      ...popup.document.querySelectorAll<HTMLElement>('.pv-thumb'),
    ];
    expect(thumbs.map((t) => t.dataset.index)).toEqual(['0', '2']);
    thumbs[1]!.click();
    expect(host.actions.go).toHaveBeenCalledWith(2);
    expect(overview.hidden).toBe(true);
  });

  test('a blocked popup returns null instead of throwing', () => {
    const root = makeDeck({ count: 1 });
    expect(openPresenter(hostFor(root).host, { open: () => null })).toBeNull();
  });

  test('labels can be replaced, and the popup takes the deck language and direction', () => {
    const root = makeDeck({ count: 2 });
    root.setAttribute('lang', 'ar');
    root.setAttribute('dir', 'rtl');
    const popup = popupWindow();
    openPresenter(hostFor(root).host, {
      open: () => popup,
      labels: { slideOf: '{n} / {total}', noNotes: 'Ingen noter.' },
    });
    expect(text(popup, '.pv-count')).toBe('1 / 2');
    expect(text(popup, '.pv-notes')).toBe('Ingen noter.');
    expect(popup.document.documentElement.lang).toBe('ar');
    expect(popup.document.documentElement.dir).toBe('rtl');
  });

  test('close stops the timer, closes the window and reports once', () => {
    vi.useFakeTimers();
    const root = makeDeck({ count: 1 });
    const popup = popupWindow();
    const close = vi.spyOn(popup, 'close');
    const onClose = vi.fn();
    const presenter = openPresenter(hostFor(root).host, {
      open: () => popup,
      onClose,
    })!;
    vi.advanceTimersByTime(3000);
    expect(text(popup, '.pv-timer')).toBe('00:03');

    presenter.close();
    presenter.close();
    expect(presenter.isOpen).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe('presenter view through the deck', () => {
  test('S opens it, and it follows the deck', () => {
    const root = makeDeck({ count: 3 });
    addNotes(root, 1, '<p>Second slide notes.</p>');
    const popup = popupWindow();
    vi.spyOn(window, 'open').mockReturnValue(popup);
    const deck = enhance(root);

    press(root, 's');
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(text(popup, '.pv-count')).toBe('Slide 1 of 3');

    deck.next();
    expect(text(popup, '.pv-count')).toBe('Slide 2 of 3');
    expect(text(popup, '.pv-notes')).toBe('Second slide notes.');
    deck.destroy();
  });

  test('S again brings the open view forward instead of opening another', () => {
    const root = makeDeck({ count: 2 });
    const popup = popupWindow();
    const focus = vi.spyOn(popup, 'focus');
    vi.spyOn(window, 'open').mockReturnValue(popup);
    const deck = enhance(root);
    press(root, 'S');
    press(root, 's');
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalled();
    deck.destroy();
  });

  test('navigating from the popup moves the deck', () => {
    const root = makeDeck({ count: 3 });
    const popup = popupWindow();
    vi.spyOn(window, 'open').mockReturnValue(popup);
    const deck = enhance(root);
    press(root, 's');
    popup.document.body.dispatchEvent(
      new popup.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    expect(deck.index).toBe(1);
    expect(text(popup, '.pv-count')).toBe('Slide 2 of 3');
    deck.destroy();
  });

  test('destroy closes the view, and `presenter: false` leaves S unbound', () => {
    const root = makeDeck({ count: 2 });
    const popup = popupWindow();
    const close = vi.spyOn(popup, 'close');
    const open = vi.spyOn(window, 'open').mockReturnValue(popup);
    const deck = enhance(root);
    press(root, 's');
    deck.destroy();
    expect(close).toHaveBeenCalledTimes(1);

    const root2 = makeDeck({ count: 2 });
    const deck2 = enhance(root2, { presenter: false });
    press(root2, 's');
    expect(open).toHaveBeenCalledTimes(1);
    deck2.destroy();
  });
});
