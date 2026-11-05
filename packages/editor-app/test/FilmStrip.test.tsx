/**
 * Issue #121 acceptance: the sidebar renders one thumbnail per slide, the
 * current slide's thumbnail is marked active, and clicking another thumbnail
 * jumps the deck to it.
 *
 * Issue #125 acceptance: dragging a thumbnail past a movement threshold
 * reorders the deck (write-back through `moveSlide`/serialize), while a
 * sub-threshold gesture (a plain click) still just navigates.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { serialize } from '@emiljs/core';
import { Deck, useEmilDeck } from '@emiljs/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FilmStrip } from '../src/FilmStrip.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n# Two\n\ntext two\n`;
const SRC_3 = `# One\n\n***\n\n# Two\n\n***\n\n# Three\n`;

function CurrentIndex(): React.JSX.Element {
  const { index } = useEmilDeck();
  return <span data-testid="current-index">{index}</span>;
}

function Harness({
  source,
  onChange,
}: {
  source: string;
  onChange?: (deck: DeckModel) => void;
}): React.JSX.Element {
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setSidebarEl} />
      <Deck source={source} onChange={onChange}>
        <FilmStrip sidebarEl={sidebarEl} />
        <CurrentIndex />
      </Deck>
    </>
  );
}

/** Stubs each thumbnail's rect (jsdom returns all-zero rects) so drag math has something to compare against: thumb `i` occupies `[i * 100, i * 100 + 100)`. */
function stubThumbRects(): void {
  const thumbs = document.querySelectorAll<HTMLElement>('.filmstrip-thumb');
  thumbs.forEach((el, i) => {
    el.getBoundingClientRect = () => ({ top: i * 100, height: 100 }) as DOMRect;
  });
}

