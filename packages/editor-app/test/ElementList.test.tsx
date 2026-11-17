/**
 * Issue #132 acceptance: the element list renders one row per top-level
 * block on the current slide, labeled by its DOM tag with a text preview,
 * clicking a row reports the block's anchor via `onSelectChange`, the
 * `selected` prop drives which row is marked active, switching slides
 * refreshes the row list, and a slide with no blocks shows an empty-state
 * message instead of an empty list.
 *
 * Drag/keyboard-reorder acceptance: dragging a row past the movement
 * threshold reorders the slide's blocks (write-back through `moveBlock`),
 * a sub-threshold gesture still just selects, and Alt+ArrowUp/ArrowDown on a
 * focused row reorders the same way, keeping focus on the moved row and
 * announcing the move.
 */
import { useState } from 'react';
import type { Deck as DeckModel } from '@emiljs/core';
import { Deck, useEmilDeck } from '@emiljs/react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ElementList } from '../src/ElementList.js';

afterEach(cleanup);

const SRC = `# One\n\ntext one\n\n***\n\n## Two\n\n- item\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n`;
const EMPTY_SLIDE_SRC = `\n`;
const HEADING_AND_TWO_PARAS = `## Text formatting\n\nfirst paragraph\n\nsecond paragraph\n`;

function NextSlideButton(): React.JSX.Element {
  const { next } = useEmilDeck();
  return (
    <button type="button" onClick={next}>
      Next slide
    </button>
  );
}

function Harness({
  source,
  selected,
  onSelectChange,
  onChange,
}: {
  source: string;
  selected: string | null;
  onSelectChange: (anchor: string | null) => void;
  onChange?: (deck: DeckModel) => void;
}): React.JSX.Element {
  const [sidebarEl, setSidebarEl] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setSidebarEl} />
      <Deck source={source} onChange={onChange}>
        <ElementList
          sidebarEl={sidebarEl}
          selected={selected}
          onSelectChange={onSelectChange}
        />
        <NextSlideButton />
      </Deck>
    </>
  );
}

/** Stubs each row's rect (jsdom returns all-zero rects) so drag math has something to compare against: row `i` occupies `[i * 40, i * 40 + 40)`. */
function stubRowRects(): void {
  const rows = document.querySelectorAll<HTMLElement>('.element-list-row');
  rows.forEach((el, i) => {
    el.getBoundingClientRect = () => ({ top: i * 40, height: 40 }) as DOMRect;
  });
}

function ControlledHarness({ source }: { source: string }): React.JSX.Element {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <Harness source={source} selected={selected} onSelectChange={setSelected} />
  );
}

/** The rendered slide content can itself contain `<li>`s (implicit `listitem` role) — scope role queries to the element list's own `<div role="list">` so they don't pick those up. */
function elementList(): HTMLElement {
  return screen.getByRole('list', { name: 'Elements' });
}

describe('ElementList', () => {
  test('renders one labeled row per block on the current slide', () => {
    render(<Harness source={SRC} selected={null} onSelectChange={vi.fn()} />);

    const rows = within(elementList()).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(screen.getByLabelText('Heading block')).not.toBeNull();
    expect(screen.getByLabelText('Paragraph block').textContent).toContain(
      'text one',
    );
  });

  test('issue #541: a positioned or captioned image is labeled Image, not Container', () => {
    const src = `::: {left=8 top=35 width=30 height=35}\n![A vista](a.svg)\n:::\n\n![Cap](b.svg)\n\nA caption {.caption}\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getAllByLabelText('Image block')).toHaveLength(2);
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('an `.aside` block is labeled Aside, not Container', () => {
    const src = `text one\n\n::: {.aside}\nAn aside.\n:::\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getByLabelText('Aside block')).not.toBeNull();
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('every `.callout-*` block is labeled Callout, not Container', () => {
    const src = `::: {.callout-note}\nA note.\n:::\n\n::: {.callout-tip}\n## Tip\nBody.\n:::\n\n::: {.callout-warning title="T"}\nWarn.\n:::\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getAllByLabelText('Callout block')).toHaveLength(3);
    expect(screen.queryByLabelText('Block block')).toBeNull();
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('a collapsible callout (a `<details>`) is labeled Callout', () => {
    const src = `::: {.callout-note collapse="true"}\n## Starts collapsed\nBody.\n:::\n\n::: {.callout-tip collapse="false"}\n## Starts expanded\nBody.\n:::\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getAllByLabelText('Callout block')).toHaveLength(2);
    expect(screen.queryByLabelText('Block block')).toBeNull();
  });

  test('a display-math block is labeled Math, not Container', () => {
    const src =
      '```{=html}\n<span class="katex"><math display="block"><mi>x</mi></math></span>\n```\n\n```{=html}\n<math display="block"><mi>y</mi></math>\n```\n\n```{=html}\n<math display="block"><mi>z</mi></math><span class="emiljs-equation-number">(1)</span>\n```\n';
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getAllByLabelText('Math block')).toHaveLength(3);
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('a lock wrapper is labeled by what it wraps, not HTML (issue #556)', () => {
    const src = [
      '::: {locked=true}\n- a\n- b\n:::',
      '::: {locked=true}\n| a | b |\n| - | - |\n| 1 | 2 |\n:::',
      '::: {locked=true}\n```js\nconst a = 1;\n```\n:::',
      '::: {locked=true}\n$$\nx^2\n$$\n:::',
      '::: {locked=true hidden=true}\n> quote\n:::',
    ].join('\n\n');
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.queryByLabelText('HTML block')).toBeNull();
    expect(screen.getByLabelText('List block')).not.toBeNull();
    expect(screen.getByLabelText('Table block')).not.toBeNull();
  });

  test('a raw HTML block (fence or bare) is labeled HTML, not Container', () => {
    const src =
      '```{=html}\n<div class="raw-demo"><strong>Raw</strong></div>\n```\n\n<div>bare</div>\n';
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getAllByLabelText('HTML block')).toHaveLength(2);
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('a block holding only a video or audio is labeled by the media', () => {
    const src =
      '<video id="v" src="a.webm" controls></video>\n\n<audio src="a.mp3" controls>\n</audio>\n\ntext\n';
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getByLabelText('Video block')).not.toBeNull();
    expect(screen.getByLabelText('Audio block')).not.toBeNull();
    expect(screen.getByLabelText('Paragraph block')).not.toBeNull();
  });

  test('a Graphviz diagram is labeled Graphviz diagram, not HTML or Container', () => {
    const src =
      '```{=html}\n<figure class="ext-graphviz-figure" data-ext-graphviz="dot" role="img" aria-label="A to B"><svg></svg></figure>\n```\n';
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getByLabelText('Graphviz diagram block')).not.toBeNull();
    expect(screen.queryByLabelText('HTML block')).toBeNull();
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('a generic positioned div is named by its first child', () => {
    const src =
      '::: {left=5 top=25 width=40 height=30}\ntext\n\nmore\n:::\n\n::: {left=55 top=55 width=40 height=30}\n- a\n- b\n:::\n';
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getByLabelText('Paragraph container block')).not.toBeNull();
    expect(screen.getByLabelText('List container block')).not.toBeNull();
  });

  test('an empty step gate is not listed, a step with content is', () => {
    const src =
      '::: {#t}\ntarget\n:::\n\n::: {.step for="#t"}\n:::\n\n::: {.step}\nreal step\n:::\n';
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(within(elementList()).getAllByRole('listitem')).toHaveLength(2);
  });

  test('a tabset is labeled Tabset, not Container', () => {
    const src = `::: {.panel-tabset}\n### One\nA.\n\n### Two\nB.\n:::\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getByLabelText('Tabset block')).not.toBeNull();
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('columns and rows are labeled by their class', () => {
    const src = `:::: {.columns}\n::: {.column}\nL\n:::\n::::\n\n:::: {.rows}\n::: {.row}\nR\n:::\n::::\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    expect(screen.getByLabelText('Columns block')).not.toBeNull();
    expect(screen.getByLabelText('Rows block')).not.toBeNull();
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('a speaker-notes block is not listed: it has its own panel', () => {
    const src = `text one\n\n::: notes\nSay this aloud.\n:::\n\ntext two\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    const rows = within(elementList()).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(
      screen.queryByRole('listitem', { name: /Speaker notes/ }),
    ).toBeNull();
    expect(screen.queryByLabelText('Container block')).toBeNull();
  });

  test('issue #263: the preview strips Markdown syntax instead of showing raw source', () => {
    const src = `- [x] Ship tables\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    const preview = screen
      .getByLabelText('List block')
      .querySelector('.element-list-row-preview');
    expect(preview?.textContent).toBe('Ship tables');
  });

  test('contract SPEC A25: an unfilled placeholder block shows its prompt text, not an empty preview, and is announced as such', () => {
    const src = `## {placeholder="Click to add a heading"}\n\ntext one\n`;
    render(<Harness source={src} selected={null} onSelectChange={vi.fn()} />);

    const row = screen.getByLabelText('Heading block, placeholder');
    const preview = row.querySelector('.element-list-row-preview');
    expect(preview?.textContent).toBe('Click to add a heading');
    expect(preview?.getAttribute('data-placeholder')).toBe('true');
  });

  test('clicking a row reports the block anchor via onSelectChange', () => {
    const onSelectChange = vi.fn();
    render(
      <Harness source={SRC} selected={null} onSelectChange={onSelectChange} />,
    );

    fireEvent.click(screen.getByLabelText('Paragraph block'));

    expect(onSelectChange).toHaveBeenCalledWith('b1');
  });

  test('the selected prop marks the matching row active', () => {
    render(<Harness source={SRC} selected="b1" onSelectChange={vi.fn()} />);

    expect(
      screen.getByLabelText('Paragraph block').getAttribute('aria-current'),
    ).toBe('true');
    expect(
      screen.getByLabelText('Heading block').getAttribute('aria-current'),
    ).toBeNull();
  });

  test('selecting a row on the list stays in sync as the shared selection state changes', () => {
    render(<ControlledHarness source={SRC} />);

    fireEvent.click(screen.getByLabelText('Heading block'));

    expect(
      screen.getByLabelText('Heading block').getAttribute('aria-current'),
    ).toBe('true');
  });

  test('switching slides refreshes the row list', () => {
    render(<Harness source={SRC} selected={null} onSelectChange={vi.fn()} />);

    fireEvent.click(screen.getByText('Next slide'));

    expect(within(elementList()).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByLabelText('List block')).not.toBeNull();
    expect(screen.getByLabelText('Table block')).not.toBeNull();
  });

  test('a slide with no blocks shows an empty-state message', () => {
    render(
      <Harness
        source={EMPTY_SLIDE_SRC}
        selected={null}
        onSelectChange={vi.fn()}
      />,
    );

    expect(within(elementList()).queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByText('No elements on this slide.')).not.toBeNull();
  });

  describe('drag-to-reorder', () => {
    beforeEach(() => {
      // jsdom doesn't implement pointer capture; the drag handlers call it
      // unconditionally at pointerdown regardless of whether a gesture ends
      // up past the click threshold.
      Element.prototype.setPointerCapture = vi.fn();
    });

    test('a sub-threshold pointer gesture still selects, not reorders', () => {
      const onChange = vi.fn();
      const onSelectChange = vi.fn();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={onSelectChange}
          onChange={onChange}
        />,
      );
      stubRowRects();

      const heading = screen.getByLabelText('Heading block');
      fireEvent.pointerDown(heading, { clientY: 20, pointerId: 1 });
      fireEvent.pointerUp(heading, { clientY: 21, pointerId: 1 });
      fireEvent.click(heading);

      expect(onChange).not.toHaveBeenCalled();
      expect(onSelectChange).toHaveBeenCalledWith('b0');
    });

    test('dragging a row past the click threshold reorders the slide through write-back', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );
      stubRowRects();

      const heading = screen.getByLabelText('Heading block');
      // Drag the heading (row 0) down past the paragraph's midpoint (top 40, height 40 -> midpoint 60).
      fireEvent.pointerDown(heading, { clientY: 10, pointerId: 1 });
      fireEvent.pointerMove(heading, { clientY: 70, pointerId: 1 });
      fireEvent.pointerUp(heading, { clientY: 70, pointerId: 1 });

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0];
      const text = next.slides[0]!.source.trim();
      expect(text.indexOf('text one')).toBeLessThan(text.indexOf('# One'));
    });

    test('row type labels reflect the new order immediately, with no further interaction needed', () => {
      // Regression: `labelFor`/`previewFor` read the slide's live DOM (a
      // `BlockAnchor` carries no tag of its own), which belongs to the
      // sibling `<Slide>` and used to be read mid-render, before that
      // sibling's own DOM mutations from the same update had committed —
      // one edit behind, only catching up once some other interaction
      // forced a further render.
      render(
        <Harness
          source={HEADING_AND_TWO_PARAS}
          selected={null}
          onSelectChange={vi.fn()}
        />,
      );
      stubRowRects();

      const heading = screen.getByLabelText('Heading block');
      // Drag the heading (row 0) down past both paragraphs (rows at top 40 and 80).
      fireEvent.pointerDown(heading, { clientY: 10, pointerId: 1 });
      fireEvent.pointerMove(heading, { clientY: 110, pointerId: 1 });
      fireEvent.pointerUp(heading, { clientY: 110, pointerId: 1 });

      const rows = within(elementList()).getAllByRole('listitem');
      expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual([
        'Paragraph block',
        'Paragraph block',
        'Heading block',
      ]);
      expect(rows[0]!.textContent).toContain('first paragraph');
      expect(rows[2]!.textContent).toContain('Text formatting');
    });
  });

  describe('keyboard reorder', () => {
    test('Alt+ArrowDown moves the focused row down, keeping focus on it', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      const heading = screen.getByLabelText('Heading block');
      heading.focus();
      fireEvent.keyDown(heading, { key: 'ArrowDown', altKey: true });

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0];
      const text = next.slides[0]!.source.trim();
      expect(text.indexOf('text one')).toBeLessThan(text.indexOf('# One'));

      // Focus follows the moved row to its new (second) position.
      const rows = within(elementList()).getAllByRole('listitem');
      expect(rows[1]).toBe(document.activeElement);
    });

    test('Alt+ArrowUp on the first row is a bounds-clamped no-op', () => {
      const onChange = vi.fn();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      const heading = screen.getByLabelText('Heading block');
      heading.focus();
      fireEvent.keyDown(heading, { key: 'ArrowUp', altKey: true });

      expect(onChange).not.toHaveBeenCalled();
    });

    test('a plain ArrowDown (no Alt) does not reorder', () => {
      const onChange = vi.fn();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      const heading = screen.getByLabelText('Heading block');
      heading.focus();
      fireEvent.keyDown(heading, { key: 'ArrowDown' });

      expect(onChange).not.toHaveBeenCalled();
    });
  });

  describe('layer ordering (issue #139)', () => {
    test('Bring to front moves the selected block last in source order', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={HEADING_AND_TWO_PARAS}
          selected="b0"
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Bring to front' }));

      const text = onChange.mock.calls[0]![0].slides[0]!.source;
      expect(text.indexOf('Text formatting')).toBeGreaterThan(
        text.indexOf('second paragraph'),
      );
    });

    test('Send to back moves the selected block first, and is disabled when already there', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={HEADING_AND_TWO_PARAS}
          selected="b2"
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      expect(
        screen
          .getByRole('button', { name: 'Bring to front' })
          .hasAttribute('disabled'),
      ).toBe(true);
      fireEvent.click(screen.getByRole('button', { name: 'Send to back' }));

      const text = onChange.mock.calls[0]![0].slides[0]!.source;
      expect(text.indexOf('second paragraph')).toBeLessThan(
        text.indexOf('Text formatting'),
      );
    });

    test('Alt+Shift+ArrowDown jumps the focused row to the front', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={HEADING_AND_TWO_PARAS}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      const heading = screen.getByLabelText('Heading block');
      fireEvent.keyDown(heading, {
        key: 'ArrowDown',
        altKey: true,
        shiftKey: true,
      });

      const text = onChange.mock.calls[0]![0].slides[0]!.source;
      expect(text.indexOf('Text formatting')).toBeGreaterThan(
        text.indexOf('second paragraph'),
      );
    });

    test('no Arrange group without a selection', () => {
      render(
        <Harness
          source={HEADING_AND_TWO_PARAS}
          selected={null}
          onSelectChange={vi.fn()}
        />,
      );
      expect(screen.queryByRole('group', { name: 'Arrange' })).toBeNull();
    });
  });

  describe('delete (issue #202)', () => {
    test("clicking a row's delete button removes that block, writing back through editSlide", () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      fireEvent.click(screen.getByLabelText('Delete heading block'));

      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0]![0];
      expect(next.slides[0]!.blocks).toHaveLength(1);
      expect(within(elementList()).getAllByRole('listitem')).toHaveLength(1);
      expect(screen.queryByLabelText('Heading block')).toBeNull();
    });

    test('Delete on a focused row removes that block', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      const heading = screen.getByLabelText('Heading block');
      heading.focus();
      fireEvent.keyDown(heading, { key: 'Delete' });

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(within(elementList()).getAllByRole('listitem')).toHaveLength(1);
    });

    test('Backspace on a focused row removes that block', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={SRC}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );

      const paragraph = screen.getByLabelText('Paragraph block');
      paragraph.focus();
      fireEvent.keyDown(paragraph, { key: 'Backspace' });

      expect(onChange).toHaveBeenCalledTimes(1);
      expect(screen.queryByLabelText('Paragraph block')).toBeNull();
      expect(screen.getByLabelText('Heading block')).not.toBeNull();
    });

    test('deleting the selected block moves the shared selection to the block taking its place', () => {
      render(<ControlledHarness source={SRC} />);

      fireEvent.click(screen.getByLabelText('Heading block'));
      expect(
        screen.getByLabelText('Heading block').getAttribute('aria-current'),
      ).toBe('true');

      fireEvent.click(screen.getByLabelText('Delete heading block'));

      expect(
        screen.getByLabelText('Paragraph block').getAttribute('aria-current'),
      ).toBe('true');
    });

    test('deleting the selected last block moves the selection to the new last block', () => {
      render(<ControlledHarness source={SRC} />);

      fireEvent.click(screen.getByLabelText('Paragraph block'));
      fireEvent.click(screen.getByLabelText('Delete paragraph block'));

      const remaining = within(elementList()).getAllByRole('listitem');
      expect(remaining).toHaveLength(1);
      expect(remaining[0]!.getAttribute('aria-current')).toBe('true');
    });

    test('deleting every block shows the empty-state message', () => {
      render(<ControlledHarness source={SRC} />);

      fireEvent.click(screen.getByLabelText('Delete heading block'));
      fireEvent.click(screen.getByLabelText('Delete paragraph block'));

      expect(within(elementList()).queryAllByRole('listitem')).toHaveLength(0);
      expect(screen.getByText('No elements on this slide.')).not.toBeNull();
    });
  });

  describe('locked blocks keep their stacking order (issue #556)', () => {
    const LOCKED =
      '## Title {locked=true}\n\nfirst paragraph\n\nsecond paragraph\n';

    test('Alt+ArrowDown on a locked row does not reorder', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={LOCKED}
          selected={null}
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );
      const heading = screen.getByLabelText('Heading block');
      heading.focus();
      fireEvent.keyDown(heading, { key: 'ArrowDown', altKey: true });
      expect(onChange).not.toHaveBeenCalled();
    });

    test('the arrange buttons are disabled for a locked selection', () => {
      render(
        <Harness
          source={LOCKED}
          selected="b0"
          onSelectChange={vi.fn()}
          onChange={vi.fn()}
        />,
      );
      expect(
        (
          screen.getByRole('button', {
            name: 'Bring to front',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    test('an unlocked block still reorders past a locked one', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={LOCKED}
          selected="b1"
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Bring to front' }));
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    test('every block on a locked slide keeps its order', () => {
      const onChange = vi.fn<(d: DeckModel) => void>();
      render(
        <Harness
          source={`# Cover\n\n***\n\n---\nlocked: true\n---\n\n${HEADING_AND_TWO_PARAS}`}
          selected="b1"
          onSelectChange={vi.fn()}
          onChange={onChange}
        />,
      );
      fireEvent.click(screen.getByText('Next slide'));
      expect(
        (
          screen.getByRole('button', {
            name: 'Bring to front',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