describe('FilmStrip', () => {
  beforeEach(() => {
    // jsdom doesn't implement pointer capture; the drag handlers call it
    // unconditionally at pointerdown regardless of whether a gesture ends up
    // past the click threshold.
    Element.prototype.setPointerCapture = vi.fn();
  });

  test('renders a thumbnail per slide, marking the current one active', () => {
    render(<Harness source={SRC} />);

    const thumbs = screen.getAllByRole('listitem');
    expect(thumbs).toHaveLength(2);
    expect(screen.getByLabelText('Slide 1').getAttribute('aria-current')).toBe(
      'true',
    );
    expect(
      screen.getByLabelText('Slide 2').getAttribute('aria-current'),
    ).toBeNull();
  });

  test('clicking a thumbnail jumps the deck to that slide', () => {
    render(<Harness source={SRC} />);

    fireEvent.click(screen.getByLabelText('Slide 2'));

    expect(screen.getByTestId('current-index').textContent).toBe('1');
    expect(screen.getByLabelText('Slide 2').getAttribute('aria-current')).toBe(
      'true',
    );
  });

  test('Add inserts a blank slide after the current one (issue #126)', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '',
      '# Two',
      '# Three',
    ]);
    expect(screen.getByTestId('current-index').textContent).toBe('1');
  });

  test('Duplicate clones the current slide right after it (issue #126)', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.click(screen.getByLabelText('Slide 2'));
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate slide' }));

    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# One',
      '# Two',
      '# Two',
      '# Three',
    ]);
    expect(screen.getByTestId('current-index').textContent).toBe('2');
  });

  test('a slide with speaker notes is labelled and badged (issue #142, SPEC A42)', () => {
    render(
      <Harness
        source={`# One\n\n***\n\n# Two\n\n::: notes\nSay this.\n:::\n`}
      />,
    );
    const withNotes = screen.getByLabelText('Slide 2, has speaker notes');
    expect(withNotes.getAttribute('data-emiljs-has-notes')).toBe('true');
    expect(withNotes.querySelector('.filmstrip-notes-badge')).not.toBeNull();

    const without = screen.getByLabelText('Slide 1');
    expect(without.getAttribute('data-emiljs-has-notes')).toBeNull();
    expect(without.querySelector('.filmstrip-notes-badge')).toBeNull();
  });

  test('Delete is disabled for a locked slide (issue #172)', () => {
    render(
      <Harness source={`# One\n\n***\n\n---\nlocked: true\n---\n\n# Two\n`} />,
    );

    fireEvent.click(screen.getByLabelText('Slide 2, locked'));
    expect(
      (
        screen.getByRole('button', {
          name: 'Delete slide',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  test('Delete removes the current slide, and is disabled for the last remaining one (issue #126)', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.click(screen.getByLabelText('Slide 2'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete slide' }));

    expect(serialize(onChange.mock.calls[0]![0])).toBe('# One\n\ntext one\n');
    expect(screen.getByTestId('current-index').textContent).toBe('0');
    expect(
      (
        screen.getByRole('button', {
          name: 'Delete slide',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  test('right-click menu duplicates or deletes the right-clicked slide (issue #126)', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.contextMenu(screen.getByLabelText('Slide 2'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(
      onChange.mock.calls[0]![0].slides.map((s) => s.source.trim()),
    ).toEqual(['# One', '# Two', '# Two', '# Three']);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.contextMenu(screen.getByLabelText('Slide 1'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(
      onChange.mock.calls[1]![0].slides.map((s) => s.source.trim()),
    ).toEqual(['# Two', '# Two', '# Three']);
  });

  test('right-click menu locks and unlocks a slide, and a locked tile is labelled (issue #172)', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.contextMenu(screen.getByLabelText('Slide 2'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Lock slide' }));
    expect(onChange.mock.calls[0]![0].slides[1]!.frontmatter?.locked).toBe(
      true,
    );

    expect(screen.getByLabelText('Slide 2, locked')).toBeTruthy();
    expect(
      screen
        .getByLabelText('Slide 2, locked')
        .getAttribute('data-emiljs-locked'),
    ).toBe('true');
    fireEvent.contextMenu(screen.getByLabelText('Slide 2, locked'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Unlock slide' }));
    expect(onChange.mock.calls[1]![0].slides[1]!.frontmatter).toBeNull();
  });

  test('right-click menu hides and shows a slide, and a hidden tile is labelled (issue #173)', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.contextMenu(screen.getByLabelText('Slide 2'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Hide slide' }));
    expect(onChange.mock.calls[0]![0].slides[1]!.frontmatter?.hidden).toBe(
      true,
    );

    expect(
      screen
        .getByLabelText('Slide 2, hidden')
        .getAttribute('data-emiljs-slide-hidden'),
    ).toBe('true');
    fireEvent.contextMenu(screen.getByLabelText('Slide 2, hidden'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show slide' }));
    expect(onChange.mock.calls[1]![0].slides[1]!.frontmatter).toBeNull();
  });

  test('a right-button press does not start a drag or capture the pointer (issue #126)', () => {
    render(<Harness source={SRC_3} />);

    fireEvent.pointerDown(screen.getByLabelText('Slide 2'), {
      button: 2,
      pointerId: 1,
    });

    expect(Element.prototype.setPointerCapture).not.toHaveBeenCalled();
  });

  test('Escape closes the right-click menu without acting', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.contextMenu(screen.getByLabelText('Slide 1'));
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('a sub-threshold pointer gesture still navigates, not reorders', () => {
    const onChange = vi.fn();
    render(<Harness source={SRC} onChange={onChange} />);
    stubThumbRects();

    const thumb2 = screen.getByLabelText('Slide 2');
    fireEvent.pointerDown(thumb2, { clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(thumb2, { clientY: 101, pointerId: 1 });
    fireEvent.click(thumb2);

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('current-index').textContent).toBe('1');
  });

  test('mid-drag, the thumbnails between origin and target slide out of the way', () => {
    render(<Harness source={SRC_3} />);
    stubThumbRects();

    const thumb1 = screen.getByLabelText('Slide 1');
    fireEvent.pointerDown(thumb1, { clientY: 50, pointerId: 1 });
    // Past slide 3's midpoint (top 200, height 100 -> midpoint 250), still mid-gesture.
    fireEvent.pointerMove(thumb1, { clientY: 260, pointerId: 1 });

    // The dragged thumbnail tracks the pointer delta exactly, with no transition.
    expect(thumb1.style.transform).toBe('translateY(210px)');
    expect(thumb1.style.transition).toBe('none');

    // Slides 2 and 3 (between the drag's origin and its target) ease up by
    // one slot step to open the gap; a transition is set so the shift animates.
    const thumb2 = screen.getByLabelText('Slide 2');
    const thumb3 = screen.getByLabelText('Slide 3');
    expect(thumb2.style.transform).toBe('translateY(-100px)');
    expect(thumb3.style.transform).toBe('translateY(-100px)');
    expect(thumb2.style.transition).toContain('transform');

    fireEvent.pointerUp(thumb1, { clientY: 260, pointerId: 1 });
  });

  test('dragging a thumbnail past the click threshold reorders the deck through write-back', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);
    stubThumbRects();

    const thumb1 = screen.getByLabelText('Slide 1');
    // Drag slide 1 down past slide 3's midpoint (top 200, height 100 -> midpoint 250).
    fireEvent.pointerDown(thumb1, { clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(thumb1, { clientY: 260, pointerId: 1 });
    fireEvent.pointerUp(thumb1, { clientY: 260, pointerId: 1 });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# Two',
      '# Three',
      '# One',
    ]);
    // Write-back went through the parser/serializer, not just the DOM order.
    const text = serialize(next);
    expect(text.indexOf('# Two')).toBeLessThan(text.indexOf('# Three'));
    expect(text.indexOf('# Three')).toBeLessThan(text.indexOf('# One'));

    // Focus follows the dragged slide to its new position (index 2), rather
    // than staying at the old index 0 (which now holds a different slide).
    expect(screen.getByTestId('current-index').textContent).toBe('2');
  });
});

describe('FilmStrip keyboard commands (issue #343)', () => {
  const titles = (d: DeckModel): string[] =>
    d.slides.map((s) => s.source.trim());

  test('Up/Down move focus and select the slide', () => {
    render(<Harness source={SRC_3} />);

    const t1 = screen.getByLabelText('Slide 1');
    t1.focus();
    fireEvent.keyDown(t1, { key: 'ArrowDown' });

    expect(document.activeElement).toBe(screen.getByLabelText('Slide 2'));
    expect(screen.getByTestId('current-index').textContent).toBe('1');

    fireEvent.keyDown(screen.getByLabelText('Slide 2'), { key: 'ArrowUp' });
    expect(screen.getByTestId('current-index').textContent).toBe('0');
  });

  test('pressing a thumbnail focuses it (WebKit does not focus buttons on click)', () => {
    render(<Harness source={SRC_3} />);

    const t2 = screen.getByLabelText('Slide 2');
    fireEvent.pointerDown(t2, { button: 0, pointerId: 1 });
    // WebKit's mousedown default would clear focus here; focus lands on release.
    t2.blur();
    fireEvent.pointerUp(t2, { button: 0, pointerId: 1 });

    expect(document.activeElement).toBe(t2);
  });

  test('Cmd+D duplicates the focused slide and keeps focus on the copy', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.keyDown(screen.getByLabelText('Slide 2'), {
      key: 'd',
      metaKey: true,
    });

    expect(titles(onChange.mock.calls[0]![0])).toEqual([
      '# One',
      '# Two',
      '# Two',
      '# Three',
    ]);
    expect(document.activeElement).toBe(screen.getByLabelText('Slide 3'));
  });

  test('Delete removes the focused slide, never the last one', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC} onChange={onChange} />);

    fireEvent.keyDown(screen.getByLabelText('Slide 2'), { key: 'Delete' });
    expect(titles(onChange.mock.calls[0]![0])).toEqual(['# One\n\ntext one']);

    fireEvent.keyDown(screen.getByLabelText('Slide 1'), { key: 'Backspace' });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('Cmd+C then Cmd+V pastes after the focused slide; Cmd+X cuts', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.keyDown(screen.getByLabelText('Slide 1'), {
      key: 'c',
      ctrlKey: true,
    });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText('Slide 3'), {
      key: 'v',
      ctrlKey: true,
    });
    expect(titles(onChange.mock.calls[0]![0])).toEqual([
      '# One',
      '# Two',
      '# Three',
      '# One',
    ]);

    fireEvent.keyDown(screen.getByLabelText('Slide 2'), {
      key: 'x',
      ctrlKey: true,
    });
    expect(titles(onChange.mock.calls[1]![0])).toEqual([
      '# One',
      '# Three',
      '# One',
    ]);
    fireEvent.keyDown(screen.getByLabelText('Slide 1'), {
      key: 'v',
      ctrlKey: true,
    });
    expect(titles(onChange.mock.calls[2]![0])).toEqual([
      '# One',
      '# Two',
      '# Three',
      '# One',
    ]);
  });

  test('Alt+Up/Down reorders the focused slide and focus follows it', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_3} onChange={onChange} />);

    fireEvent.keyDown(screen.getByLabelText('Slide 1'), {
      key: 'ArrowDown',
      altKey: true,
    });
    expect(titles(onChange.mock.calls[0]![0])).toEqual([
      '# Two',
      '# One',
      '# Three',
    ]);
    expect(document.activeElement).toBe(screen.getByLabelText('Slide 2'));

    // Already last-but-one; moving the first slide up is a no-op.
    fireEvent.keyDown(screen.getByLabelText('Slide 1'), {
      key: 'ArrowUp',
      altKey: true,
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('FilmStrip step sub-frames (issue #286)', () => {
  const SRC_STEPS = `# One\n\n<ul>\n<li data-step>First</li>\n<li data-step data-step-at="2">Second</li>\n</ul>\n\n***\n\n# Two\n`;

  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  test('a slide with N steps renders N+1 step tiles, a step-free slide renders just its one tile', () => {
    render(<Harness source={SRC_STEPS} />);

    expect(screen.getByLabelText('Slide 1, base state')).toBeTruthy();
    expect(screen.getByLabelText('Slide 1, step 1 of 2')).toBeTruthy();
    expect(screen.getByLabelText('Slide 1, step 2 of 2')).toBeTruthy();
    expect(screen.getByLabelText('Slide 2')).toBeTruthy();
  });

  test('the base-state tile hides every step; each step tile reveals progressively more', () => {
    render(<Harness source={SRC_STEPS} />);

    const base = screen.getByLabelText('Slide 1, base state');
    const pending = '[data-emiljs-step-state="before"]';
    expect(base.querySelectorAll(pending)).toHaveLength(2);

    const step1 = screen.getByLabelText('Slide 1, step 1 of 2');
    expect(step1.querySelectorAll(pending)).toHaveLength(1);

    const step2 = screen.getByLabelText('Slide 1, step 2 of 2');
    expect(step2.querySelectorAll(pending)).toHaveLength(0);
  });

  test('clicking a step tile jumps the canvas to that slide at that step', () => {
    render(<Harness source={SRC_STEPS} />);

    fireEvent.click(screen.getByLabelText('Slide 1, step 1 of 2'));

    expect(screen.getByTestId('current-index').textContent).toBe('0');
    expect(
      screen
        .getByLabelText('Slide 1, step 1 of 2')
        .getAttribute('aria-current'),
    ).toBe('true');
    expect(
      screen.getByLabelText('Slide 1, base state').getAttribute('aria-current'),
    ).toBeNull();
  });

  test('clicking the base-state tile while mid-step on the same slide still jumps back to step 0', () => {
    render(<Harness source={SRC_STEPS} />);

    // Land on step 1 first (same slide, same index as the base tile).
    fireEvent.click(screen.getByLabelText('Slide 1, step 1 of 2'));
    expect(
      screen
        .getByLabelText('Slide 1, step 1 of 2')
        .getAttribute('aria-current'),
    ).toBe('true');

    fireEvent.click(screen.getByLabelText('Slide 1, base state'));

    expect(
      screen.getByLabelText('Slide 1, base state').getAttribute('aria-current'),
    ).toBe('true');
    expect(
      screen
        .getByLabelText('Slide 1, step 1 of 2')
        .getAttribute('aria-current'),
    ).toBeNull();
  });
});

describe('FilmStrip step tiles follow the step plan, like deck mode', () => {
  // Slide 1: A and B share a number, C follows: 2 steps. Slide 2: one element
  // over three steps. The tiles must match what the deck steps through.
  const SRC = `# One\n\n<ul>\n<li data-step data-step-at="1">A</li>\n<li data-step data-step-at="1">B</li>\n<li data-step>C</li>\n</ul>\n\n***\n\n# Two\n\n<div data-step data-step-count="3">M</div>\n`;
  const state = (tile: HTMLElement, text: string) =>
    Array.from(tile.querySelectorAll('[data-step]'))
      .find((el) => el.textContent === text)
      ?.getAttribute('data-emiljs-step-state');

  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  test('steps that share a number are one tile', () => {
    render(<Harness source={SRC} />);
    expect(screen.getByLabelText('Slide 1, base state')).toBeTruthy();
    expect(screen.getByLabelText('Slide 1, step 1 of 2')).toBeTruthy();
    expect(screen.getByLabelText('Slide 1, step 2 of 2')).toBeTruthy();
    expect(screen.queryByLabelText('Slide 1, step 3 of 2')).toBeNull();
    const step1 = screen.getByLabelText('Slide 1, step 1 of 2');
    expect(state(step1, 'A')).toBe('current');
    expect(state(step1, 'B')).toBe('current');
    expect(state(step1, 'C')).toBe('before');
    const step2 = screen.getByLabelText('Slide 1, step 2 of 2');
    expect(state(step2, 'A')).toBe('after');
    expect(state(step2, 'C')).toBe('current');
  });

  test('a multi-step element is one tile per step, current on each', () => {
    render(<Harness source={SRC} />);
    expect(state(screen.getByLabelText('Slide 2, base state'), 'M')).toBe(
      'before',
    );
    for (const step of [1, 2, 3]) {
      const tile = screen.getByLabelText(`Slide 2, step ${step} of 3`);
      expect(state(tile, 'M')).toBe('current');
      expect(
        (
          tile.querySelector('[data-step]') as HTMLElement
        ).style.getPropertyValue('--emiljs-step-local'),
      ).toBe(String(step));
    }
    expect(screen.queryByLabelText('Slide 2, step 4 of 3')).toBeNull();
  });
});

describe('FilmStrip section-variant indicator (issue #257)', () => {
  const SRC_SECTION = `# One\n\n***\n\n---\nvariant: section\n---\n\n# Two\n`;

  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  test('a section-variant slide carries the section badge attribute and label, a plain slide does not', () => {
    render(<Harness source={SRC_SECTION} />);

    const sectionThumb = screen.getByLabelText('Slide 2, section');
    expect(sectionThumb.getAttribute('data-emiljs-section')).toBe('true');

    const plainThumb = screen.getByLabelText('Slide 1');
    expect(plainThumb.getAttribute('data-emiljs-section')).toBeNull();
  });

  test('a section slide with steps only badges its main tile, not its step tiles', () => {
    const src = `# One\n\n***\n\n---\nvariant: section\n---\n\n# Two\n\n<ul>\n<li data-step>First</li>\n</ul>\n`;
    render(<Harness source={src} />);

    const base = screen.getByLabelText('Slide 2, base state');
    expect(base.getAttribute('data-emiljs-section')).toBe('true');

    const step1 = screen.getByLabelText('Slide 2, step 1 of 1');
    expect(step1.getAttribute('data-emiljs-section')).toBeNull();
  });
});

describe('FilmStrip section grouping/collapse (issue #154)', () => {
  const SRC_GROUPED = `# Intro\n\n***\n\n---\nvariant: section\n---\n\n# Chapter One\n\n***\n\n# One A\n\n***\n\n---\nvariant: section\n---\n\n# Chapter Two\n\n***\n\n# Two A\n`;

  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  test('a section slide gets a labeled divider named from its heading, a plain slide does not', () => {
    render(<Harness source={SRC_GROUPED} />);

    expect(
      screen.getByRole('button', {
        name: 'Collapse section: Chapter One',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Collapse section: Chapter Two',
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /section: Intro/ })).toBeNull();
  });

  test('a section slide with no heading falls back to a generic label', () => {
    const src = `# One\n\n***\n\n---\nvariant: section\n---\n\nno heading here\n`;
    render(<Harness source={src} />);

    expect(
      screen.getByRole('button', { name: 'Collapse section: Section' }),
    ).toBeTruthy();
  });

  test('collapsing a section hides the section slide itself along with its members', () => {
    render(<Harness source={SRC_GROUPED} />);

    const divider = screen.getByRole('button', {
      name: 'Collapse section: Chapter One',
    });
    fireEvent.click(divider);

    // Collapsed is a distinct visual state, not just the thumbnails
    // vanishing: the divider itself flags it (for styling) and reports how
    // many slides it's hiding (the section slide plus its member).
    expect(divider.getAttribute('data-emiljs-collapsed')).toBe('true');
    expect(divider.textContent).toContain('2 hidden');

    // The section slide's own thumbnail hides too -- only the divider stays
    // put as the re-expand control.
    const sectionThumb = screen.getByLabelText('Slide 2, section');
    expect(
      sectionThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style
        .display,
    ).toBe('none');

    // Its member (slide 3, "One A") hides too.
    const memberThumb = screen.getByLabelText('Slide 3');
    expect(
      memberThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style.display,
    ).toBe('none');

    // An unrelated section's slides stay visible.
    const otherMemberThumb = screen.getByLabelText('Slide 5');
    expect(
      otherMemberThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style
        .display,
    ).not.toBe('none');

    // Toggling again re-expands.
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Expand section: Chapter One (2 hidden)',
      }),
    );
    expect(
      memberThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style.display,
    ).not.toBe('none');
    expect(
      sectionThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style
        .display,
    ).not.toBe('none');
  });

  test('dragging past a collapsed section reorders against real slide indices, not visible slot count', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<Harness source={SRC_GROUPED} onChange={onChange} />);
    stubThumbRects();

    fireEvent.click(
      screen.getByRole('button', { name: 'Collapse section: Chapter One' }),
    );
    // Rects are stubbed by DOM order post-collapse; re-stub so only visible
    // thumbs (slide 3 "One A" is now hidden) get sequential rects.
    stubThumbRects();

    const thumb1 = screen.getByLabelText('Slide 1');
    // Drag "Intro" (slide 1) down past the last visible thumbnail.
    const visibleThumbs = screen
      .getAllByRole('listitem')
      .filter(
        (el) =>
          el.closest<HTMLElement>('.filmstrip-slide-entry')?.style.display !==
          'none',
      );
    const lastRect =
      visibleThumbs[visibleThumbs.length - 1]!.getBoundingClientRect();

    fireEvent.pointerDown(thumb1, { clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(thumb1, {
      clientY: lastRect.top + lastRect.height,
      pointerId: 1,
    });
    fireEvent.pointerUp(thumb1, {
      clientY: lastRect.top + lastRect.height,
      pointerId: 1,
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const next = onChange.mock.calls[0]![0];
    // "Intro" lands at the very end, after the real (not just visible) slides
    // -- including the hidden "One A" slide 3, which must still shift left.
    expect(next.slides.map((s) => s.source.trim())).toEqual([
      '# Chapter One',
      '# One A',
      '# Chapter Two',
      '# Two A',
      '# Intro',
    ]);
  });
});

describe('FilmStrip intro-group divider (issue #154 follow-up)', () => {
  const SRC_GROUPED = `# Intro\n\n***\n\n---\nvariant: section\n---\n\n# Chapter One\n\n***\n\n# One A\n\n***\n\n---\nvariant: section\n---\n\n# Chapter Two\n\n***\n\n# Two A\n`;
  const SRC_NO_SECTIONS = `# One\n\n***\n\n# Two\n`;
  // Authored with an explicit empty document fence ahead of slide 1's own
  // fence (parse.test.ts's "slide 1 frontmatter is not swallowed as document
  // frontmatter" pattern), since a leading fence with no document fence
  // ahead of it is otherwise read as document frontmatter instead.
  const SRC_STARTS_WITH_SECTION = `---\n---\n\n---\nvariant: section\n---\n\n# Chapter One\n\n***\n\n# One A\n`;

  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  test('a deck with slides before its first section gets a collapsible "Intro" divider', () => {
    render(<Harness source={SRC_GROUPED} />);

    expect(
      screen.getByRole('button', { name: 'Collapse intro slides' }),
    ).toBeTruthy();
  });

  test('a deck with no sections at all gets no intro divider', () => {
    render(<Harness source={SRC_NO_SECTIONS} />);

    expect(screen.queryByRole('button', { name: /intro slides/ })).toBeNull();
  });

  test('a deck whose first slide is already a section gets no intro divider', () => {
    render(<Harness source={SRC_STARTS_WITH_SECTION} />);

    expect(screen.queryByRole('button', { name: /intro slides/ })).toBeNull();
  });

  test('collapsing the intro divider hides every pre-section slide and leaves sections untouched', () => {
    render(<Harness source={SRC_GROUPED} />);

    const divider = screen.getByRole('button', {
      name: 'Collapse intro slides',
    });
    fireEvent.click(divider);

    expect(divider.getAttribute('data-emiljs-collapsed')).toBe('true');
    expect(divider.textContent).toContain('1 hidden');

    const introThumb = screen.getByLabelText('Slide 1');
    expect(
      introThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style.display,
    ).toBe('none');

    const sectionThumb = screen.getByLabelText('Slide 2, section');
    expect(
      sectionThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style
        .display,
    ).not.toBe('none');

    fireEvent.click(
      screen.getByRole('button', { name: 'Expand intro slides (1 hidden)' }),
    );
    expect(
      introThumb.closest<HTMLElement>('.filmstrip-slide-entry')?.style.display,
    ).not.toBe('none');
  });
});

describe('FilmStrip in template mode (issue #345)', () => {
  const LAYOUTS = `---\n---\n\n---\nlayout-name: "Title"\n---\n\n# Title\n\n***\n\n---\nlayout-name: "Content"\n---\n\n## Content\n\n***\n\n# Unnamed\n`;

  beforeEach(() => {
    Element.prototype.setPointerCapture = vi.fn();
  });

  function LayoutHarness({
    onChange,
  }: {
    onChange?: (deck: DeckModel) => void;
  }): React.JSX.Element {
    const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
    return (
      <>
        <div ref={setSidebarEl} />
        <Deck source={LAYOUTS} onChange={onChange}>
          <FilmStrip sidebarEl={sidebarEl} layoutMode />
          <CurrentIndex />
        </Deck>
      </>
    );
  }

  function names(deck: DeckModel): (unknown | undefined)[] {
    return deck.slides.map((s) => s.frontmatter?.['layout-name']);
  }

  test('shows each layout name under its thumbnail and flags an unnamed slide', () => {
    render(<LayoutHarness />);

    expect(screen.getByRole('button', { name: 'Title' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Content' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Unnamed layout (not offered)' }),
    ).toBeTruthy();
    expect(
      screen
        .getByLabelText('Slide 1, layout Title')
        .getAttribute('aria-current'),
    ).toBe('true');
  });

  test('double-clicking a name renames the layout in place and writes `layout-name`', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<LayoutHarness onChange={onChange} />);

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Content' }));
    const input = screen.getByLabelText('Layout name');
    fireEvent.change(input, { target: { value: 'Agenda' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(names(onChange.mock.calls[0]![0])).toEqual([
      'Title',
      'Agenda',
      undefined,
    ]);
    expect(screen.queryByLabelText('Layout name')).toBeNull();
  });

  test('a blank name or one another layout has is refused, and Escape cancels', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<LayoutHarness onChange={onChange} />);

    fireEvent.doubleClick(screen.getByRole('button', { name: 'Content' }));
    const input = screen.getByLabelText('Layout name');

    fireEvent.change(input, { target: { value: '  ' } });
    expect(screen.getByRole('alert').textContent).toBe('A layout needs a name');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'title' } });
    expect(screen.getByRole('alert').textContent).toBe(
      'Another layout has this name',
    );
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByLabelText('Layout name')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  test('the right-click menu has Rename layout', () => {
    render(<LayoutHarness />);

    fireEvent.contextMenu(screen.getByLabelText('Slide 2, layout Content'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename layout' }));

    expect(screen.getByLabelText('Layout name')).toBeTruthy();
  });

  test('Add gives the new layout a name, and Copy never reuses its original', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<LayoutHarness onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add layout' }));
    expect(names(onChange.mock.calls[0]![0])).toEqual([
      'Title',
      'New layout',
      'Content',
      undefined,
    ]);

    fireEvent.click(screen.getByLabelText('Slide 1, layout Title'));
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate layout' }));
    const copied = names(onChange.mock.calls.at(-1)![0]);
    expect(copied.slice(0, 2)).toEqual(['Title', 'Copy of Title']);
  });

  test('a pasted layout is renamed when its name is taken', () => {
    const onChange = vi.fn<(d: DeckModel) => void>();
    render(<LayoutHarness onChange={onChange} />);

    const thumb = screen.getByLabelText('Slide 1, layout Title');
    fireEvent.keyDown(thumb, { key: 'c', metaKey: true });
    fireEvent.keyDown(thumb, { key: 'v', metaKey: true });

    const pasted = names(onChange.mock.calls.at(-1)![0]);
    expect(pasted.slice(0, 2)).toEqual(['Title', 'Title 2']);
  });

  test('slides mode offers Save as layout only when asked to', () => {
    const onSaveAsLayout = vi.fn<(index: number) => void>();
    function SlidesHarness(): React.JSX.Element {
      const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
      return (
        <>
          <div ref={setSidebarEl} />
          <Deck source={SRC_3}>
            <FilmStrip sidebarEl={sidebarEl} onSaveAsLayout={onSaveAsLayout} />
          </Deck>
        </>
      );
    }
    render(<SlidesHarness />);

    fireEvent.contextMenu(screen.getByLabelText('Slide 2'));
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'Save as layout...' }),
    );

    expect(onSaveAsLayout).toHaveBeenCalledWith(1);
    expect(
      screen.queryByRole('menuitem', { name: 'Rename layout' }),
    ).toBeNull();
  });
});
